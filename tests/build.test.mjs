import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, wall, floor, box, cylinder, stairs, roofGable, roofHip, line, repeat, grid, MAX_CELLS } from '../src/build/shapes.js';
import { copy, rotateClip, mirrorClip, pasteCells, regionOf, regionSize, clipCount, serializeClip, deserializeClip, exportText, importText, turnId, mirrorId } from '../src/build/clipboard.js';
import { createEditor, itemOfBlock } from '../src/build/edit.js';
import { createInventory } from '../src/survival/inventory.js';
import { ID, FAMILIES } from '../src/blocks/registry.js';
import { ITEM } from '../src/survival/items.js';

const world = (floorY = 10) => { const m = new Map(); const w = { m, sets: 0, get: (x, y, z) => m.get(`${x},${y},${z}`) ?? (y <= floorY ? ID.stone : ID.air), set(x, y, z, v) { w.sets++; m.set(`${x},${y},${z}`, v); return [`${Math.floor(x / 16)},${Math.floor(z / 16)}`]; }, isLoaded: () => true }; return w; };

test('shapes: counts and extents of the mass tools', () => {
  assert.equal(wall([0, 11, 0], 'n', 20, 5).length, 100);                         // the prompt's example: width 20, height 5
  assert.equal(floor([0, 11, 0], 'n', 6, 7).length, 42);
  assert.equal(box([0, 11, 0], 'n', 5, 4, 6).length, 120);
  assert.equal(box([0, 11, 0], 'n', 5, 4, 6, true).length, 120 - 3 * 2 * 4);      // interior 3x2x4 removed
  assert.equal(line([0, 11, 0], [10, 11, 0]).length, 11);
  assert.equal(line([0, 0, 0], [5, 5, 5]).length, 6);
  const cyl = cylinder([0, 11, 0], 'n', 9, 3, false); assert.ok(cyl.length > 150 && cyl.length < 3 * 81);
  assert.ok(cylinder([0, 11, 0], 'n', 9, 3, true).length < cyl.length);
  assert.equal(stairs([0, 11, 0], 'n', 3, 4, false).length, 3 * 4);               // 4 steps, 3 wide
  assert.equal(stairs([0, 11, 0], 'n', 3, 4, true).length, 3 * (1 + 2 + 3 + 4));
  assert.equal(repeat([[0, 0, 0], [0, 1, 0]], 5, [2, 0, 0]).length, 10);
  assert.equal(grid([0, 11, 0], 'n', 3, 3, 1).length, 9);
});
test('facing: wall runs to the right of the look direction, forward goes the way the player looks', () => {
  const n = floor([0, 5, 0], 'n', 1, 3), e = floor([0, 5, 0], 'e', 1, 3);
  assert.deepEqual(n.map((c) => c[2]), [0, -1, -2]); assert.deepEqual(e.map((c) => c[0]), [0, 1, 2]);
  assert.deepEqual(wall([0, 5, 0], 'n', 3, 1).map((c) => c[0]), [0, 1, 2]);     // right of north = +x
  assert.deepEqual(wall([0, 5, 0], 's', 3, 1).map((c) => c[0]), [0, -1, -2]);
});
test('roofs: gable has a ridge, rows rise by one per step inwards, hip closes; footprint stays within bounds', () => {
  const g = roofGable([0, 20, 0], 'n', 7, 6); const maxH = Math.max(...g.map((c) => c[1])) - 20; assert.equal(maxH, 3);
  assert.ok(g.every((c) => c[0] >= 0 && c[0] <= 6 && c[2] <= 0 && c[2] >= -5));
  const ridge = g.filter((c) => c[1] === 23); assert.equal(ridge.length, 6, 'ridge runs the full length (single column x=3)');
  assert.ok(roofGable([0, 20, 0], 'n', 7, 6, 1).some((c) => c[0] === -1), 'overhang');
  const h = roofHip([0, 20, 0], 'n', 6, 6); assert.ok(h.length > 20 && new Set(h.map((c) => c[1])).size === 3);
  // no gaps: every column across the width is covered by at least one roof cell at each l
  for (let l = 0; l > -6; l--) for (let x = 0; x < 7; x++) assert.ok(g.some((c) => c[0] === x && c[2] === l), `column ${x},${l}`);
});
test('safety: dimension clamps and the hard cell cap', () => {
  assert.equal(wall([0, 0, 0], 'n', -5, 0).length, 1);
  assert.ok(box([0, 0, 0], 'n', 1000, 1000, 1000).length <= MAX_CELLS + 1);
  assert.deepEqual(generate('unknown', { anchor: [1, 2, 3] }), [[1, 2, 3]]);
});
test('editor (creative): batch apply, skips solid cells unless replace, undo/redo restore exactly, keys collected once', () => {
  const w = world(); let dirtyCalls = 0, keys = [];
  const ed = createEditor({ voxels: w, markDirty: (k) => { dirtyCalls++; keys = k; } });
  w.set(2, 11, 0, ID.stone); const preset = w.sets;
  const cells = wall([0, 11, 0], 'n', 20, 5).map(([x, y, z]) => [x, y, z, ID.bricks]);
  const r = ed.apply(cells); assert.ok(r.ok); assert.equal(r.placed, 99, 'the solid cell is skipped'); assert.equal(r.skipped.blocked, 1);
  assert.equal(dirtyCalls, 1); assert.ok(keys.length >= 2 && keys.length <= 4, `chunks touched: ${keys.length}`); assert.equal(w.sets - preset, 99);
  assert.equal(w.get(0, 11, 0), ID.bricks); assert.equal(w.get(2, 11, 0), ID.stone);
  assert.ok(ed.undo().ok); assert.equal(w.get(0, 11, 0), ID.air); assert.equal(w.get(2, 11, 0), ID.stone); assert.equal(w.get(19, 15, 0), ID.air);
  assert.ok(ed.redo().ok); assert.equal(w.get(19, 15, 0), ID.bricks); assert.equal(ed.redo().ok, false);
  const rep = ed.apply([[2, 11, 0, ID.glass]], { replace: true }); assert.ok(rep.ok); ed.undo(); assert.equal(w.get(2, 11, 0), ID.stone, 'replace is undone');
  assert.equal(ed.apply([[0, 50, 0, ID.air]]).ok, false, 'air over air: nothing to do');
});
test('editor: delete region, bedrock protected, unloaded chunks skipped, range limit, history is capped', () => {
  const w = world(); w.set(1, 11, 1, ID.stone); const ed = createEditor({ voxels: w });
  assert.ok(ed.apply([[1, 11, 1, ID.air]]).ok); assert.equal(w.get(1, 11, 1), ID.air);
  w.set(3, 11, 3, ID.bedrock); assert.equal(ed.apply([[3, 11, 3, ID.air]], { replace: true }).ok, false);
  const w2 = world(); w2.isLoaded = (x) => x < 5; const e2 = createEditor({ voxels: w2 }); const r = e2.apply([[1, 11, 0, ID.stone], [9, 11, 0, ID.stone]]); assert.equal(r.placed, 1); assert.equal(r.skipped.loaded, 1);
  const e3 = createEditor({ voxels: w, reach: 10 }); const far = e3.plan([[50, 11, 0, ID.stone], [2, 11, 0, ID.stone]], { player: { pos: { x: 0, y: 11, z: 0 } } }); assert.equal(far.blocks, 1); assert.equal(far.skipped.range, 1);
  for (let i = 0; i < 60; i++) ed.apply([[i, 12, 9, ID.stone]]); assert.ok(ed.historySize() <= 40);
});
test('survival: cost is checked first (all or nothing), consumed exactly, refunded on undo, re-consumed on redo; variants cost the base item; door top is free', () => {
  const w = world(), inv = createInventory(); const ed = createEditor({ voxels: w, inv });
  inv.add(ID.cobblestone, 60);
  const cells = wall([0, 11, 0], 'n', 20, 5).map(([x, y, z]) => [x, y, z, ID.cobblestone]);
  const p = ed.plan(cells); assert.equal(p.blocks, 100); assert.equal(p.affordable, false); assert.deepEqual(p.missing, [{ item: ID.cobblestone, need: 100, have: 60 }]);
  const r = ed.apply(cells); assert.equal(r.ok, false); assert.equal(r.reason, 'missing'); assert.equal(inv.count(ID.cobblestone), 60); assert.equal(w.get(0, 11, 0), ID.air, 'nothing placed');
  const ok = ed.apply(cells.slice(0, 50)); assert.ok(ok.ok); assert.equal(inv.count(ID.cobblestone), 10);
  assert.ok(ed.undo().ok); assert.equal(inv.count(ID.cobblestone), 60); assert.ok(ed.redo().ok); assert.equal(inv.count(ID.cobblestone), 10);
  assert.equal(itemOfBlock(121), ITEM.oak_stairs); assert.equal(itemOfBlock(140), null); assert.equal(itemOfBlock(132), ITEM.oak_door);
  inv.add(ITEM.oak_door, 1); assert.ok(ed.apply([[0, 20, 0, 132], [0, 21, 0, 140]]).ok); assert.equal(inv.count(ITEM.oak_door), 0);
  const full = createInventory(); const e2 = createEditor({ voxels: world(), inv: full }); full.add(ID.stone, 1); e2.apply([[0, 11, 0, ID.stone]]);
  for (let i = 0; i < 36; i++) full.add(ID.sand, 64); assert.equal(e2.undo().ok, false, 'undo refused when the refund does not fit');
});
test('clipboard: copy, rotate x4 = identity, mirror twice = identity, stairs keep facing, paste to new place', () => {
  const w = world(); const cells = box([0, 11, 0], 'n', 4, 3, 5, true).map(([x, y, z]) => [x, y, z, ID.bricks]); const ed = createEditor({ voxels: w }); ed.apply(cells);
  w.set(1, 11, -1, 120); w.set(2, 11, -1, 133);                          // stairs facing east, door facing east
  const reg = regionOf([0, 11, -4], [3, 13, 0]); assert.deepEqual(regionSize(reg), [4, 3, 5]);
  const clip = copy(w, reg); assert.ok(clipCount(clip) > 40);
  const r4 = rotateClip(clip, 4); assert.deepEqual([...r4.ids], [...clip.ids]); assert.deepEqual(r4.size, clip.size);
  const r1 = rotateClip(clip, 1); assert.deepEqual(r1.size, [5, 3, 4]); assert.equal(clipCount(r1), clipCount(clip));
  assert.deepEqual([...mirrorClip(mirrorClip(clip, 'x'), 'x').ids], [...clip.ids]); assert.deepEqual([...mirrorClip(mirrorClip(clip, 'z'), 'z').ids], [...clip.ids]);
  assert.equal(turnId(120, 1), 121); assert.equal(turnId(122, 1), 119); assert.equal(turnId(ID.stone, 1), ID.stone); assert.equal(mirrorId(120, 'x'), 122); assert.equal(mirrorId(119, 'z'), 121); assert.equal(mirrorId(120, 'z'), 120);
  assert.equal(FAMILIES[119].ids.includes(turnId(119, 3)), true);
  const rot = rotateClip(clip, 1).ids; assert.ok(rot.includes(121), 'east stairs became south');
  const pc = pasteCells(clip, [10, 11, 10]); const ok = ed.apply(pc); assert.ok(ok.ok); assert.equal(w.get(10, 11, 10), clip.ids[0] === 0 ? ID.air : clip.ids[0]);
  assert.equal(copy(w, regionOf([0, 0, 0], [100, 100, 100])), null, 'too large');
});
test('blueprints: serialize / deserialize / export text round-trip; bad data is rejected without throwing', () => {
  const w = world(); const ed = createEditor({ voxels: w }); ed.apply(box([0, 11, 0], 'n', 6, 5, 6, true).map(([x, y, z]) => [x, y, z, ID.oak_planks])); w.set(1, 11, -1, 133);
  const clip = copy(w, regionOf([0, 11, -5], [5, 15, 0]));
  const bp = serializeClip(clip, 'House'); assert.equal(bp.v, 1); assert.ok(bp.runs.length < clip.ids.length, 'RLE shrinks it');
  const back = deserializeClip(JSON.parse(JSON.stringify(bp))); assert.deepEqual([...back.ids], [...clip.ids]);
  const t = exportText(clip, 'House'); assert.ok(typeof t === 'string' && t.length > 10); assert.deepEqual([...importText(t).ids], [...clip.ids]);
  for (const bad of [null, {}, { v: 2 }, { v: 1, size: [1, 1, 1], palette: ['nope'], runs: [0, 1] }, { v: 1, size: [2, 1, 1], palette: ['stone'], runs: [0, 5] }, { v: 1, size: [999, 1, 1], palette: [], runs: [] }, { v: 1, size: [1, 1, 1], palette: ['stone'], runs: [0] }]) assert.equal(deserializeClip(bad), null);
  assert.equal(importText('%%%not base64'), null); assert.equal(importText(''), null);
});
test('performance: a 40x40x6 box applies to a fake world in well under a second', () => {
  const w = world(); const ed = createEditor({ voxels: w }); const cells = box([0, 11, 0], 'n', 40, 6, 40, false).map(([x, y, z]) => [x, y, z, ID.stone]).slice(0, 9000);
  const t = performance.now(); const r = ed.apply(cells); assert.ok(r.ok); assert.ok(performance.now() - t < 1000);
});
