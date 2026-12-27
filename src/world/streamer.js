/**
 * Loads chunks around the player, builds their meshes and frees distant ones.
 *
 * Terrain generation and meshing run in a worker pool. This file decides what to do next:
 *  - chunks near the player and in front of the camera go first (chunkpriority.js)
 *  - a chunk is only sent when a worker is free, so work that is no longer wanted is never sent,
 *    and results that arrive too late are thrown away
 *  - meshes are dropped one chunk beyond the view distance and chunk data two chunks beyond it,
 *    so walking back and forth over the edge does not reload anything
 *  - the chunk you edit is rebuilt immediately on the main thread (no visible lag); its
 *    neighbours, which only need a border fix, are rebuilt by workers
 *  - chunks that are completely inside the distance fog are not drawn
 */
import * as THREE from 'three';
import { CHUNK } from '../core/config.js';
import { COLUMNS, ROWS, TILE } from '../blocks/atlas.js';
import { meshChunk, MESH_PARTS } from './mesher.js';
import { chunkKey } from './voxels.js';
import { rankedOffsets, turnedEnough } from './chunkpriority.js';

let applyBudgetMs = 4;         // main-thread time spent turning worker results into geometry per frame
const RESCAN_SECONDS = 0.4;
const CACHE_LIMIT = 900;       // hard cap on loaded chunks, whatever the view distance
const HALF_DIAGONAL = 12;      // a chunk is at most this far from its centre (16 * sqrt(2) / 2)
const ema = (old, v) => (old ? old * 0.9 + v * 0.1 : v);


/** Shadow sampling. The depth maps come from sky/shadows.js; uShMix cross-fades the current map (0) into the next one (1). */
const SHADOW_GLSL = `
uniform float uShStrength, uShMix, uShTrees, uShTexel, uShTexelWorld, uShSoft, uShTaps;
uniform vec3 uShDir, uShTint;
uniform sampler2D uShTex0, uShTex1;
uniform mat4 uShMat0, uShMat1;
float shSample(sampler2D tex, mat4 m, vec3 wp) {
  vec3 c = (m * vec4(wp, 1.0)).xyz * 0.5 + 0.5;
  if (c.z > 1.0 || c.z < 0.0) return 0.0;
  vec2 e = min(c.xy, 1.0 - c.xy);
  float fade = smoothstep(0.0, 0.12, min(e.x, e.y));   // shadows fade out towards the edge of the map
  if (fade <= 0.0) return 0.0;
  float z = c.z - 0.0012, t = uShSoft * uShTexel, s = 0.0;
  if (uShTaps < 5.0) {
    s += step(texture2D(tex, c.xy + vec2(-0.5, -0.5) * t).r, z);
    s += step(texture2D(tex, c.xy + vec2( 0.5, -0.5) * t).r, z);
    s += step(texture2D(tex, c.xy + vec2(-0.5,  0.5) * t).r, z);
    s += step(texture2D(tex, c.xy + vec2( 0.5,  0.5) * t).r, z);
    s *= 0.25;
  } else {
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += step(texture2D(tex, c.xy + vec2(float(i), float(j)) * t).r, z);
    s *= 0.1111111;
  }
  return s * fade;
}
`;
/** Darkens lit faces that are in shadow. Faces turned away from the light are skipped: they are already dark. */
// Up to 8 nearby light blocks (torch, lantern, lamp, campfire): additive, albedo-tinted, quadratic falloff. No PointLights.
const LIGHT_GLSL = `uniform vec4 uLights[8]; uniform vec4 uLightCols[8]; uniform float uLightN, uLightGain, uLightT;
`;
const LIGHT_APPLY = `
  if (uLightN > 0.5) {
    vec3 lAdd = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      if (float(i) >= uLightN) break;
      float lr = uLights[i].w, ld = distance(vWorldPos, uLights[i].xyz);
      float la = 1.0 - clamp(ld / lr, 0.0, 1.0); la *= la;
      float lf = 1.0 + uLightCols[i].w * 0.14 * sin(uLightT * 11.0 + float(i) * 1.7 + uLights[i].x * 3.0) * sin(uLightT * 7.3 + uLights[i].z);
      lAdd += uLightCols[i].rgb * la * lf;
    }
    gl_FragColor.rgb += diffuseColor.rgb * lAdd * uLightGain * 1.5 + lAdd * uLightGain * 0.06;
  }`;
