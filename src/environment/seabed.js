/**
 * Seabed life: seagrass, kelp, seaweed, coral, aquatic flowers, rocks and deep glow plants.
 *
 * - Deterministic: what grows where depends only on the world seed and the column (same on every visit; nothing to save).
 * - Placed only on columns below the water surface (never on land, never in chunks without water).
 * - Habitat by depth and climate: warm shallows -> coral reefs, cold/temperate -> kelp forests, everywhere -> seagrass,
 *   fresh/shallow -> flowers, deep (>16 m) -> sparse glow plants and rocks.
 * - ONE InstancedMesh per kind (6 draw calls at most). Cells (8 m) are generated lazily with a per-frame budget,
 *   cached, and only those near the camera are written into the instance buffers; far cells use thinner LOD.
 * Pure placement logic is exported (`plantsForCell`) so it is testable in node.
 */
import * as THREE from 'three';

export const SEA = 32, CELL = 8;
export const KINDS = ['seagrass', 'kelp', 'coral', 'flower', 'rock', 'glow'];
const CAPS = { seagrass: 2400, kelp: 420, coral: 900, flower: 220, rock: 260, glow: 200 };

const hash = (a, b, c, s) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + s * 1274126177) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const seedNumber = (seed) => { let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h | 0; };

/** Plants of one 8x8 m cell: [{kind,x,y,z,s,h,hue}], y = seabed top. `column(x,z)` -> { h, f:{t,m} }. */
export function plantsForCell(cx, cz, seedN, column) {
  const out = [];
  for (let i = 0; i < 14; i++) {
    const x = cx * CELL + hash(cx, cz, i * 3, seedN) * CELL, z = cz * CELL + hash(cx, cz, i * 3 + 1, seedN) * CELL;
    const col = column(Math.floor(x), Math.floor(z)), depth = SEA - col.h;
    if (depth < 1) continue;                                         // land or flush with the surface: nothing grows
    const r = hash(cx, cz, i * 3 + 2, seedN), t = col.f?.t ?? 0.5, y = col.h + 1;
    const warm = t > 0.58, cold = t < 0.38, base = { x, y, z, hue: hash(cx, cz, i + 50, seedN), s: 0.8 + hash(cx, cz, i + 90, seedN) * 0.6 };
    if (depth > 16) { if (r < 0.2) out.push({ ...base, kind: 'glow', h: 0.8 + base.s }); else if (r < 0.3) out.push({ ...base, kind: 'rock', h: 0.6 + base.s * 0.8 }); continue; }
    if (warm && depth >= 2 && depth <= 13 && r < 0.4) { out.push({ ...base, kind: 'coral', h: 0.5 + base.s * 1.2 }); continue; }
    if (!warm && depth >= 4 && r < (cold ? 0.4 : 0.22)) { out.push({ ...base, kind: 'kelp', h: Math.min(depth - 0.8, 3 + base.s * 6) }); continue; }
    if (depth <= 5 && r > 0.93) { out.push({ ...base, kind: 'flower', h: 0.2 }); continue; }
    if (r > 0.88) { out.push({ ...base, kind: 'rock', h: 0.3 + base.s * 0.4 }); continue; }
    out.push({ ...base, kind: 'seagrass', h: 0.7 + base.s * 0.9 });
  }
  return out;
}

