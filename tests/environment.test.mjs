import test from 'node:test';
import assert from 'node:assert/strict';
import { moonFullness, moonPhase, skyState, sunDirection } from '../src/sky/timeofday.js';
import { ORDER, WEATHER, scaled } from '../src/weather/presets.js';
import { createWeather } from '../src/weather/weather.js';
import { TORNADO, createTornado, funnelRadius, stepTornado, vortexWind } from '../src/weather/tornado-physics.js';
import { createQuality } from '../src/core/quality.js';

const run = (w, seconds, step = 0.25) => { for (let t = 0; t < seconds; t += step) w.update(step, { hours: 12 }); };

test('sun rises in the east, peaks at noon, sets in the west, and is below ground at midnight', () => {
  assert.ok(sunDirection(12)[1] > 0.95);
  assert.ok(sunDirection(6)[0] > 0.9 && Math.abs(sunDirection(6)[1]) < 0.01);
  assert.ok(sunDirection(18)[0] < -0.9);
  assert.ok(sunDirection(0)[1] < -0.9);
});

test('sky is blue at noon, orange at the horizon at sunset and dark at night', () => {
  const noon = skyState(12), sunset = skyState(18), night = skyState(0);
  assert.ok(noon.zenith[2] > noon.zenith[0] * 3);
  assert.ok(sunset.horizon[0] > sunset.horizon[2] * 1.8, 'orange horizon');
  assert.ok(night.zenith.every((c) => c < 0.08));
  assert.ok(noon.day > 0.99 && night.day === 0 && night.starAlpha > 0.95 && noon.starAlpha === 0);
});

test('light changes smoothly across the whole day', () => {
  let last = skyState(0);
  for (let h = 0.05; h <= 24; h += 0.05) {
    const now = skyState(h);
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(now.tint[i] - last.tint[i]) < 0.05, `tint jump at ${h}`);
      assert.ok(Math.abs(now.horizon[i] - last.horizon[i]) < 0.13, `horizon jump at ${h}`);
    }
    last = now;
  }
});

test('moon phases cycle over 8 days and brighten the night', () => {
  assert.equal(moonPhase(0), 0);
  assert.equal(moonPhase(8), 0);
  assert.ok(moonFullness(moonPhase(4)) > 0.99 && moonFullness(moonPhase(0)) < 0.01);
  const dim = skyState(1, 4, { moonBrightness: 0.2 }), bright = skyState(1, 4, { moonBrightness: 1.5 });
  assert.ok(bright.moonLight > dim.moonLight);
});

test('every preset has all values and scaling by intensity blends from clear', () => {
  for (const name of ORDER) assert.equal(Object.keys(scaled(name)).length, 9, name);
  assert.equal(scaled('heavyRain', 0).rain, 0);
  assert.equal(scaled('heavyRain', 1).rain, 1);
  assert.ok(Math.abs(scaled('heavyRain', 0.5).rain - 0.5) < 1e-9);
});

test('weather glides to the target instead of jumping', () => {
  const w = createWeather({ auto: false });
  w.set('heavyRain', { duration: 20 });
  w.update(1);
  assert.ok(w.values.cover > 0.12 && w.values.cover < 0.5, 'clouds first');
  assert.ok(w.values.rain < 0.05, 'rain starts later than the clouds');
  run(w, 8);
  assert.ok(w.values.rain > 0 && w.values.rain < 1);
  run(w, 20);
  assert.equal(w.type, 'heavyRain');
  assert.ok(Math.abs(w.values.rain - 1) < 1e-6 && Math.abs(w.values.cover - 1) < 1e-6);
  w.set('clear', { duration: 10 });
  run(w, 5);
  assert.ok(w.values.rain < 0.5, 'rain stops early');
  run(w, 10);
  assert.ok(w.values.rain < 1e-6);
});

test('intensity scales the weather and overrides replace single values', () => {
  const w = createWeather({ auto: false });
  w.set('blizzard', { intensity: 0.5, instant: true });
  assert.ok(Math.abs(w.values.snow - 0.5) < 0.01);
  w.override('wind', 12.5);
  w.update(0.1);
  assert.equal(w.values.wind, 12.5);
  w.set('blizzard', { instant: true });
  assert.ok(w.values.wind > 15, 'choosing a preset clears overrides');
});

