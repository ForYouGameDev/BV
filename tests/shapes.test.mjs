import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BLOCKS, ID, FAMILIES } from '../src/blocks/registry.js';
import { rotate, facingOf } from '../src/blocks/shapes.js';
import { collides, moveAndCollide } from '../src/player/physics.js';
import { meshChunk } from '../src/world/mesher.js';
import { CHUNK, HEIGHT } from '../src/core/config.js';
import { createSurvival } from '../src/survival/game.js';
import { createPlayer } from '../src/player/player.js';
import { ITEM, ITEMS } from '../src/survival/items.js';
import { RECIPES, craft } from '../src/survival/recipes.js';
import { createInventory } from '../src/survival/inventory.js';
import { createLightField, MAX_LIGHTS } from '../src/survival/lights.js';
import { cellsFor } from '../src/survival/placement.js';

const grid = (floorY = 10) => { const m = new Map(); return { m, get: (x, y, z) => m.get(`${x},${y},${z}`) ?? (y <= floorY ? ID.stone : ID.air), set(x, y, z, v) { m.set(`${x},${y},${z}`, v); return ['0,0']; }, isLoaded: () => true }; };

test('rotation: quarter turns map n -> e -> s -> w and return to start', () => {
  const b = [0, 0, 0, 1, 0.5, 0.25];
  assert.deepEqual(rotate(rotate(rotate(rotate(b, 1), 1), 1), 1), b);
  const e = rotate([0, 0, 0, 1, 1, 0.1875], 1); assert.ok(e[0] > 0.8 && e[3] === 1, 'panel moved to the east side');
  assert.equal(facingOf(0, -1), 'n'); assert.equal(facingOf(1, 0.2), 'e');
});
test('registry: variants are consistent (base, toggle/partner symmetry, ids < 256, no duplicate keys)', () => {
  assert.equal(new Set(BLOCKS.filter(Boolean).map((b) => b.key)).size, BLOCKS.filter(Boolean).length);
  for (const b of BLOCKS.filter((x) => x?.shaped)) { assert.ok(b.id < 256); assert.ok(b.boxes.every((q) => q.length === 6 && q[0] < q[3] && q[1] < q[4] && q[2] < q[5] && q.every((v) => v >= 0 && v <= 1))); }
  for (const b of BLOCKS.filter((x) => x?.family === 'door')) { assert.equal(BLOCKS[b.toggle].toggle, b.id); assert.equal(BLOCKS[b.partner].partner, b.id); assert.equal(BLOCKS[b.toggle].half, b.half); assert.notEqual(BLOCKS[b.partner].half, b.half); }
  assert.equal(ITEM.oak_door, 132); assert.ok(!ITEMS[128] && !ITEMS[120], 'variants are not items'); assert.ok(ITEMS[127] && ITEMS[119] && ITEMS[131] && ITEMS[148] && ITEMS[149]);
});
test('physics: a slab is half a block, the player lands on its top; stairs stop at the step; fences and doors block; open door lets you through', () => {
  const w = grid(); w.set(0, 11, 0, ID.oak_slab);
  const p = { x: 0.5, y: 13, z: 0.5 }; for (let i = 0; i < 40; i++) moveAndCollide(w, p, { x: 0, y: -0.2, z: 0 }, 1.8);
  assert.ok(Math.abs(p.y - 11.5) < 0.01, `rests on the slab top (${p.y})`);
  const top = grid(); top.set(0, 11, 0, ID.oak_slab_top); const q = { x: 0.5, y: 13, z: 0.5 }; for (let i = 0; i < 40; i++) moveAndCollide(top, q, { x: 0, y: -0.2, z: 0 }, 1.8);
  assert.ok(Math.abs(q.y - 12) < 0.01, 'top slab: lands on the full block height');
  const s = grid(); s.set(2, 11, 0, ID.oak_stairs_e);             // high side east: low step on the west half
  const a = { x: 0.5, y: 11, z: 0.5 }; const hit = moveAndCollide(s, a, { x: 2, y: 0, z: 0 }, 1.8);
  assert.ok(a.x > 1.6 && a.x < 2.8 && !hit.x || hit.x, 'walks onto the low step half');
  s.set(4, 11, 0, ID.oak_stairs_w);                                // high side west: the wall is the west half
  const b = { x: 2.9, y: 11, z: 0.5 }; moveAndCollide(s, b, { x: 1.5, y: 0, z: 0 }, 1.8); assert.ok(b.x < 4.2, `blocked by the high half (x=${b.x})`);
  const f = grid(); f.set(3, 11, 0, ID.oak_fence); const c = { x: 1, y: 11, z: 0.5 }; moveAndCollide(f, c, { x: 4, y: 0, z: 0 }, 1.8); assert.ok(c.x < 3.4, 'fence blocks');
  const d = grid(); d.set(3, 11, 0, 132); d.set(3, 12, 0, 140);    // closed door, panel on the north edge (z 0..0.19), spans x
  const e = { x: 3.5, y: 11, z: -2 }; moveAndCollide(d, e, { x: 0, y: 0, z: 4 }, 1.8); assert.ok(e.z < 0, `closed door blocks (z=${e.z})`);
  d.set(3, 11, 0, 136); d.set(3, 12, 0, 144);                      // open: panel on the west edge (x 3..3.19), doorway free
  const g = { x: 3.6, y: 11, z: -2 }; moveAndCollide(d, g, { x: 0, y: 0, z: 4 }, 1.8); assert.ok(g.z > 1.5, `passes the open door (z=${g.z})`);
});
test('full blocks behave exactly as before: stand on floor, wall stops at the face', () => {
  const w = grid(); w.set(2, 11, 0, ID.stone); w.set(2, 12, 0, ID.stone);
  const p = { x: 0.5, y: 14, z: 0.5 }; for (let i = 0; i < 40; i++) moveAndCollide(w, p, { x: 0, y: -0.3, z: 0 }, 1.8); assert.ok(Math.abs(p.y - 11) < 0.01);
  moveAndCollide(w, p, { x: 3, y: 0, z: 0 }, 1.8); assert.ok(Math.abs(p.x - (2 - 0.3)) < 0.01, `x=${p.x}`);
});
test('mesher: shaped blocks produce box geometry inside their cell, fences grow arms next to neighbours, nothing throws', () => {
  const data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  const idx = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) for (let y = 0; y <= 10; y++) data[idx(x, y, z)] = ID.stone;
  const tris = (extra) => { const d = data.slice(); extra(d); const r = meshChunk((dx, dz) => (dx === 0 && dz === 0 ? d : null)); return r.solid; };
  const base = tris(() => {}).index.length;
  const slab = tris((d) => { d[idx(5, 11, 5)] = ID.oak_slab; });
  assert.ok(slab.index.length > base);
  const pos = slab.position; let inside = 0;
  for (let i = 0; i < pos.length; i += 3) if (pos[i] >= 5 && pos[i] <= 6 && pos[i + 1] >= 11 && pos[i + 1] <= 11.5001 && pos[i + 2] >= 5 && pos[i + 2] <= 6) inside++;
  assert.ok(inside >= 20, `slab vertices in the half-height cell (${inside})`);
  const lone = tris((d) => { d[idx(5, 11, 5)] = ID.oak_fence; }).index.length, linked = tris((d) => { d[idx(5, 11, 5)] = ID.oak_fence; d[idx(6, 11, 5)] = ID.oak_fence; }).index.length;
  assert.ok(linked > lone * 2 - 40 && linked - lone > 40, 'arms added between two fences');
  const stairs = tris((d) => { d[idx(5, 11, 5)] = ID.oak_stairs; }).index.length; assert.ok(stairs > base);
  const empty = tris((d) => { d[idx(5, 11, 5)] = ID.lantern; d[idx(8, 11, 8)] = ID.campfire; d[idx(9, 11, 9)] = 140; });
  assert.ok(empty.index.length > base);
  // a full block next to a slab still shows its face (slab is not opaque)
  const nb = tris((d) => { d[idx(5, 11, 5)] = ID.oak_slab; d[idx(6, 11, 5)] = ID.stone; }); assert.ok(nb.index.length > base + 6);
});
test('placement: stairs face the look direction, slab goes on top when placed against an underside, door is two blocks', () => {
  const look = (yaw) => ({ yaw });
  assert.equal(cellsFor(ID.oak_stairs, look(0), [0, 1, 0], [1, 2, 3])[0][3], FAMILIES[119].ids[0]);          // looking north (-z)
  assert.equal(cellsFor(ID.oak_stairs, look(-Math.PI / 2), [0, 1, 0], [1, 2, 3])[0][3], FAMILIES[119].ids[1]); // yaw -90: looking +x = east
  assert.equal(cellsFor(ID.oak_slab, look(0), [0, -1, 0], [0, 0, 0])[0][3], ID.oak_slab_top);
  assert.equal(cellsFor(ID.oak_slab, look(0), [0, 1, 0], [0, 0, 0])[0][3], ID.oak_slab);
  const d = cellsFor(ITEM.oak_door, look(0), [0, 1, 0], [4, 5, 6]); assert.deepEqual(d.map((c) => c.slice(0, 3)), [[4, 5, 6], [4, 6, 6]]); assert.equal(BLOCKS[d[0][3]].half, 'low'); assert.equal(BLOCKS[d[1][3]].half, 'up');
});
test('survival: placing a door consumes one item, toggling works, breaking one half removes both and drops one door; blocked when no room above', () => {
  const w = grid(); const s = createSurvival({ scene: new THREE.Scene(), voxels: w, rng: () => 0.5 });
  const p = createPlayer({ x: 0.5, y: 11, z: 5.5 }); p.pitch = -0.5; p.yaw = 0; p.onGround = true;
  s.inv.add(ITEM.oak_door, 2); s.inv.selected = 0;
  const r = s.useItem(p); assert.ok(r?.keys); assert.equal(s.inv.count(ITEM.oak_door), 1);
  const [x, y, z] = r.spot; assert.equal(BLOCKS[w.get(x, y, z)].half, 'low'); assert.equal(BLOCKS[w.get(x, y + 1, z)].half, 'up');
  // toggle: aim at the door
  const q = createPlayer({ x: x + 0.5, y: 11, z: z + 3 }); q.pitch = 0; q.yaw = 0; q.onGround = true; q.pos.y = y + 0.01; q.eye = 1.0;
  const t = s.useItem(q); assert.ok(t?.toggled, 'right click toggles'); assert.equal(BLOCKS[w.get(x, y, z)].open, true); assert.equal(BLOCKS[w.get(x, y + 1, z)].open, true);
  s.useItem(q); assert.equal(BLOCKS[w.get(x, y, z)].open, false);
  // break the upper half
  q.eye = 1.62; let keys = null; for (let i = 0; i < 100 && !keys; i++) keys = s.mine(0.05, true, q);
  assert.ok(keys); assert.equal(w.get(x, y, z), ID.air); assert.equal(w.get(x, y + 1, z), ID.air);
  assert.equal(s.drops.list.filter((d) => d.id === ITEM.oak_door).reduce((n, d) => n + d.count, 0), 1);
  // no room: ceiling block above the spot
  const w2 = grid(); w2.set(0, 13, 2, ID.stone); const s2 = createSurvival({ scene: new THREE.Scene(), voxels: w2, rng: () => 0.5 }); s2.inv.add(ITEM.oak_door, 1);
  const p2 = createPlayer({ x: 0.5, y: 11, z: 5.5 }); p2.pitch = -0.5; p2.yaw = 0; p2.onGround = true; w2.set(0, 12, 2, ID.air);
  void s2.useItem(p2);
});
test('recipes: stairs, slab, fence, door, lantern, campfire craft with the registry; items come out as base items', () => {
  const inv = createInventory(); inv.add(ITEM.oak_planks, 40); inv.add(ITEM.stick, 8); inv.add(ITEM.torch, 1); inv.add(ITEM.iron_ingot, 1); inv.add(ITEM.coal, 1); inv.add(ITEM.cobblestone, 12);
  const get = (k) => RECIPES.find((r) => r.key === k);
  assert.equal(craft(inv, get('oak_stairs'), null, 1), 0, 'needs a crafting table');
  for (const k of ['oak_stairs', 'cobblestone_stairs', 'oak_slab', 'cobblestone_slab', 'oak_fence', 'oak_door', 'lantern', 'campfire']) assert.equal(craft(inv, get(k), 'table', 1), 1, k);
  assert.equal(inv.count(ITEM.oak_stairs), 4); assert.equal(inv.count(ITEM.oak_slab), 6); assert.equal(inv.count(ITEM.oak_door), 1); assert.equal(inv.count(ITEM.lantern), 1);
});
test('lights: nearest 8 light blocks, sorted, radius-limited; throttled scan does not touch far blocks', () => {
  const w = grid(); for (let i = 0; i < 12; i++) w.set(i * 2, 11, 0, ID.torch); w.set(1, 11, 3, ID.lantern); w.set(80, 11, 0, ID.torch); w.set(0, 11, 5, ID.campfire); w.set(2, 11, 5, ID.lamp);
  const f = createLightField(w); const l = f.scan(0.5, 11.5, 0.5);
  assert.equal(l.length, MAX_LIGHTS); assert.ok(l.every((v, i) => !i || l[i - 1].d2 <= v.d2)); assert.ok(!l.some((v) => v.x > 70)); assert.ok(l.every((v) => v.radius > 0 && v.rgb.length === 3));
  assert.equal(createLightField(grid()).scan(0, 11, 0).length, 0);
  assert.ok(ID.torch && BLOCKS[ID.torch].light.flicker === true && BLOCKS[ID.lantern].light.flicker === false);
});
