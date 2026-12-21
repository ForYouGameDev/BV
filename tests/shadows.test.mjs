/** Shadow scheduling: few redraws, smooth cross-fades, fades at dusk, off underground. Uses a stub renderer (no GPU). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createShadows, TIERS } from '../src/sky/shadows.js';
import { skyState } from '../src/sky/timeofday.js';

const stubRenderer = () => ({ calls: 0, autoClear: true, getRenderTarget: () => null, setRenderTarget() {}, clear() {}, render() { this.calls++; } });
const scene = { background: null, fog: null, overrideMaterial: null };
const clear = { cover: 0.1, dark: 0 };
function run(tier, hours0, seconds, { speed = 24 / (20 * 60), weather = clear, underground = false, focusMove = 0 } = {}) {
  const r = stubRenderer(), sh = createShadows({ renderer: r, scene });
  sh.setUserTier(tier);
  let h = hours0, mixSeen = [], dirChangeJump = 0, last = null;
  const dt = 1 / 60, focus = { x: 0, z: 0 };
  for (let t = 0; t < seconds; t += dt) {
    h = (h + dt * speed) % 24; focus.x += focusMove * dt;
    sh.update(dt, { state: skyState(h, 0), weather, focus, underground });
    mixSeen.push(sh.uniforms.uShMix.value);
    const d = sh.uniforms.uShDir.value.clone();
    if (last) dirChangeJump = Math.max(dirChangeJump, Math.acos(Math.min(1, d.dot(last))) * 57.3);
    last = d;
  }
  return { r, sh, mixSeen, dirChangeJump };
}

test('shadows off draws nothing', () => {
  const { r, sh } = run(0, 10, 5);
  assert.equal(r.calls, 0); assert.equal(sh.uniforms.uShStrength.value, 0);
});

test('a still sun and a standing player redraw the map only once', () => {
  const { r } = run(2, 10, 60, { speed: 0 });
  assert.equal(r.calls, 1);
});

test('a moving sun gives few redraws and smooth cross-fades (no jump in light direction)', () => {
  const { r, sh, mixSeen, dirChangeJump } = run(2, 9, 180);
  // The sun moves ~0.3 degrees a second: about one redraw per 6 s, never one per frame.
  assert.ok(r.calls >= 5 && r.calls <= 45, `redraws ${r.calls}`);
  assert.ok(sh.stats.dirRenders >= 5);
  assert.ok(Math.max(...mixSeen) > 0.9, 'cross-fade reaches the new map');
  assert.ok(dirChangeJump < 0.2, `direction changed by ${dirChangeJump.toFixed(2)} degrees in one frame`);
});

test('walking triggers a redraw only after a third of the way to the map edge', () => {
  const walk = run(2, 10, 40, { speed: 0, focusMove: 3 });       // 120 m in 40 s, 40 m map reach
  assert.ok(walk.r.calls >= 5 && walk.r.calls <= 20, `redraws ${walk.r.calls}`);
});

test('shadows fade out in the evening and the moon takes over without a visible jump', () => {
  const r = stubRenderer(), sh = createShadows({ renderer: r, scene });
  sh.setUserTier(2);
  let h = 17, minStrength = 1, bodies = new Set(), maxJump = 0, prev = null, prevS = 0, maxStrengthStep = 0;
  for (let i = 0; i < 60 * 240; i++) {
    h += (1 / 60) * 24 / 1200 * 4;                       // four times faster than normal
    sh.update(1 / 60, { state: skyState(h % 24, 0), weather: clear, focus: { x: 0, z: 0 } });
    minStrength = Math.min(minStrength, sh.stats.strength); bodies.add(sh.stats.body);
    maxStrengthStep = Math.max(maxStrengthStep, Math.abs(sh.stats.strength - prevS)); prevS = sh.stats.strength;
    const d = sh.uniforms.uShDir.value.clone();
    if (prev && sh.stats.strength > 0.05) maxJump = Math.max(maxJump, Math.acos(Math.min(1, d.dot(prev))) * 57.3);
    prev = d;
  }
  assert.ok(minStrength < 0.02, 'shadows vanish around sunset');
  assert.ok(bodies.has('sun') && bodies.has('moon'), 'both lights used');
  assert.ok(maxStrengthStep < 0.02, 'strength changes smoothly');
  assert.ok(maxJump < 0.5, `visible direction jump ${maxJump.toFixed(2)} degrees`);
});

test('overcast weather weakens shadows, underground turns them off', () => {
  const clearly = run(2, 10, 10).sh.stats.strength;
  const grey = run(2, 10, 10, { weather: { cover: 1, dark: 1 } }).sh.stats.strength;
  assert.ok(grey < clearly * 0.6, `${grey} vs ${clearly}`);
  const under = run(2, 10, 10, { underground: true });
  assert.equal(under.sh.uniforms.uShStrength.value, 0);
  assert.equal(under.r.calls, 0);
});

test('deep night without moon light has no shadows', () => {
  const r = stubRenderer(), sh = createShadows({ renderer: r, scene });
  sh.setUserTier(1);
  const st = { ...skyState(1, 0), moonLight: 0 };
  for (let i = 0; i < 300; i++) sh.update(1 / 60, { state: st, weather: clear, focus: { x: 0, z: 0 } });
  assert.equal(sh.uniforms.uShStrength.value, 0);
});

test('a time jump snaps instead of cross-fading, and heavy frame times delay redraws', () => {
  const r = stubRenderer(), sh = createShadows({ renderer: r, scene });
  sh.setUserTier(2);
  const step = (h, frameDt = 1 / 60) => sh.update(1 / 60, { state: skyState(h, 0), weather: clear, focus: { x: 0, z: 0 }, frameDt });
  for (let i = 0; i < 120; i++) step(9);
  const before = r.calls;
  for (let i = 0; i < 5; i++) step(14);              // clock set to the afternoon
  assert.equal(r.calls, before + 1); assert.equal(sh.uniforms.uShMix.value, 0);
  for (let i = 0; i < 600; i++) step(14 + i * 0.002, 0.2);   // slow frames: sun drifts but nothing is redrawn
  assert.equal(r.calls, before + 1);
});

test('automatic optimisation lowers the tier then switches shadows off', () => {
  const r = stubRenderer(), sh = createShadows({ renderer: r, scene });
  sh.setUserTier(3);
  const upd = (lvl) => sh.update(1 / 60, { state: skyState(10, 0), weather: clear, focus: { x: 0, z: 0 }, adaptiveLevel: lvl });
  upd(0); assert.equal(sh.stats.tier, 3);
  upd(3); assert.equal(sh.stats.tier, 2);
  upd(5); assert.equal(sh.stats.tier, 0);
  upd(0); assert.equal(sh.stats.tier, 3);
});

test('tiers are ordered by cost', () => {
  for (let i = 2; i < TIERS.length; i++) { assert.ok(TIERS[i].size >= TIERS[i - 1].size); assert.ok(TIERS[i].reach >= TIERS[i - 1].reach); }
});

test('shadow darkness scales the shadow strength', () => {
  const at = (d) => { const r = stubRenderer(), sh = createShadows({ renderer: r, scene }); sh.setUserTier(2); sh.setDarkness(d); for (let i = 0; i < 400; i++) sh.update(1 / 60, { state: skyState(10, 0), weather: clear, focus: { x: 0, z: 0 } }); return sh.uniforms.uShStrength.value; };
  const light = at(0.2), dark = at(1);
  assert.ok(light < dark * 0.35 && light > 0.05, `${light} vs ${dark}`);
});