test('weather saves, restores and tolerates missing or broken data', () => {
  const a = createWeather({ auto: false });
  a.set('thunderstorm', { duration: 30 });
  run(a, 12);
  const saved = JSON.parse(JSON.stringify(a.serialize()));
  const b = createWeather({ auto: false });
  b.restore(saved);
  run(a, 3); run(b, 3);
  for (const k of Object.keys(a.values)) assert.ok(Math.abs(a.values[k] - b.values[k]) < 0.02, k);
  const c = createWeather({ auto: false });
  for (const junk of [undefined, null, {}, { target: 'nope', to: { rain: 'x' } }, 5]) {
    c.restore(junk);
    assert.ok(Object.values(c.values).every(Number.isFinite));
  }
});

test('same seed gives the same automatic weather', () => {
  const seq = (seed) => {
    const w = createWeather({ seed, auto: true }), out = [];
    for (let i = 0; i < 6000; i++) { w.update(1, { hours: 12 }); if (w.target !== out.at(-1)) out.push(w.target); }
    return out.join();
  };
  assert.equal(seq('abc'), seq('abc'));
  assert.ok(seq('abc').split(',').length > 3, 'weather keeps changing');
  assert.ok(!seq('abc').includes('tornado'), 'tornadoes only appear when allowed');
});

test('thunderstorms produce lightning events and strikes can be queued', () => {
  const w = createWeather({ auto: false });
  w.set('thunderstorm', { instant: true });
  run(w, 120);
  const events = w.drainEvents();
  assert.ok(events.length >= 2 && events.every((e) => e.type === 'lightning' && e.distance > 0));
  assert.equal(w.drainEvents().length, 0);
  w.strike({ distance: 99 });
  assert.equal(w.drainEvents()[0].distance, 99);
});

test('tornado wind spins around the centre, peaks at the core and fades far away', () => {
  const t = createTornado({ x: 0, z: 0 });
  t.intensity = 1;
  const at = (x, z, y = 5) => vortexWind(t, x, y, z);
  const w = at(TORNADO.coreRadius, 0);
  assert.ok(Math.abs(w.z) > 25, 'spins sideways to the radius');
  assert.ok(w.x < 0, 'and is drawn inward');
  assert.ok(Math.hypot(at(TORNADO.coreRadius, 0).x, at(TORNADO.coreRadius, 0).z) > Math.hypot(at(60, 0).x, at(60, 0).z));
  assert.deepEqual(at(TORNADO.influence + 10, 0), { x: 0, y: 0, z: 0 });
  assert.ok(at(1, 0).y > 7, 'updraft in the core');
  t.intensity = 0;
  assert.deepEqual(at(5, 0), { x: 0, y: 0, z: 0 });
});

test('tornado forms, travels, and dissipates', () => {
  const t = createTornado({ x: 0, z: 0, heading: 0, speed: 5, lifetime: 30 });
  const rng = () => 0.5;
  for (let i = 0; i < 20; i++) stepTornado(t, 1, rng);
  assert.ok(t.intensity === 1 && t.x > 60, `x=${t.x}`);
  for (let i = 0; i < 40; i++) stepTornado(t, 1, rng);
  assert.equal(t.active, false);
  assert.ok(funnelRadius(0) < funnelRadius(TORNADO.height) && funnelRadius(TORNADO.height) === TORNADO.topRadius);
});

test('quality presets apply, individual changes become custom, bad saved data is ignored', () => {
  const mem = {};
  const storage = { get: (k, d) => mem[k] ?? d, set: (k, v) => { mem[k] = v; } };
  const q = createQuality(storage, true);
  assert.equal(q.values.preset, 'MEDIUM');
  assert.equal(q.values.radius, 6); assert.equal(q.values.scale, 1.2); assert.equal(q.values.trees, 1);
  q.preset('ULTRA');
  assert.equal(q.values.cloud, 3);
  q.set('cloud', 99);
  assert.equal(q.values.cloud, 3);
  q.set('cloud', 1);
  assert.equal(q.values.preset, 'CUSTOM');
  assert.equal(createQuality(storage).values.cloud, 1, 'restored');
  mem['blockverse.quality'] = '{"cloud":"x","radius":500}';
  const r = createQuality(storage);
  assert.equal(r.values.radius, 10);
  assert.equal(r.values.cloud, 1);
  mem['blockverse.quality'] = 'not json';
  assert.equal(createQuality(storage).values.preset, 'MEDIUM');
});
