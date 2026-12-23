/**
 * Far terrain: a lightweight rendering of the same procedural world beyond the editable voxel chunks.
 *
 *  - A quadtree of square tiles (32 m ... 512 m). Near the voxel edge the tiles are small (step 4 m); they grow with
 *    distance (step up to 64 m). Each tile is one 8x8 heightmap built by the world worker from generator.farSample,
 *    coloured from the real block textures, with a skirt so tiles of different detail never leave cracks.
 *  - Nothing is stored for far terrain: voxel data stays authoritative, tiles are only a picture of it.
 *  - The tile set is only re-chosen when the player has moved into a new 32 m cell (hysteresis), tiles are cached,
 *    built one at a time in the background, and an old tile stays visible until its replacements are built (no holes).
 *  - Where the far mesh overlaps the voxel area it is lowered by up to 1 m so it can never poke through or z-fight.
 *  - Not drawn: sky islands and caverns (they exist only as voxel chunks); water is an opaque far-water colour.
 */
import * as THREE from 'three';
import { farIndices, VERTS } from './farbuild.js';

const ROOT = 512, MIN_TILE = 32, CELL = 32, MAX_TILES = 220, CACHE = 700;

export function createFarTerrain({ scene, pool }) {
  const group = new THREE.Group(); group.name = 'far-terrain'; group.frustumCulled = false; scene.add(group);
  const index = new THREE.BufferAttribute(farIndices(), 1);
  const uniforms = { uCenter: { value: new THREE.Vector2() }, uRm: { value: 96 }, uDip: { value: 1 } };
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'uniform vec2 uCenter; uniform float uRm, uDip;\n#include <common>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec4 fwp = modelMatrix * vec4(transformed, 1.0);
  float fcd = max(abs(fwp.x - uCenter.x), abs(fwp.z - uCenter.y));
  transformed.y -= uDip * (1.0 - smoothstep(uRm - 16.0, uRm + 8.0, fcd));`);
  };
  const tiles = new Map();              // key -> { x0, z0, size, state: 'want'|'building'|'ready'|'failed', geo, mesh, last }
  let enabled = true, maxDist = 0, rm = 96, cx = NaN, cz = NaN, settingsKey = '', nextId = 1, tick = 0;
  let desired = [], visible = new Set(), lastRefresh = 0;
  const stats = { tiles: 0, visible: 0, building: 0, built: 0, ms: 0, triangles: 0, drawCalls: 0, rebuilds: 0, byLod: {} };

  const key = (x, z, s) => `${s}:${x}:${z}`;
  const nearestDist = (x0, z0, s, px, pz) => Math.hypot(Math.max(x0 - px, 0, px - (x0 + s)), Math.max(z0 - pz, 0, pz - (z0 + s)));
  const farCheb = (x0, z0, s, px, pz) => Math.max(Math.abs(x0 - px), Math.abs(x0 + s - px), Math.abs(z0 - pz), Math.abs(z0 + s - pz));

  function select(px, pz) {
    const out = [];
    const walk = (x0, z0, s) => {
      if (nearestDist(x0, z0, s, px, pz) > maxDist) return;
      if (farCheb(x0, z0, s, px, pz) < rm - 40) return;                 // wholly inside the voxel area
      if (s > MIN_TILE && nearestDist(x0, z0, s, px, pz) < s * 1.5) {
        const h = s / 2; walk(x0, z0, h); walk(x0 + h, z0, h); walk(x0, z0 + h, h); walk(x0 + h, z0 + h, h);
        return;
      }
      out.push({ x0, z0, size: s, key: key(x0, z0, s) });
    };
    const r0x = Math.floor((px - maxDist) / ROOT), r1x = Math.floor((px + maxDist) / ROOT), r0z = Math.floor((pz - maxDist) / ROOT), r1z = Math.floor((pz + maxDist) / ROOT);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) walk(rx * ROOT, rz * ROOT, ROOT);
    return out;
  }

  const overlaps = (a, b) => a.x0 < b.x0 + b.size && b.x0 < a.x0 + a.size && a.z0 < b.z0 + b.size && b.z0 < a.z0 + a.size;

  function request(px, pz) {
    if (pool.free() < 1) return;
    let best = null, bd = Infinity;
    for (const d of desired) {
      const t = tiles.get(d.key);
      if (t && t.state !== 'want') continue;
      const dist = nearestDist(d.x0, d.z0, d.size, px, pz);
      if (dist < bd) { bd = dist; best = d; }
    }
    if (!best) return;
    let t = tiles.get(best.key);
    if (!t) { t = { ...best, state: 'want', last: tick }; tiles.set(best.key, t); }
    const id = nextId++;
    t.state = 'building'; stats.building++;
    const ok = pool.run({ type: 'far', id, key: best.key, x0: best.x0, z0: best.z0, size: best.size }, [], (r) => {
      stats.building = Math.max(0, stats.building - 1);
      if (!tiles.has(best.key)) return;
      if (r.type !== 'far') { t.state = 'failed'; t.retry = tick + 600; return; }
      t.data = { pos: r.pos, col: r.col, minY: r.minY, maxY: r.maxY };
            t.state = 'ready'; stats.built++; stats.ms += r.ms;
      dirty = true;
    });
    if (!ok) { t.state = 'want'; stats.building = Math.max(0, stats.building - 1); }
  }

  // ---- merging: all visible tiles inside one 512 m root cell are combined into ONE mesh (one draw call) ------------
  const merged = new Map();            // root key -> { mesh, sig, geo }
  const rootOf = (t) => `${Math.floor(t.x0 / ROOT)}:${Math.floor(t.z0 / ROOT)}`;
  function rebuildRoot(rk, list) {
    const sig = list.map((t) => t.key).sort().join('|');
    let m = merged.get(rk);
    if (m && m.sig === sig) return;
    const ox = Math.floor(list[0].x0 / ROOT) * ROOT, oz = Math.floor(list[0].z0 / ROOT) * ROOT;
    const vN = list.length * VERTS, pos = new Float32Array(vN * 3), col = new Float32Array(vN * 3), idxSrc = index.array;
    const idx = new Uint32Array(list.length * idxSrc.length);
    let minY = 1e9, maxY = -1e9;
    list.forEach((t, n) => {
      const dx = t.x0 - ox, dz = t.z0 - oz, p = t.data.pos;
      for (let v = 0; v < VERTS; v++) { pos[(n * VERTS + v) * 3] = p[v * 3] + dx; pos[(n * VERTS + v) * 3 + 1] = p[v * 3 + 1]; pos[(n * VERTS + v) * 3 + 2] = p[v * 3 + 2] + dz; }
      col.set(t.data.col, n * VERTS * 3);
      for (let i = 0; i < idxSrc.length; i++) idx[n * idxSrc.length + i] = idxSrc[i] + n * VERTS;
      minY = Math.min(minY, t.data.minY); maxY = Math.max(maxY, t.data.maxY);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    if (!m) { m = { mesh: new THREE.Mesh(geo, material) }; m.mesh.matrixAutoUpdate = false; group.add(m.mesh); merged.set(rk, m); }
    else m.mesh.geometry.dispose();
    m.mesh.geometry = geo; m.mesh.position.set(ox, 0, oz); m.mesh.updateMatrix(); m.mesh.visible = true; m.sig = sig; m.tris = idx.length / 3; stats.rebuilds++;
  }

  let dirty = true;
  function refreshVisibility() {
    dirty = false;
    const show = new Set(), unbuilt = [];
    for (const d of desired) { const t = tiles.get(d.key); if (t?.state === 'ready') show.add(d.key); else unbuilt.push(d); }
    // keep an old tile while any of its replacements is still missing
    if (unbuilt.length) for (const [k, t] of tiles) if (t.state === 'ready' && !show.has(k) && visible.has(k) && unbuilt.some((u) => overlaps(u, t))) show.add(k);
    const byRoot = new Map(); const byLod = {};
    for (const k of show) { const t = tiles.get(k); t.last = tick; byLod[t.size] = (byLod[t.size] ?? 0) + 1; const rk = rootOf(t); if (!byRoot.has(rk)) byRoot.set(rk, []); byRoot.get(rk).push(t); }
    let tri = 0;
    for (const [rk, list] of byRoot) { rebuildRoot(rk, list); tri += merged.get(rk).tris; }
    for (const [rk, m] of merged) if (!byRoot.has(rk)) { m.mesh.visible = false; m.sig = ''; }
    visible = show; stats.visible = show.size; stats.drawCalls = byRoot.size; stats.triangles = tri; stats.byLod = byLod;
  }

  function evict() {
    if (tiles.size <= CACHE) return;
    const old = [...tiles.entries()].filter(([k, t]) => !visible.has(k) && t.state !== 'building' && !desired.some((d) => d.key === k)).sort((a, b) => a[1].last - b[1].last);
    for (const [k, t] of old) { if (tiles.size <= CACHE * 0.8) break; tiles.delete(k); }
  }

  const api = {
    stats: () => ({ ...stats, tiles: tiles.size, enabled, maxDist, geometryKB: Math.round([...merged.values()].reduce((n, m) => n + m.mesh.geometry.attributes.position.array.byteLength * 2 + m.mesh.geometry.index.array.byteLength, 0) / 1024) }),
    group, uniforms, material, tiles,
    /** Tiles currently drawn (rects), for tests and the debug panel. */
    visibleTiles: () => [...visible].map((k) => tiles.get(k)).filter(Boolean),
    setEnabled(v) { enabled = Boolean(v); group.visible = enabled; },
    /** radiusChunks: voxel radius; dist: how far beyond it the far terrain reaches (m). 0 turns it off. */
    configure(radiusChunks, dist) { rm = radiusChunks * 16; maxDist = rm + dist; uniforms.uRm.value = rm; api.setEnabled(dist > 0); },
    update(px, pz, tint, dt = 0.016) {
      tick++;
      if (!enabled || maxDist <= rm) return;
      uniforms.uCenter.value.set(px, pz);
      material.color.setRGB(tint[0], tint[1], tint[2]);
      const ncx = Math.floor(px / CELL), ncz = Math.floor(pz / CELL), sk = `${rm}:${maxDist}`;
      if (ncx !== cx || ncz !== cz || sk !== settingsKey) {
        cx = ncx; cz = ncz; settingsKey = sk;
        const spx = (cx + 0.5) * CELL, spz = (cz + 0.5) * CELL;
        desired = select(spx, spz);
        if (desired.length > MAX_TILES) desired = desired.sort((a, b) => nearestDist(a.x0, a.z0, a.size, spx, spz) - nearestDist(b.x0, b.z0, b.size, spx, spz)).slice(0, MAX_TILES);
        for (const [k, t] of tiles) if (t.state === 'failed' && tick > (t.retry ?? 0)) { tiles.delete(k); }
        dirty = true; evict();
      }
      for (let i = 0; i < 2; i++) request(cx * CELL + CELL / 2, cz * CELL + CELL / 2);
      if (dirty && (tick - lastRefresh >= 8 || stats.building === 0)) { lastRefresh = tick; refreshVisibility(); }
    },
    /** Forget everything (new world / seed). */
    clear() { for (const m of merged.values()) { group.remove(m.mesh); m.mesh.geometry.dispose(); } merged.clear(); tiles.clear(); visible = new Set(); desired = []; cx = cz = NaN; },
    dispose() { api.clear(); scene.remove(group); material.dispose(); },
  };
  return api;
}