const shadowApply = (plant) => `
  if (uShStrength > 0.001 && vColor.r < 1.5 && (uShTrees > 0.5 || fract(vTile.x) < 0.25)) {
    vec3 gn = ${plant ? 'uShDir' : 'normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)))'};
    float facing = ${plant ? '1.0' : 'smoothstep(0.02, 0.3, dot(gn, uShDir))'};
    if (facing > 0.0) {
      vec3 wp = vWorldPos + gn * (uShTexelWorld * 1.5 + 0.02);
      float a = shSample(uShTex0, uShMat0, wp);
      float b = uShMix > 0.0 ? shSample(uShTex1, uShMat1, wp) : a;
      float sh = mix(a, b, uShMix) * facing * uShStrength;
      gl_FragColor.rgb *= mix(vec3(1.0), uShTint, sh);
    }
  }`;

export function createStreamer({ scene, voxels, pool, atlas, greedy: greedyOpt = true, cullByFog: cullOpt = true, shadowUniforms = null, shadowLayer = 1 }) {
  let greedy = greedyOpt, cullByFog = cullOpt, leafKeep = 1;
  const e = 0.02 / TILE;
  const materials = {
    solid: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 }),
    water: new THREE.MeshBasicMaterial({
      map: atlas, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }),
    // Plants: crossed quads. The vertex shader sways them with the wind and bends them away from the player.
    plant: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }),
  };
  const lightUniforms = { uLights: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uLightCols: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uLightN: { value: 0 }, uLightGain: { value: 1 }, uLightT: { value: 0 } };
  const plantUniforms = { uDensity: { value: 1 }, uTime: { value: 0 }, uWindAmp: { value: 0.1 }, uPlayer: { value: new THREE.Vector3(0, -999, 0) }, uBend: { value: 1 } };
  let plantRadius = 4;
  // Low mist: fog that is thickest near a chosen height. Shared by both materials.
  const fogUniforms = { uGroundFog: { value: 0 }, uFogTop: { value: 40 }, uFogThick: { value: 12 } };
  const shadowsOn = Boolean(shadowUniforms);
  for (const [name, material] of Object.entries(materials)) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fogUniforms, lightUniforms);
      if (shadowsOn) Object.assign(shader.uniforms, shadowUniforms);
      if (name === 'plant') {
        Object.assign(shader.uniforms, plantUniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', 'attribute float rnd;\nuniform float uDensity, uTime, uWindAmp, uBend; uniform vec3 uPlayer;\n#include <common>')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  float sway = uv.y * uv.y;
  vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  transformed.x += sin(uTime * 1.7 + wp.x * 0.8 + wp.z * 0.6) * sway * uWindAmp;
  transformed.z += cos(uTime * 1.3 + wp.z * 0.9 + wp.x * 0.4) * sway * uWindAmp * 0.7;
  vec2 away = wp.xz - uPlayer.xz;
  float near = smoothstep(1.7, 0.25, length(away)) * (1.0 - smoothstep(1.6, 2.6, abs(wp.y - uPlayer.y)));
  transformed.xz += normalize(away + vec2(0.0001)) * near * sway * 0.55 * uBend;
  if (rnd >= uDensity) transformed = vec3(0.0);   // plant density: unused plants collapse to nothing`);
      }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'attribute vec2 tile;\nvarying vec2 vTile;\nvarying float vWorldY;\nvarying vec3 vWorldPos;\n#include <common>')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n vec4 wpos = modelMatrix * vec4(transformed, 1.0);\n vWorldY = wpos.y; vWorldPos = wpos.xyz;\n vTile = tile;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', 'varying vec2 vTile;\nvarying float vWorldY;\nvarying vec3 vWorldPos;\nuniform float uGroundFog, uFogTop, uFogThick;\n' + LIGHT_GLSL + (shadowsOn ? SHADOW_GLSL : '') + '#include <common>')
        // A merged quad repeats its block texture: vMapUv counts blocks, fract() picks the spot inside one tile.
        .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec2 blockUv = fract(vMapUv);
  vec2 atlasUv = (floor(vTile) + vec2(${e.toFixed(6)} + blockUv.x * ${(1 - 2 * e).toFixed(6)}, ${e.toFixed(6)} + (1.0 - blockUv.y) * ${(1 - 2 * e).toFixed(6)})) / vec2(${COLUMNS}.0, ${ROWS}.0);
  diffuseColor *= texture2D( map, atlasUv );
