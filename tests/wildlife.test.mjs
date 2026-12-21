import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECIES, BY_ID, speciesFor } from '../src/wildlife/species.js';
import { createAnimal, stepAnimal, STATES, LEASH } from '../src/wildlife/sim.js';
import { planCell, CELL, mulberry, hash3 } from '../src/wildlife/spawner.js';
import { buildAnimal } from '../src/wildlife/model.js';
import { BIOMES } from '../src/world/biomes/registry.js';
import { TREE_KINDS, buildTree, TREE_REACH } from '../src/world/biomes/trees.js';

const flatWorld = (o = {}) => ({
  loaded: () => true,
  col: (x) => (o.waterX && x > o.waterX ? { top: 20, water: 33 } : { top: 40, water: 0 }),
  findWater: o.findWater, habitat: o.habitat, biomeAt: () => o.biome ?? 'meadow',
});
const ctxOf = (world, player = { x: 500, y: 40, z: 500 }, extra = {}) => ({ world, rng: mulberry(7), player, night: 0, ...extra });
const run = (a, secs, ctx, dt = 0.05) => { for (let t = 0; t < secs; t += dt) stepAnimal(a, dt, ctx); };

test('every biome has land animals, and every species has a valid body plan', () => {
  for (const b of BIOMES) assert.ok(speciesFor(b.id, 'land').length >= 1, `no animals for ${b.id}`);
  assert.ok(speciesFor('ocean', 'sea').length >= 4);
  assert.ok(SPECIES.length >= 50);
  for (const s of SPECIES) { assert.ok(['quad', 'bird', 'fish', 'insect', 'crawler', 'serpent', 'jelly'].includes(s.arch), s.id); assert.ok(s.colors?.body, s.id); }
  for (const s of SPECIES) for (const id of s.prey) assert.ok(BY_ID[id], `${s.id} prey ${id}`);
});

test('every species model builds, poses and stays cheap (<= 14 meshes)', () => {
  for (const sp of SPECIES) {
    const a = createAnimal(sp, 0, 40, 0, mulberry(1)); a.anim.amp = 1; a.anim.walk = 3; a.anim.flapAmp = 1;
    const m = buildAnimal(sp); let n = 0; m.body.traverse((o) => { if (o.isMesh) n++; });
    assert.ok(n <= 14, `${sp.id} ${n} meshes`);
    m.pose(a); m.setLite(true); m.pose(a);
    assert.ok(Number.isFinite(m.group.position.y) && m.radius > 0.05, sp.id);
  }
});

test('spawn plan is deterministic and respects biome and water kind', () => {
  const w = flatWorld({ biome: 'savanna' });
  const a = planCell(123, 4, 9, w), b = planCell(123, 4, 9, w);
  assert.deepEqual(a.map((s) => [s.sp.id, s.x, s.z]), b.map((s) => [s.sp.id, s.x, s.z]));
  const seen = new Set();
  for (let cx = 0; cx < 60; cx++) for (const s of planCell(5, cx, 3, w) ?? []) seen.add(s.sp.id);
  assert.ok(seen.size >= 4);
  for (const id of seen) assert.ok(BY_ID[id].biomes.includes('savanna'), `${id} outside savanna`);
  const sea = { ...flatWorld({ biome: 'ocean' }), col: () => ({ top: 10, water: 32 }) };
  const sp = new Set(); for (let cx = 0; cx < 80; cx++) for (const s of planCell(5, cx, 3, sea) ?? []) { sp.add(s.sp.id); assert.ok(s.sp.water === 'sea'); assert.ok(s.y > 10 && s.y < 32); }
  assert.ok(sp.size >= 3);
  assert.equal(planCell(1, 0, 0, { ...w, loaded: () => false }), null);
});

test('rare species are rarer than common ones', () => {
  const w = flatWorld({ biome: 'savanna' }); const n = {};
  for (let cx = 0; cx < 400; cx++) for (const s of planCell(9, cx, 1, w) ?? []) if (s.leader) n[s.sp.id] = (n[s.sp.id] ?? 0) + 1;
  assert.ok((n.zebra ?? 0) > (n.lion ?? 0) && (n.lion ?? 0) > 0, JSON.stringify(n));
});

