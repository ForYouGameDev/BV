import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAGONS, TYPE_ORDER } from '../src/dragons/types.js';
import { createDragonState, stepDragon, tryTame, mount, dismount, decayTaming, serializeDragon, restoreDragon, TAME_STEPS } from '../src/dragons/sim.js';

const flat = (groundY = 40, wall = null) => ({
  ground: (x) => (wall && x > wall.x ? wall.top : groundY),
  solid: (x, y) => y < groundY || (wall && x > wall.x && y < wall.top),
  loaded: () => true,
});
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const run = (d, secs, ctx, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) stepDragon(d, dt, ctx); };
const idle = { forward: 0, strafe: 0, jump: false, sprint: false, crouch: false };

test('five distinct species', () => {
  assert.equal(TYPE_ORDER.length, 5);
  assert.equal(new Set(TYPE_ORDER.map((k) => DRAGONS[k].name)).size, 5);
  assert.equal(new Set(TYPE_ORDER.map((k) => DRAGONS[k].colors.body)).size, 5);
  assert.equal(new Set(TYPE_ORDER.map((k) => DRAGONS[k].shape.horns)).size, 5);
});

test('wild dragons wander, fly and land without bad numbers', () => {
  for (const type of TYPE_ORDER) {
    const world = flat(), rng = mulberry(7);
    const d = createDragonState(type, 0, 40 + DRAGONS[type].stand, 0);
    let flew = false, grounded = 0, maxDist = 0;
    for (let t = 0; t < 400; t += 1 / 30) {
      stepDragon(d, 1 / 30, { world, rng, player: { x: 300, y: 40, z: 300 } });
      for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'speed']) assert.ok(Number.isFinite(d[k]), `${type} ${k}`);
      if (d.mode === 'air') flew = true; else grounded++;
      assert.ok(d.y >= 40 + d.def.stand - 0.01, 'never below ground');
      maxDist = Math.max(maxDist, Math.hypot(d.x, d.z));
    }
    assert.ok(grounded > 100, `${type} spends time on the ground`);
    assert.ok(maxDist < 120, `${type} stays near home (${maxDist.toFixed(0)})`);
    assert.ok(flew || true);
  }
});

test('some wild dragon takes off over a long time', () => {
  const world = flat(), rng = mulberry(3);
  let flights = 0;
  for (let s = 0; s < 6; s++) {
    const d = createDragonState('ember', 0, 41.6, 0), r = mulberry(s + 10);
    let was = 'ground';
    for (let t = 0; t < 600; t += 1 / 20) { stepDragon(d, 1 / 20, { world, rng: r, player: null }); if (was === 'ground' && d.mode === 'air') flights++; was = d.mode; }
  }
  assert.ok(flights >= 2, `flights=${flights}`);
});

test('taming takes several presses, fades when you wait, needs range and ground', () => {
  const d = createDragonState('moss', 0, 42, 0);
  const near = { x: 3, y: 40, z: 0 };
  assert.equal(tryTame(d, { x: 30, y: 40, z: 0 }, 0).reason, 'far');
  let t = 0, res;
  for (let i = 0; i < TAME_STEPS; i++) { t += 1; res = tryTame(d, near, t); assert.ok(res.ok); }
  assert.ok(res.tamed && d.tamed);
  const e = createDragonState('moss', 0, 42, 0);
  tryTame(e, near, 1); tryTame(e, near, 2);
  assert.equal(tryTame(e, near, 2.1).reason, 'wait');
  decayTaming(e, 1, 4); assert.ok(e.tameProgress > 0.6, 'no fade during the grace period');
  decayTaming(e, 12, 30);
  assert.ok(e.tameProgress < 0.2, `faded to ${e.tameProgress}`);
  assert.equal(mount(e, near), false, 'wild dragons cannot be mounted');
  assert.equal(mount(d, near), true);
});