#endif`)
        // Vertex colour >= 1.5 marks light-emitting blocks: no day/night dimming, full texture colour.
        .replace('#include <color_fragment>', `#ifdef USE_COLOR
  float glowFlag = step(1.5, vColor.r);
  diffuseColor.rgb = mix(diffuseColor.rgb * vColor.rgb, diffuseColor.rgb / max(diffuse, vec3(0.001)) * 1.05, glowFlag);
#endif`)
        .replace('#include <fog_fragment>', `${shadowsOn ? shadowApply(name === 'plant') : ''}${LIGHT_APPLY}
#ifdef USE_FOG
  float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  float lowMist = clamp((uFogTop - vWorldY) / uFogThick, 0.0, 1.0);
  fogFactor = clamp(fogFactor + uGroundFog * lowMist * smoothstep(0.0, fogFar * 0.5, vFogDepth) * 0.9, 0.0, 1.0);
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`);
    };
  }

  const meshes = new Map();      // key -> { cx, cz, parts: Mesh[], tris }
  const genFlight = new Set();   // keys being generated
  const meshFlight = new Map();  // key -> stamp when the job was sent
  const touched = new Map();     // key -> stamp of the last edit that affects its mesh
  const results = [];            // worker replies waiting to be applied
  const edgeQueue = new Set();   // neighbour chunks that need a border fix after an edit
  const syncQueue = [];          // chunks to rebuild right now on the main thread
  const stat = { genMs: 0, meshMs: 0, applyMs: 0, dropped: 0, generated: 0, meshed: 0, syncBuilds: 0, triangles: 0, visible: 0 };
  let stamp = 0, radius = 0, rescan = true, timer = 0, jobId = 0;
  let pcx = NaN, pcz = NaN, fwdX = 0, fwdZ = 0, genWanted = [], meshWanted = [], fogFar = Infinity;

  function setRadius(r) { radius = r; rescan = true; }

  function dispose(key) {
    const m = meshes.get(key);
    if (!m) return;
    for (const part of m.parts) { scene.remove(part); part.geometry.dispose(); }
    stat.triangles -= m.tris;
    meshes.delete(key);
  }

  let onMeshApplied = null;      // (cx, cz, edit) for systems that depend on the terrain shape, like shadows
  function apply(cx, cz, result, edit = false) {
    const key = chunkKey(cx, cz);
    dispose(key);
    const parts = [];
    let tris = 0;
    for (const name of MESH_PARTS) {
      const buf = result[name];
      if (!buf?.index.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(buf.position, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
      geometry.setAttribute('tile', new THREE.BufferAttribute(buf.tile, 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(buf.color, 3));
      if (buf.rnd) geometry.setAttribute('rnd', new THREE.BufferAttribute(buf.rnd, 1));
      geometry.setIndex(new THREE.BufferAttribute(buf.index, 1));
      geometry.computeBoundingSphere(); // used by Three.js for frustum culling
      const mesh = new THREE.Mesh(geometry, materials[name]);
      mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
      mesh.userData.plant = name === 'plant';
      if (name === 'solid') mesh.layers.enable(shadowLayer);   // the terrain casts shadows; plants, water and dragons do not
      mesh.matrixAutoUpdate = false;     // chunks never move: skip the per-frame matrix work
      mesh.updateMatrix();
      scene.add(mesh);
      parts.push(mesh);
      tris += buf.index.length / 3;
    }
    stat.triangles += tris;
    meshes.set(key, { cx, cz, parts, tris });
    cullOne(meshes.get(key));
    onMeshApplied?.(cx, cz, edit);
  }

  const neighbours = (cx, cz) => {
    const out = new Array(9);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const d = voxels.chunks.get(chunkKey(cx + dx, cz + dz));
        if (!d) return null;
        out[(dz + 1) * 3 + dx + 1] = d;
      }
    }
    return out;
  };

  /**
   * A chunk is skipped when even its nearest point is deeper (along the view direction, which is
   * what the fog shader measures) than where the fog is fully opaque. It is then pure fog colour.
   */
  const view = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1 };
  const playerAt = { x: 0, z: 0 };
  function cullOne(m) {
    let visible = true;
    if (cullByFog && fogFar < Infinity) {
      visible = false;
      for (const part of m.parts) {
        const s = part.geometry.boundingSphere;
        const depth = (m.cx * CHUNK + s.center.x - view.x) * view.fx + (s.center.y - view.y) * view.fy + (m.cz * CHUNK + s.center.z - view.z) * view.fz;
        if (depth - s.radius <= fogFar) { visible = true; break; }
      }
    }
    // Plants have their own (shorter) draw distance.
    const near = Math.hypot(m.cx * CHUNK + CHUNK / 2 - playerAt.x, m.cz * CHUNK + CHUNK / 2 - playerAt.z) <= (plantRadius + 0.5) * CHUNK;
    for (const part of m.parts) part.visible = visible && (!part.userData.plant || near);
    return visible;
  }
  function cullAll() {
    let n = 0;
    for (const m of meshes.values()) if (cullOne(m)) n += m.parts.length;
    stat.visible = n;
  }

  /**
   * Called when a worker finishes. Terrain data is stored right away (cheap) and the next job is
   * sent at once, so workers never wait for the next frame. Meshes are turned into GPU geometry
   * later, inside update(), with a time budget.
   */
  function onReply(r) {
    if (r.type === 'chunk') {
      const key = chunkKey(r.cx, r.cz);
      genFlight.delete(key);
      stat.genMs = ema(stat.genMs, r.ms); stat.generated++;
      if (Math.max(Math.abs(r.cx - pcx), Math.abs(r.cz - pcz)) > radius + 2 || voxels.chunks.has(key)) stat.dropped++; // obsolete
      else { voxels.add(r.cx, r.cz, r.data); rescan = true; }
    } else results.push(r);
    pump();
  }

  /** Sends one mesh job. Returns false if no worker was free. */
  function sendMesh(cx, cz) {
    const key = chunkKey(cx, cz), chunks = neighbours(cx, cz);
    if (!chunks) return null;           // a neighbour is not loaded (any more): nothing to build
    if (meshFlight.has(key)) return null;
    const id = ++jobId, started = stamp;
    const sent = pool.run({ type: 'mesh', id, cx, cz, chunks, greedy, leaf: leafKeep }, [], onReply);
    if (sent) meshFlight.set(key, started);
    return sent;
  }
  function sendGenerate(cx, cz) {
    const key = chunkKey(cx, cz);
    const id = ++jobId;
    const sent = pool.run({ type: 'generate', id, cx, cz }, [], onReply);
    if (sent) genFlight.add(key);
    return sent;
  }

  function drain(budgetMs) {
    const start = performance.now();
    while (results.length && performance.now() - start < budgetMs) {
      const r = results.shift();
      const key = chunkKey(r.cx, r.cz);
      if (r.type === 'mesh') {
        const sentAt = meshFlight.get(key); meshFlight.delete(key);
        stat.meshMs = ema(stat.meshMs, r.ms); stat.meshed++;
        const tooFar = Math.max(Math.abs(r.cx - pcx), Math.abs(r.cz - pcz)) > radius + 1;
        if (tooFar || !voxels.chunks.has(key)) { stat.dropped++; continue; }
        if ((touched.get(key) ?? 0) > (sentAt ?? 0)) { stat.dropped++; edgeQueue.add(key); continue; } // edited while building
        apply(r.cx, r.cz, r.result);
      } else if (r.type === 'failed') {
        // A job that could not run: forget it so it is tried again on the next scan.
        if (r.id) { genFlight.clear(); meshFlight.clear(); rescan = true; }
      }
    }
    stat.applyMs = ema(stat.applyMs, performance.now() - start);
  }

  function scan() {
    rescan = false;
    const far = (cx, cz, extra) => Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > radius + extra;
    for (const [key, m] of meshes) if (far(m.cx, m.cz, 1)) dispose(key);
    for (const key of [...voxels.chunks.keys()]) {
      const comma = key.indexOf(',');
      if (far(Number(key.slice(0, comma)), Number(key.slice(comma + 1)), 2)) voxels.remove(key);
    }
    if (voxels.chunks.size > CACHE_LIMIT) {            // safety net, normally never reached
      const list = [...voxels.chunks.keys()].map((k) => { const [a, b] = k.split(',').map(Number); return [k, Math.hypot(a - pcx, b - pcz)]; });
      list.sort((a, b) => b[1] - a[1]);
      for (const [k] of list.slice(0, voxels.chunks.size - CACHE_LIMIT)) { dispose(k); voxels.remove(k); }
    }
    genWanted = []; meshWanted = [];
    for (const [dx, dz] of rankedOffsets(radius + 1, fwdX, fwdZ)) {
      const cx = pcx + dx, cz = pcz + dz, key = chunkKey(cx, cz);
      if (!voxels.chunks.has(key)) { if (!genFlight.has(key)) genWanted.push([cx, cz]); }
      else if (Math.abs(dx) <= radius && Math.abs(dz) <= radius && !meshes.has(key) && !meshFlight.has(key)) meshWanted.push([cx, cz]);
    }
  }

  /** Re-ranks wanted chunks if something changed, then keeps every free worker busy. */
  function pump() {
    if (!Number.isFinite(pcx)) return;
    if (rescan) scan();
    while (pool.free() > 0) {
      const edge = edgeQueue.values().next().value;
      if (edge !== undefined) {
        edgeQueue.delete(edge);
        if (!meshes.has(edge)) continue;
        const [a, b] = edge.split(',').map(Number);
        if (sendMesh(a, b) === false) { edgeQueue.add(edge); break; }
        continue;
      }
      const m = meshWanted.shift();
      if (m) { if (sendMesh(m[0], m[1]) === false) break; continue; }
      const g = genWanted.shift();
      if (g) { if (sendGenerate(g[0], g[1]) === false) break; continue; }
      break;
    }
  }

  return {
    fogUniforms,
    /** Multiplies every block colour: how the time of day and weather light the terrain. */
    setTint(r, g, b) { for (const m of Object.values(materials)) m.color.setRGB(r, g, b); },
    /** Plant draw distance in chunks, wind strength (0 = no sway) and whether plants bend away from the player. */
    setVegetation({ radius, wind, bend, density }) {
      if (density !== undefined) plantUniforms.uDensity.value = density;
      if (radius !== undefined && radius !== plantRadius) { plantRadius = radius; cullAll(); }
      if (wind !== undefined) plantUniforms.uWindAmp.value = wind;
      if (bend !== undefined) plantUniforms.uBend.value = bend ? 1 : 0;
    },
    /** Called every frame: shader time and the player position used for bending. */
    /** Tree quality 0 (thin leaves), 1 (most leaves), 2 (all leaves). Rebuilds meshes when it changes. */
    setTreeQuality(level) {
      const keep = level <= 0 ? 0.55 : level === 1 ? 0.8 : 1;
      if (keep !== leafKeep) { leafKeep = keep; this.rebuildAll(); }
    },
    animatePlants(time, px, py, pz) { plantUniforms.uTime.value = time; plantUniforms.uPlayer.value.set(px, py, pz); },
    setRadius,
    /** fn(cx, cz, edit) runs whenever a chunk mesh is replaced. */
    onMeshApplied(fn) { onMeshApplied = fn; },
    /** Milliseconds per frame the game may spend on finished chunks (1-12). */
    setBudget(ms) { applyBudgetMs = Math.max(1, Math.min(12, ms)); },
    /** Turns greedy meshing or fog culling on or off (rebuilds meshes when meshing changes). */
    configure(o = {}) {
      if ('cullByFog' in o) { cullByFog = Boolean(o.cullByFog); cullAll(); }
      if ('greedy' in o && Boolean(o.greedy) !== greedy) { greedy = Boolean(o.greedy); this.rebuildAll(); }
    },
    get options() { return { greedy, cullByFog }; },
    /** Keys of chunks whose meshes changed; the first key is the chunk that was edited. */
    /** Light blocks near the player (from survival/lights.js). `gain` 0..1 scales them (weaker in daylight). */
    setLights(list, gain, time) {
      const n = Math.min(8, list.length);
      for (let i = 0; i < n; i++) { const L = list[i]; lightUniforms.uLights.value[i].set(L.x, L.y, L.z, L.radius); lightUniforms.uLightCols.value[i].set(L.rgb[0], L.rgb[1], L.rgb[2], L.flicker); }
      lightUniforms.uLightN.value = n; lightUniforms.uLightGain.value = gain; lightUniforms.uLightT.value = time;
    },
    markDirty(keys) {
      stamp++;
      keys.forEach((key, i) => {
        touched.set(key, stamp);
        if (i === 0) syncQueue.push(key); else edgeQueue.add(key);
      });
    },
    /** fx,fz: horizontal look direction; fogFarDistance: where the fog is fully opaque;
     *  eye: { x,y,z, fx,fy,fz } camera position and unit view direction (for fog culling). */
    update(px, pz, dt = 0.016, fx = 0, fz = 0, fogFarDistance = Infinity, eye = null) {
      const cx = Math.floor(px / CHUNK), cz = Math.floor(pz / CHUNK);
      if (cx !== pcx || cz !== pcz) { pcx = cx; pcz = cz; rescan = true; }
      if (turnedEnough(fx, fz, fwdX, fwdZ)) { fwdX = fx; fwdZ = fz; rescan = true; }
      fogFar = fogFarDistance;
      playerAt.x = px; playerAt.z = pz;
      if (eye) Object.assign(view, eye);
      timer += dt;

      // 1. Player edits: rebuild the edited chunk now so the change shows on this very frame.
      while (syncQueue.length) {
        const key = syncQueue.pop(), m = meshes.get(key);
        if (!m) continue;
        const chunks = neighbours(m.cx, m.cz);
        if (!chunks) { edgeQueue.add(key); continue; }
        apply(m.cx, m.cz, meshChunk((dx, dz) => chunks[(dz + 1) * 3 + dx + 1], { greedy, leaf: leafKeep, cx: m.cx, cz: m.cz }), true);
        stat.syncBuilds++;
      }

      drain(applyBudgetMs);
      if (timer > RESCAN_SECONDS) { cullAll(); timer = 0; rescan = true; }

      pump();
    },
    stats: () => ({
      chunks: voxels.chunks.size, meshes: meshes.size, pending: genFlight.size + meshFlight.size,
      queued: genWanted.length + meshWanted.length + edgeQueue.size, backlog: results.length, visibleParts: stat.visible,
      triangles: Math.max(0, Math.round(stat.triangles)), workers: pool.stats(),
      genMs: stat.genMs, meshMs: stat.meshMs, applyMs: stat.applyMs, dropped: stat.dropped,
      generated: stat.generated, meshed: stat.meshed, syncBuilds: stat.syncBuilds,
    }),
    /** Geometry memory in bytes, an estimate from the vertex and index counts. */
    geometryBytes() {
      let b = 0;
      for (const m of meshes.values()) for (const p of m.parts) {
        const g = p.geometry;
        b += (g.attributes.position.count * (12 + 8 + 8 + 12)) + (g.index?.count ?? 0) * 4;
      }
      return b;
    },
    /** Rebuilds every mesh (used after the graphics context was lost and restored). */
    rebuildAll() { for (const m of [...meshes.values()]) edgeQueue.add(chunkKey(m.cx, m.cz)); stamp++; for (const k of edgeQueue) touched.set(k, stamp); },
    destroy() {
      for (const key of [...meshes.keys()]) dispose(key);
      for (const key of [...voxels.chunks.keys()]) voxels.remove(key);
      results.length = 0; genFlight.clear(); meshFlight.clear(); edgeQueue.clear(); syncQueue.length = 0;
      materials.solid.dispose();
      materials.water.dispose();
      materials.plant.dispose();
    },
  };
}