test('prey flees from the player; flight is directly away', () => {
  const sp = BY_ID.deer, a = createAnimal(sp, 500, 40, 500, mulberry(2)), pl = { x: 506, y: 40, z: 500 };
  const c = ctxOf(flatWorld(), pl); run(a, 0.2, c);
  assert.equal(a.state, 'flee');
  const d0 = Math.hypot(a.x - pl.x, a.z - pl.z); run(a, 2, c);
  assert.ok(Math.hypot(a.x - pl.x, a.z - pl.z) > d0 + 3 && a.x < 500, 'moved away (to -x)');
});

test('calm animals wander, stay near home, and never leave their habitat', () => {
  const sp = BY_ID.sheep, a = createAnimal(sp, 500, 40, 500, mulberry(3));
  const habitat = (s, x) => x > 480;                        // a wall of foreign biome at x=480
  const c = ctxOf(flatWorld({ habitat }), { x: 5000, y: 40, z: 5000 });
  let moved = 0, minX = 1e9, maxD = 0; const seen = new Set();
  for (let t = 0; t < 600; t += 0.1) { const x0 = a.x; stepAnimal(a, 0.1, c); moved += Math.abs(a.x - x0); minX = Math.min(minX, a.x); maxD = Math.max(maxD, Math.hypot(a.x - 500, a.z - 500)); seen.add(a.state); }
  assert.ok(moved > 20, 'it moves');
  assert.ok(minX > 478, `left habitat ${minX}`);
  assert.ok(maxD < LEASH + 10, `strayed ${maxD}`);
  for (const s of seen) assert.ok(STATES.includes(s));
  assert.ok(seen.has('wander') && seen.has('idle'));
});

test('animals sleep at their inactive time and wake near the player', () => {
  const a = createAnimal(BY_ID.deer, 500, 40, 500, mulberry(4)); const far = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 }); far.night = 1;
  run(a, 20, far); assert.equal(a.state, 'sleep');
  stepAnimal(a, 0.1, { ...far, player: { x: 503, y: 40, z: 500 } }); assert.notEqual(a.state, 'sleep');
  const owl = createAnimal(BY_ID.owl, 500, 40, 500, mulberry(4)); const day = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 });
  run(owl, 20, day); assert.equal(owl.state, 'sleep', 'night animal sleeps by day');
});

test('thirsty animals walk to water and drink', () => {
  const a = createAnimal(BY_ID.deer, 500, 40, 500, mulberry(5)); a.thirst = 1.5; a.timer = 0;
  const c = ctxOf(flatWorld({ findWater: () => ({ x: 510, z: 500 }) }), { x: 3000, y: 40, z: 3000 });
  const seen = new Set(); for (let t = 0; t < 30; t += 0.05) { stepAnimal(a, 0.05, c); seen.add(a.state); if (a.drinking) seen.add('drinking'); }
  assert.ok(seen.has('drink') && seen.has('drinking'));
  assert.ok(a.thirst < 0.5, 'thirst reset');
});

test('hungry herbivores graze; predators investigate and attack a prey animal', () => {
  const g = createAnimal(BY_ID.sheep, 500, 40, 500, mulberry(6)); g.hunger = 1.5; g.timer = 0;
  const c = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 }); const seen = new Set();
  for (let t = 0; t < 20; t += 0.05) { stepAnimal(g, 0.05, c); seen.add(g.state); } assert.ok(seen.has('eat'));
  const lion = createAnimal(BY_ID.lion, 500, 40, 500, mulberry(7)), zebra = createAnimal(BY_ID.zebra, 512, 40, 500, mulberry(8)); zebra.id = 99;
  lion.stance = 'stand'; lion.cool = 25; lion.target = zebra; lion.state = 'investigate'; lion.timer = 9;
  let caught = null; const cc = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 }, { onCatch: (h, p) => { caught = p; }, predatorNear: (a) => (a === zebra ? lion : null) });
  const st = new Set(); for (let t = 0; t < 8 && !caught; t += 0.05) { stepAnimal(lion, 0.05, cc); stepAnimal(zebra, 0.05, cc); st.add(lion.state); st.add(zebra.state); }
  assert.ok(st.has('investigate') || st.has('attack')); assert.ok(st.has('flee'), 'prey runs from the hunter'); assert.ok(caught === zebra || lion.state === 'attack' || st.has('attack'));
});

