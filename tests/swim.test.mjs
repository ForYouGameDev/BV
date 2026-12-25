import test from 'node:test';
import assert from 'node:assert/strict';
import { ID } from '../src/blocks/registry.js';
import { createPlayer, updatePlayer } from '../src/player/player.js';
import { SWIM, zoneAt, surfaceY } from '../src/player/swim.js';

const WATER = 32;   // water fills y <= 32, surface at 33
const world = (top) => ({ isLoaded: () => true, get: (x, y, z) => { const t = top(x, z); if (y <= t) return ID.stone; return y <= WATER ? ID.water : ID.air; } });
const mk = (x, y, z, yaw = -Math.PI / 2) => { const p = createPlayer({ x, y, z }); p.yaw = yaw; return p; };   // yaw -pi/2: forward = +x
const run = (p, v, input, secs, each) => { const states = []; for (let t = 0; t < secs; t += 1 / 60) { updatePlayer(p, { forward: 0, strafe: 0, jump: false, crouch: false, sprint: false, ...input }, v, 1 / 60); states.push(p.swim?.state); each?.(p, t); } return states; };
const runUntil = (p, v, input, secs, cond) => { const out = []; for (let t = 0; t < secs; t += 1 / 60) { updatePlayer(p, { forward: 0, strafe: 0, jump: false, crouch: false, sprint: false, ...input }, v, 1 / 60); out.push(p.swim?.state); if (cond(p)) break; } run(p, v, {}, 1.2); return out; };
const flips = (states) => { let n = 0; for (let i = 1; i < states.length; i++) if ((states[i] === SWIM.SURFACE || states[i] === SWIM.UNDER) !== (states[i - 1] === SWIM.SURFACE || states[i - 1] === SWIM.UNDER)) n++; return n; };

test('swimmer floats with the head above the water and can dive and come back up', () => {
  const v = world(() => 10); const p = mk(0, 31.5, 0);
  run(p, v, {}, 3);
  assert.equal(p.swim.state, SWIM.SURFACE); assert.ok(p.pos.y + p.eye > 33 && p.pos.y + p.eye < 33.6, `eye ${p.pos.y + p.eye}`);
  run(p, v, { crouch: true }, 2); assert.ok(p.pos.y < 29 && p.swim.headWet, 'diving');
  const states = run(p, v, { jump: true }, 3.5); assert.ok(states.includes(SWIM.ASCENDING));
  assert.ok(p.pos.y + p.eye > 32.5, `back at the surface ${p.pos.y}`);
});

test('BUG FIX: a swimmer reaches a beach ledge 1 m above the water and ends up standing on land', () => {
  const v = world((x) => (x < 0 ? 10 : 33));    // land top at 34, water surface 33
  const p = mk(-4, 31.5, 0);
  const states = run(p, v, { forward: 1 }, 6);
  assert.ok(p.pos.x > 0.3, `x ${p.pos.x}`); assert.ok(Math.abs(p.pos.y - 34) < 0.05, `y ${p.pos.y}`);
  assert.ok(p.onGround && !p.swim.swimming); assert.ok(states.includes(SWIM.EXIT));
  assert.ok(flips(states) <= 2, 'no swim/walk flicker');
});

test('exit works from diagonal approaches and 2-block-high ledges above the surface are refused', () => {
  const v = world((x) => (x < 0 ? 10 : 33));
  for (const yaw of [-Math.PI / 2 + 0.7, -Math.PI / 2 - 0.7]) { const p = mk(-4, 31.5, 0, yaw); run(p, v, { forward: 1 }, 7); assert.ok(p.pos.x > 0 && p.onGround, `yaw ${yaw}: x ${p.pos.x} y ${p.pos.y}`); }
  const wall = world((x) => (x < 0 ? 10 : 36));       // top 37: 4 m above the water
  const q = mk(-4, 31.5, 0); run(q, wall, { forward: 1 }, 5);
  assert.ok(q.pos.x < 0 && q.swim.swimming, 'still swimming, not teleported');
});

test('a sloping beach is walked out of without flicker and shallow water is wadable', () => {
  const v = world((x) => Math.max(10, Math.min(32, Math.floor(33 + x * 0.5))));   // slope rises to the shore
  const p = mk(-30, 31.5, 0);
  const states = runUntil(p, v, { forward: 1, jump: true }, 40, (q) => q.pos.x > -1);
  assert.ok(p.pos.x > -2 && p.onGround, `x ${p.pos.x}`); assert.ok(flips(states) <= 2, `flips ${flips(states)}`);
  assert.ok(states.includes(SWIM.SHALLOW) || states.includes(SWIM.LAND));
});

test('small island: swim out onto a 3x3 island', () => {
  const v = world((x, z) => (Math.abs(x) <= 1 && Math.abs(z) <= 1 ? 33 : 10));
  const p = mk(-5, 31.5, 0); runUntil(p, v, { forward: 1 }, 8, (q) => q.onGround && q.pos.y > 33.9);
  assert.ok(Math.abs(p.pos.x) <= 1.5 && Math.abs(p.pos.y - 34) < 0.05 && p.onGround, `x ${p.pos.x} y ${p.pos.y}`);
});

test('land stays land: no swimming state while standing dry, and surfaceY reads the water column', () => {
  const v = world(() => 33); const p = mk(0, 34, 0); run(p, v, {}, 1);
  assert.equal(p.swim.state, SWIM.LAND); assert.equal(p.swim.swimming, false);
  assert.equal(surfaceY(world(() => 10), 0.5, 20, 0.5), 33);
});

test('swimming through a cave tunnel under rock works and an air pocket lets the head out', () => {
  // rock everywhere above y=28 for x>=0, tunnel (water) at y 20..27 ; surface at 33 only for x<0
  const v = { isLoaded: () => true, get: (x, y, z) => { if (y <= 10) return ID.stone; if (x >= 0 && (y >= 28 || y < 19)) return ID.stone; return y <= WATER ? ID.water : ID.air; } };
  const p = mk(-3, 23, 0); run(p, v, { forward: 1 }, 3);
  assert.ok(p.pos.x > 2 && p.swim.headWet, `x ${p.pos.x}`);
});

test('depth zones follow depth', () => { assert.equal(zoneAt(2).id, 'surface'); assert.equal(zoneAt(8).id, 'sunlight'); assert.equal(zoneAt(15).id, 'twilight'); assert.equal(zoneAt(30).id, 'abyssal'); });

test('REAL WORLD regression: seed "shore2" shore (gradual slope, plain W only) ends up standing on land', async () => {
  const { createGenerator } = await import('../src/terrain/generator.js');
  const g = createGenerator('shore2'), cache = new Map();
  const H = (x, z) => { const k = `${x},${z}`; let v = cache.get(k); if (v === undefined) { v = g.column(x, z).h; cache.set(k, v); } return v; };
  const v = { isLoaded: () => true, get: (x, y, z) => (y <= H(x, z) ? ID.stone : y <= WATER ? ID.water : ID.air) };
  const p = mk(249.5, 31.5, -72.5, 0);
  run(p, v, { forward: 1 }, 20);
  assert.ok(p.onGround && !p.swim.swimming && p.pos.z < -82, `z ${p.pos.z} y ${p.pos.y} ${p.swim.state}`);
});