function leafTexture(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 16; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const bladeTex = () => leafTexture((g) => { for (const [x, h, c] of [[2, 10, '#2f9a58'], [5, 14, '#3fb86a'], [8, 11, '#2a8a50'], [11, 15, '#48c474'], [13, 9, '#35a860']]) { g.fillStyle = c; g.fillRect(x, 16 - h, 2, h); g.fillStyle = '#7ae0a0'; g.fillRect(x, 16 - h, 1, 2); } });
const kelpTex = () => leafTexture((g) => { g.fillStyle = '#6a8a2a'; g.fillRect(6, 0, 3, 16); g.fillStyle = '#4e6e1c'; g.fillRect(7, 0, 1, 16); for (let y = 1; y < 16; y += 4) { g.fillStyle = '#8aa83a'; g.fillRect(3, y, 4, 2); g.fillRect(9, y + 2, 4, 2); } });

function crossGeometry(width, segments = 1) {          // two crossed quads, origin at the bottom, uv.y = 1 at the top
  const p = [], uv = [], idx = []; let n = 0;
  for (const a of [0, Math.PI / 2]) {
    const dx = Math.cos(a) * width / 2, dz = Math.sin(a) * width / 2;
    for (let s = 0; s <= segments; s++) { const y = s / segments; p.push(-dx, y, -dz, dx, y, dz); uv.push(0, y, 1, y); }
    for (let s = 0; s < segments; s++) { const b = n + s * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    n += (segments + 1) * 2;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export function createSeabed({ scene, generator, seed }) {
  const seedN = seedNumber(seed), cells = new Map(), time = { value: 0 };
  const sway = (mat, amount) => { mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = time; sh.vertexShader = `uniform float uTime;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\n transformed.x += sin(uTime * 1.4 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5) * ${amount.toFixed(2)} * uv.y * uv.y;\n#endif`); }; return mat; };
  const mk = (kind, geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, CAPS[kind]); m.count = 0; m.frustumCulled = false; m.visible = false; m.name = `seabed-${kind}`; scene.add(m); return m; };
  const alpha = (map, amount) => sway(new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }), amount);
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const meshes = {
    seagrass: mk('seagrass', crossGeometry(0.9), alpha(bladeTex(), 0.18)),
    kelp: mk('kelp', crossGeometry(0.9, 6), alpha(kelpTex(), 0.5)),
    coral: mk('coral', box, new THREE.MeshBasicMaterial({ color: 0xffffff })),
    flower: mk('flower', box, new THREE.MeshBasicMaterial({ color: 0xffffff })),
    rock: mk('rock', box, new THREE.MeshBasicMaterial({ color: 0xffffff })),
    glow: mk('glow', box, new THREE.MeshBasicMaterial({ color: 0xffffff })),
  };
  for (const k of ['coral', 'flower', 'rock', 'glow']) meshes[k].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPS[k] * 3), 3);
  const CORAL = ['#ff6f91', '#ff9a3c', '#c76bff', '#ffd23f', '#ff5a5a', '#4fd6c8'].map((c) => new THREE.Color(c)), GLOW = ['#4af0ff', '#7affc8', '#9a8aff'].map((c) => new THREE.Color(c));
  const ROCK = new THREE.Color('#7b8088'), FLOWER = [new THREE.Color('#ffd0ec'), new THREE.Color('#fff2a0')];
  let density = 1, enabled = true, lastX = 1e9, lastZ = 1e9, cool = 0, built = 0, pending = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color(1, 1, 1);

  function rebuild(px, pz, radius) {
    const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
    const c0x = Math.floor((px - radius) / CELL), c1x = Math.floor((px + radius) / CELL), c0z = Math.floor((pz - radius) / CELL), c1z = Math.floor((pz + radius) / CELL);
    pending = [];
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      const d = Math.hypot((cx + 0.5) * CELL - px, (cz + 0.5) * CELL - pz); if (d > radius) continue;
      const key = `${cx},${cz}`; let list = cells.get(key);
      if (!list) { pending.push([d, cx, cz, key]); continue; }
      const far = d > radius * 0.55;                                                   // LOD: far cells keep every 2nd small plant, no flowers
      for (let i = 0; i < list.length; i++) {
        const p = list[i], m = meshes[p.kind];
        if (far && (p.kind === 'flower' || (p.kind === 'seagrass' && i % 2) || (p.kind === 'rock' && p.h < 0.5))) continue;
        const n = counts[p.kind]; if (n >= CAPS[p.kind]) continue;
        const yaw = p.hue * 6.28;
        q.setFromAxisAngle(up, yaw); pos.set(p.x, p.y, p.z);
        if (p.kind === 'seagrass') scl.set(1, p.h, 1);
        else if (p.kind === 'kelp') scl.set(1, p.h, 1);
        else if (p.kind === 'coral') { scl.set(0.35 + p.hue * 0.5, p.h, 0.35 + ((p.hue * 7) % 1) * 0.5); }
        else if (p.kind === 'flower') { scl.set(0.5, 0.12, 0.5); pos.y = 33.02; }              // lily-pad style flower on the surface
        else if (p.kind === 'rock') scl.set(0.6 + p.hue, p.h, 0.6 + ((p.hue * 5) % 1));
        else scl.set(0.25, p.h, 0.25);
        m4.compose(pos, q, scl); m.setMatrixAt(n, m4);
        if (m.instanceColor) { const c = p.kind === 'coral' ? CORAL[Math.floor(p.hue * 97) % CORAL.length] : p.kind === 'glow' ? GLOW[Math.floor(p.hue * 97) % GLOW.length] : p.kind === 'flower' ? FLOWER[Math.floor(p.hue * 97) % 2] : ROCK; m.setColorAt(n, c); }
        counts[p.kind] = n + 1;
      }
    }
    for (const k of KINDS) { const m = meshes[k]; m.count = counts[k]; m.visible = counts[k] > 0 && enabled; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    pending.sort((a, b) => a[0] - b[0]);
  }

  return {
    setEnabled(v) { enabled = v; for (const k of KINDS) meshes[k].visible = v && meshes[k].count > 0; },
    /** 0..1.5 : vegetation density slider (scales the draw radius). */
    setDensity(v) { density = v; lastX = 1e9; },
    setTint(r, g, b) { for (const k of KINDS) meshes[k].material.color.setRGB(r, g, b); },
    update(dt, player) {
      if (!enabled) return;
      time.value += dt;
      const radius = 14 + 34 * density, px = player.pos.x, pz = player.pos.z;
      // generate a few cells per frame (nearest first)
      let budget = 5;
      while (pending.length && budget-- > 0) { const [, cx, cz, key] = pending.shift(); if (!cells.has(key)) { cells.set(key, plantsForCell(cx, cz, seedN, (x, z) => generator.column(x, z))); built++; lastX = 1e9; } }
      cool -= dt;
      if (cool <= 0 && (Math.hypot(px - lastX, pz - lastZ) > 6 || (lastX === 1e9))) { cool = 0.4; lastX = px; lastZ = pz; rebuild(px, pz, radius); if (cells.size > 900) { for (const k of cells.keys()) { const [a, b] = k.split(',').map(Number); if (Math.hypot((a + 0.5) * CELL - px, (b + 0.5) * CELL - pz) > radius * 2.2) cells.delete(k); } } }
    },
    stats: () => ({ cells: cells.size, built, instances: Object.fromEntries(KINDS.map((k) => [k, meshes[k].count])), drawCalls: KINDS.filter((k) => meshes[k].visible).length }),
    dispose() { for (const k of KINDS) { const m = meshes[k]; scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); m.dispose(); } cells.clear(); },
  };
}