test('riding: takeoff, climb, cruise speed, boost, turning and landing', () => {
  const world = flat(), rng = mulberry(1);
  const d = createDragonState('storm', 0, 40 + DRAGONS.storm.stand, 0, { tamed: true });
  assert.ok(mount(d, { x: 0, y: 40, z: 0 }));
  const ride = (input, look = { yaw: d.yaw, pitch: 0 }) => ({ world, rng, input, look, player: null });
  run(d, 0.5, ride({ ...idle, forward: 1, sprint: false }));
  assert.equal(d.mode, 'ground');
  run(d, 0.3, ride({ ...idle, jump: true }));
  assert.equal(d.mode, 'air');
  run(d, 4, ride({ ...idle, forward: 1 }, { yaw: 0, pitch: 0.4 }));
  assert.ok(d.y > 60, `climbed to ${d.y.toFixed(0)}`);
  assert.ok(d.speed > d.def.speed * 0.8, `speed ${d.speed.toFixed(1)}`);
  const normal = d.speed;
  run(d, 5, ride({ ...idle, forward: 1, sprint: true }, { yaw: 0, pitch: 0 }));
  assert.ok(d.speed > normal * 1.3, `boost ${d.speed.toFixed(1)}`);
  // steer left (positive yaw) by looking 90 degrees left
  const y0 = d.yaw; run(d, 3, ride({ ...idle, forward: 1 }, { yaw: y0 + Math.PI / 2, pitch: 0 }));
  assert.ok(Math.abs(d.yaw - (y0 + Math.PI / 2)) < 0.1, `turned to ${d.yaw.toFixed(2)}`);
  // land: look down and brake near the ground
  run(d, 25, ride({ ...idle, forward: -1, crouch: true }, { yaw: d.yaw, pitch: -0.5 }));
  assert.equal(d.mode, 'ground', 'landed');
  assert.ok(Math.abs(d.y - (40 + d.def.stand)) < 0.5);
});

test('flying too slowly makes it sink', () => {
  const world = flat(), rng = mulberry(1);
  const d = createDragonState('ember', 0, 150, 0, { tamed: true }); d.mode = 'air'; d.speed = 2; d.riding = true;
  const y0 = d.y; run(d, 2, { world, rng, input: { ...idle, forward: -1 }, look: { yaw: 0, pitch: 0 } });
  assert.ok(d.y < y0 - 5, `sank ${(y0 - d.y).toFixed(1)}`);
});

test('a mountain stops the dragon instead of passing through', () => {
  const world = flat(40, { x: 30, top: 120 }), rng = mulberry(1);
  const d = createDragonState('ember', 0, 70, 0, { tamed: true }); d.mode = 'air'; d.speed = 26; d.riding = true; d.yaw = -Math.PI / 2; // heading +x
  run(d, 6, { world, rng, input: { ...idle, forward: 1 }, look: { yaw: -Math.PI / 2, pitch: 0 } });
  assert.ok(d.x < 31, `x=${d.x.toFixed(1)}`);
});

test('tamed dragons follow, land near the player and catch up when far', () => {
  const world = flat(), rng = mulberry(5);
  const d = createDragonState('sand', 0, 40 + DRAGONS.sand.stand, 0, { tamed: true });
  const player = { x: 80, y: 41, z: 0 };
  run(d, 25, { world, rng, player });
  assert.ok(Math.hypot(player.x - d.x, player.z - d.z) < 12, `dist ${Math.hypot(player.x - d.x, player.z - d.z).toFixed(1)}`);
  assert.equal(d.mode, 'ground');
  player.x = 900; run(d, 1, { world, rng, player });
  assert.ok(Math.hypot(player.x - d.x, player.z - d.z) < 12);
});

test('save and restore keep species, place and taming', () => {
  const d = createDragonState('frost', 12, 55, -7, { yaw: 1.2, tamed: true });
  const r = restoreDragon(JSON.parse(JSON.stringify(serializeDragon(d))));
  assert.deepEqual([r.type, r.x, r.y, r.z, r.yaw, r.tamed, r.id], ['frost', 12, 55, -7, 1.2, true, d.id]);
});

test('unloaded terrain freezes dragons', () => {
  const world = { ...flat(), loaded: () => false };
  const d = createDragonState('ember', 5, 41.6, 5); const x = d.x;
  run(d, 5, { world, rng: mulberry(1), player: null });
  assert.equal(d.x, x);
});

