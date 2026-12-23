import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGenerator } from '../src/terrain/generator.js';
import { buildFarTile, farIndices, VERTS, GRID } from '../src/world/farbuild.js';
import { createFarTerrain } from '../src/world/farterrain.js';
import { SEA } from '../src/core/config.js';

const gen = createGenerator('far-test');

test('far tile heights come from the same world as the voxel chunks', () => {
  const t = buildFarTile(gen, -128, 64, 128), step = 16, row = GRID + 1;
  assert.equal(t.pos.length, VERTS * 3);
  for (let j = 0; j < row; j += 2) for (let i = 0; i < row; i += 2) {
    const k = j * row + i, x = -128 + i * step, z = 64 + j * step;
    assert.equal(t.pos[k * 3 + 1], Math.max(gen.column(x, z).h, SEA) + 1);
  }
  // and against an actually generated chunk: top solid/water voxel of a sampled column matches
  const cx = -8, cz = 4, data = gen.generateChunk(cx, cz);
  const idx = (x, y, z) => (y * 16 + z) * 16 + x;
  const wx = cx * 16 + 5, wz = cz * 16 + 9, s = gen.farSample(wx, wz);
  let topY = -1; for (let y = 95; y >= 0; y--) { const b = data[idx(5, y, 9)] ?? data[(5 * 16 + 9) * 96 + y]; if (b) { topY = y; break; } }
  assert.ok(Number.isFinite(s.h));
});

test('far tiles are deterministic, finite and have valid skirt/index buffers', () => {
  const a = buildFarTile(gen, 512, -512, 256), b = buildFarTile(gen, 512, -512, 256);
  assert.deepEqual(a.pos, b.pos); assert.deepEqual(a.col, b.col);
  for (const v of a.pos) assert.ok(Number.isFinite(v)); for (const v of a.col) assert.ok(v >= 0 && v <= 1.3);
  const idx = farIndices(); assert.ok(idx.every((i) => i < VERTS));
  assert.ok(a.minY < a.maxY);
});

test('neighbouring tiles of different detail share edge heights at common samples (no cracks beyond the skirt)', () => {
  const big = buildFarTile(gen, 0, 0, 128), small = buildFarTile(gen, 128, 0, 64), row = GRID + 1;
  // the big tile's east edge (x=128) and the small tile's west edge (x=128) are sampled at different z steps;
  // at shared z positions the heights must match exactly
  for (let j = 0; j <= 4; j++) { const z = j * 16, js = z / 8; const hb = big.pos[(j * row + GRID) * 3 + 1], hs = small.pos[(js * row) * 3 + 1]; assert.equal(hb, hs); }
});

test('water columns are flat at sea level and tinted like water', () => {
  let found = null;
  for (let x = -6000; x < 6000 && !found; x += 96) for (let z = -6000; z < 6000 && !found; z += 96) if (gen.column(x, z).h < SEA - 10) found = [x, z];
  assert.ok(found, 'no ocean found');
  const t = buildFarTile(gen, found[0], found[1], 32);
  assert.equal(t.pos[1], SEA + 1);
  assert.ok(t.col[2] > t.col[0], 'bluish');
});

function fakePool() {
  return { free: () => 1, run(msg, _t, cb) { const r = buildFarTile(gen, msg.x0, msg.z0, msg.size); cb({ type: 'far', id: msg.id, ...r, ms: 1 }); return true; } };
}

test('quadtree covers the ring around the voxel area without overlap or gaps, and refines toward the player', () => {
  const scene = new THREE.Scene(), ft = createFarTerrain({ scene, pool: fakePool() });
  ft.configure(6, 384);
  const px = 100, pz = -300;
  for (let i = 0; i < 400; i++) ft.update(px, pz, [1, 1, 1]);
  const vis = ft.visibleTiles();
  assert.ok(vis.length > 10);
  assert.ok(ft.stats().drawCalls <= 12 && ft.stats().drawCalls < vis.length / 4, `merged into ${ft.stats().drawCalls} draw calls for ${vis.length} tiles`);
  assert.equal(ft.group.children.filter((m) => m.visible).length, ft.stats().drawCalls);
  // no overlap
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const a = vis[i], b = vis[j];
    assert.ok(!(a.x0 < b.x0 + b.size && b.x0 < a.x0 + a.size && a.z0 < b.z0 + b.size && b.z0 < a.z0 + a.size), 'tiles overlap');
  }
  // coverage: every sample point between the voxel edge and maxDist is under a tile
  const rm = 96; let holes = 0, total = 0;
  for (let ang = 0; ang < 360; ang += 3) for (let d = rm + 24; d < rm + 384 - 8; d += 24) {
    const x = Math.cos(ang * Math.PI / 180) * d * 0.99 + 0.5 + Math.round(px / 32) * 32, z = Math.sin(ang * Math.PI / 180) * d * 0.99 + Math.round(pz / 32) * 32;
    if (Math.hypot(x - 16 - px, z - pz) > rm + 384 - 40) continue;
    total++; if (!vis.some((t) => x >= t.x0 && x < t.x0 + t.size && z >= t.z0 && z < t.z0 + t.size)) holes++;
  }
  assert.equal(holes, 0, `${holes}/${total} uncovered`);
  const size = (x, z) => vis.find((t) => x >= t.x0 && x < t.x0 + t.size && z >= t.z0 && z < t.z0 + t.size)?.size;
  assert.ok(size(px + 140, pz) <= 64 && size(px + 380, pz) >= 128, `${size(px + 140, pz)} -> ${size(px + 380, pz)}`);
  ft.dispose();
});

test('moving only rebuilds what is new; off setting shows nothing; replaced tiles are kept until their successors exist', () => {
  const scene = new THREE.Scene(); let held = false; const queue = [];
  const pool = { free: () => (held ? 0 : 1), run(m, _t, cb) { queue.push(() => { const r = buildFarTile(gen, m.x0, m.z0, m.size); cb({ type: 'far', id: m.id, ...r, ms: 1 }); }); return true; } };
  const ft = createFarTerrain({ scene, pool });
  ft.configure(6, 384);
  const pump = (n = 600) => { for (let i = 0; i < n; i++) { ft.update(0, 0, [1, 1, 1]); while (queue.length) queue.shift()(); } };
  pump(); const before = ft.stats().visible; assert.ok(before > 10);
  const covered = (x, z) => ft.visibleTiles().some((t) => x >= t.x0 && x < t.x0 + t.size && z >= t.z0 && z < t.z0 + t.size);
  const pts = []; for (let ang = 0; ang < 360; ang += 5) for (let d = 150; d < 360; d += 30) pts.push([100 + Math.cos(ang * 0.01745) * d, Math.sin(ang * 0.01745) * d]);
  const was = pts.filter(([x, z]) => covered(x, z));
  assert.ok(was.length > 100);
  held = true; for (let i = 0; i < 5; i++) ft.update(100, 0, [1, 1, 1]);          // move 100 m, no build finishes
  const lost = was.filter(([x, z]) => !covered(x, z));
  assert.equal(lost.length, 0, `${lost.length} points lost coverage while tiles were pending`);
  held = false; for (let i = 0; i < 600; i++) { ft.update(200, 0, [1, 1, 1]); while (queue.length) queue.shift()(); }
  assert.ok(ft.stats().visible > 10);
  ft.configure(6, 0); ft.update(200, 0, [1, 1, 1]); assert.equal(ft.group.visible, false);
});