test('big animals can stand their ground (defend / attack states exist and end)', () => {
  let any = false;
  for (let s = 0; s < 20 && !any; s++) {
    const a = createAnimal(BY_ID.boar, 500, 40, 500, mulberry(s)); const pl = { x: 506, y: 40, z: 500 }; const c = ctxOf(flatWorld(), pl); c.rng = mulberry(s * 3 + 1);
    const st = new Set(); for (let t = 0; t < 12; t += 0.05) { stepAnimal(a, 0.05, c); st.add(a.state); }
    if (st.has('defend')) any = true;
  }
  assert.ok(any, 'some boars defend');
});

test('swimmers stay inside deep water; land animals refuse water; steep cliffs block', () => {
  const w = { ...flatWorld(), col: (x) => (x > 520 ? { top: 40, water: 0 } : { top: 20, water: 33 }), loaded: () => true };
  const f = createAnimal(BY_ID.fish, 500, 25, 500, mulberry(9)), c = ctxOf(w, { x: 3000, y: 40, z: 3000 });
  for (let t = 0; t < 120; t += 0.1) { stepAnimal(f, 0.1, c); assert.ok(f.x < 521 && f.y > 20 && f.y < 33.4, `fish at ${f.x.toFixed(1)},${f.y.toFixed(1)}`); }
  const wall = { ...flatWorld(), col: (x) => (x < 495 ? { top: 44, water: 0 } : { top: 40, water: 0 }) };
  const d = createAnimal(BY_ID.deer, 500, 40, 500, mulberry(10)); const c2 = ctxOf(wall, { x: 3000, y: 40, z: 3000 });
  for (let t = 0; t < 120; t += 0.1) { stepAnimal(d, 0.1, c2); assert.ok(d.x >= 494.5, `deer climbed a wall ${d.x}`); }
});

test('soaring birds circle above the ground and never land', () => {
  const e = createAnimal(BY_ID.eagle, 500, 60, 500, mulberry(11)), c = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 });
  let minY = 1e9, maxD = 0; run(e, 5, c); for (let t = 0; t < 60; t += 0.1) { stepAnimal(e, 0.1, c); minY = Math.min(minY, e.y); maxD = Math.max(maxD, Math.hypot(e.x - 500, e.z - 500)); }
  assert.ok(minY > 50, `eagle dipped to ${minY}`); assert.ok(maxD < 60);
});

test('bank follows turn direction (left turn banks left, like the dragons)', () => {
  const e = createAnimal(BY_ID.eagle, 500, 60, 500, mulberry(12)); e.dir = 1;
  const c = ctxOf(flatWorld(), { x: 3000, y: 40, z: 3000 }); let ok = 0, n = 0, prev = e.yaw;
  for (let t = 0; t < 30; t += 0.05) { stepAnimal(e, 0.05, c); let dy = e.yaw - prev; prev = e.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; if (Math.abs(dy) > 0.01 && Math.abs(e.bank) > 0.05) { n++; if (Math.sign(dy) === Math.sign(e.bank)) ok++; } }
  assert.ok(n > 20 && ok / n > 0.85, `${ok}/${n}`);
});

test('dolphins leap and land back in the water', () => {
  const w = { ...flatWorld(), col: () => ({ top: 10, water: 33 }) }, d = createAnimal(BY_ID.dolphin, 500, 28, 500, mulberry(13)); d.leap = 0.1;
  const c = ctxOf(w, { x: 3000, y: 40, z: 3000 }); let max = 0; for (let t = 0; t < 12; t += 0.05) { stepAnimal(d, 0.05, c); max = Math.max(max, d.y); }
  assert.ok(max > 33.2, `peak ${max}`); assert.ok(d.y < 33.5);
});

test('tree height classes: tall/giant/legendary exist, stay inside TREE_REACH', () => {
  const heights = {};
  for (const k of TREE_KINDS) {
    let top = 0, reach = 0;
    for (let i = 0; i < 40; i++) { const r = mulberry(hash3(3, i, k.length)); buildTree(k, 0, 0, 0, r, (x, y, z) => { top = Math.max(top, y); reach = Math.max(reach, Math.abs(x), Math.abs(z)); }); }
    heights[k] = top; assert.ok(reach <= TREE_REACH, `${k} reach ${reach}`);
  }
  assert.ok(heights.oak_tall >= 15 && heights.oak_giant >= 25 && heights.oak_legend >= 40, JSON.stringify(heights));
});