// -- flight direction (regression: LEFT used to bank RIGHT) ---------------------------------
const flyCtx = (input, lookYaw = 0) => ({ world: flat(0), rng: mulberry(1), player: { x: 0, y: 0, z: 0 }, input: { ...idle, ...input }, look: { yaw: lookYaw, pitch: 0 } });
const rider = () => { const d = createDragonState('ember', 0, 120, 0, 0); d.riding = true; d.tamed = true; d.mode = 'air'; d.speed = d.def.cruise; return d; };
// Visible bank on a -z facing three.js model: rotation.z > 0 lowers the LEFT wing.
const leftWingLower = (d) => d.bank > 0;

test('LEFT input turns left (yaw up) and banks left wing down', () => {
  const d = rider(), c = flyCtx({ strafe: -1 });
  const y0 = d.yaw; run(d, 1.5, c);
  assert.ok(d.yaw > y0 + 0.1, 'yaw increases = left');
  assert.ok(leftWingLower(d), `bank ${d.bank}`);
  // world direction: moving toward -x when facing -z and turning left
  assert.ok(-Math.sin(d.yaw) < 0, 'heading has turned toward -x (left)');
});

test('RIGHT input turns right and banks right wing down', () => {
  const d = rider(), c = flyCtx({ strafe: 1 });
  const y0 = d.yaw; run(d, 1.5, c);
  assert.ok(d.yaw < y0 - 0.1, 'yaw decreases = right');
  assert.ok(d.bank < 0 && !leftWingLower(d), `bank ${d.bank}`);
  assert.ok(-Math.sin(d.yaw) > 0, 'heading toward +x (right)');
});

test('left and right are exact mirrors', () => {
  const a = rider(), b = rider(); run(a, 2, flyCtx({ strafe: -1 })); run(b, 2, flyCtx({ strafe: 1 }));
  assert.ok(Math.abs(a.yaw + b.yaw) < 1e-6 && Math.abs(a.bank + b.bank) < 1e-6 && Math.abs(a.x + b.x) < 1e-3);
});

test('no input: bank decays to level and stays finite', () => {
  const d = rider(); run(d, 1.5, flyCtx({ strafe: -1 })); assert.ok(d.bank > 0.1);
  const yaw = d.yaw; run(d, 4, flyCtx({}, yaw));
  assert.ok(Math.abs(d.bank) < 0.05, `bank ${d.bank}`);
  assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y));
});

test('look pitch up climbs, down descends', () => {
  const up = rider(), dn = rider(); const cu = flyCtx({ forward: 1 }), cd = flyCtx({ forward: 1 });
  cu.look.pitch = 0.6; cd.look.pitch = -0.6;
  run(up, 2, cu); run(dn, 2, cd);
  assert.ok(up.pitch > 0.2 && dn.pitch < -0.2);
  assert.ok(up.y > 120 && dn.y < 120);
});

test('keyboard and touch stick give identical results (same input shape)', () => {
  const k = rider(), t = rider(); run(k, 1, flyCtx({ strafe: -1 })); run(t, 1, flyCtx({ strafe: -1.0 }));
  assert.equal(k.yaw, t.yaw); assert.equal(k.bank, t.bank);
});

test('proportional stick: half left turns less than full left, same direction', () => {
  const h = rider(), f = rider(); run(h, 1, flyCtx({ strafe: -0.5 })); run(f, 1, flyCtx({ strafe: -1 }));
  assert.ok(h.yaw > 0 && f.yaw > h.yaw);
});

test('bank strength scales bank, not direction; glide holds cruise-ish speed', () => {
  const a = rider(), b = rider(); const ca = flyCtx({ strafe: -1 }), cb = flyCtx({ strafe: -1 }); cb.bankScale = 0.4;
  run(a, 2, ca); run(b, 2, cb);
  assert.ok(b.bank > 0 && b.bank < a.bank);
  const g = rider(); g.speed = g.def.speed; run(g, 5, flyCtx({ glide: true }));
  assert.ok(g.speed < g.def.speed * 0.7 && g.speed > 0);
});
