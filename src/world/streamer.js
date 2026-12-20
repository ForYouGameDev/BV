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
import { meshChunk } from './mesher.js';
import { chunkKey } from './voxels.js';
import { rankedOffsets, turnedEnough } from './chunkpriority.js';

let applyBudgetMs = 4;         // main-thread time spent turning worker results into geometry per frame
const RESCAN_SECONDS = 0.4;
const CACHE_LIMIT = 900;       // hard cap on loaded chunks, whatever the view distance
const HALF_DIAGONAL = 12;      // a chunk is at most this far from its centre (16 * sqrt(2) / 2)
const ema = (old, v) => (old ? old * 0.9 + v * 0.1 : v);

export function createStreamer({ scene, voxels, pool, atlas, greedy: greedyOpt = true, cullByFog: cullOpt = true }) {
  let greedy = greedyOpt, cullByFog = cullOpt;
  const e = 0.02 / TILE;
  const materials = {
    solid: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 }),
    water: new THREE.MeshBasicMaterial({
      map: atlas, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }),
  };
  // Low mist: fog that is thickest near a chosen height. Shared by both materials.
  const fogUniforms = { uGroundFog: { value: 0 }, uFogTop: { value: 40 }, uFogThick: { value: 12 } };
  for (const material of Object.values(materials)) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fogUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'attribute vec2 tile;\nvarying vec2 vTile;\nvarying float vWorldY;\n#include <common>')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;\n vTile = tile;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', 'varying vec2 vTile;\nvarying float vWorldY;\nuniform float uGroundFog, uFogTop, uFogThick;\n#include <common>')
        // A merged quad repeats its block texture: vMapUv counts blocks, fract() picks the spot inside one tile.
        .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec2 blockUv = fract(vMapUv);
  vec2 atlasUv = (vTile + vec2(${e.toFixed(6)} + blockUv.x * ${(1 - 2 * e).toFixed(6)}, ${e.toFixed(6)} + (1.0 - blockUv.y) * ${(1 - 2 * e).toFixed(6)})) / vec2(${COLUMNS}.0, ${ROWS}.0);
  diffuseColor *= texture2D( map, atlasUv );
#endif`)
        .replace('#include <fog_fragment>', `#ifdef USE_FOG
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

  function apply(cx, cz, result) {
    const key = chunkKey(cx, cz);
    dispose(key);
    const parts = [];
    let tris = 0;
    for (const name of ['solid', 'water']) {
      const buf = result[name];
      if (!buf.index.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(buf.position, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
      geometry.setAttribute('tile', new THREE.BufferAttribute(buf.tile, 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(buf.color, 3));
      geometry.setIndex(new THREE.BufferAttribute(buf.index, 1));
      geometry.computeBoundingSphere(); // used by Three.js for frustum culling
      const mesh = new THREE.Mesh(geometry, materials[name]);
      mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
      mesh.matrixAutoUpdate = false;     // chunks never move: skip the per-frame matrix work
      mesh.updateMatrix();
      scene.add(mesh);
      parts.push(mesh);
      tris += buf.index.length / 3;
    }
    stat.triangles += tris;
    meshes.set(key, { cx, cz, parts, tris });
    cullOne(meshes.get(key));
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
    for (const part of m.parts) part.visible = visible;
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
    const sent = pool.run({ type: 'mesh', id, cx, cz, chunks, greedy }, [], onReply);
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
    setTint(r, g, b) { materials.solid.color.setRGB(r, g, b); materials.water.color.setRGB(r, g, b); },
    setRadius,
    /** Milliseconds per frame the game may spend on finished chunks (1-12). */
    setBudget(ms) { applyBudgetMs = Math.max(1, Math.min(12, ms)); },
    /** Turns greedy meshing or fog culling on or off (rebuilds meshes when meshing changes). */
    configure(o = {}) {
      if ('cullByFog' in o) { cullByFog = Boolean(o.cullByFog); cullAll(); }
      if ('greedy' in o && Boolean(o.greedy) !== greedy) { greedy = Boolean(o.greedy); this.rebuildAll(); }
    },
    get options() { return { greedy, cullByFog }; },
    /** Keys of chunks whose meshes changed; the first key is the chunk that was edited. */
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
      if (eye) Object.assign(view, eye);
      timer += dt;

      // 1. Player edits: rebuild the edited chunk now so the change shows on this very frame.
      while (syncQueue.length) {
        const key = syncQueue.pop(), m = meshes.get(key);
        if (!m) continue;
        const chunks = neighbours(m.cx, m.cz);
        if (!chunks) { edgeQueue.add(key); continue; }
        apply(m.cx, m.cz, meshChunk((dx, dz) => chunks[(dz + 1) * 3 + dx + 1], { greedy }));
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
    },
  };
}
