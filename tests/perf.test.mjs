import test from 'node:test';
import assert from 'node:assert/strict';
import { lowFps, percentile, diagnose, createProfiler } from '../src/perf/profiler.js';
import { createScheduler } from '../src/perf/scheduler.js';
import { createPerfSettings, cleanSettings, DEFAULTS } from '../src/perf/settings.js';
import { createAdaptive, recommendPreset, LEVELS } from '../src/perf/adaptive.js';
import { createQuality } from '../src/core/quality.js';
import { createFrameLimiter } from '../src/perf/framelimiter.js';
import { lodEvery, isDrawn } from '../src/dragons/lod.js';
import { chunkScore, rankedOffsets, turnedEnough } from '../src/world/chunkpriority.js';

const memory = () => { const m = new Map(); return { get: (k, f) => m.get(k) ?? f, set: (k, v) => m.set(k, v), m }; };

test('1% low is the average of the slowest frames', () => {
  const ms = new Array(100).fill(10); ms[7] = 50;
  assert.equal(Math.round(lowFps(ms, 0.01)), 20);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 3);
  assert.equal(lowFps([]), 0);
});

test('profiler records frames, spikes and sections', () => {
  let t = 0;
  const p = createProfiler({ now: () => t });
  for (let i = 0; i < 60; i++) { t += 16.7; p.frameStart(t); p.frameEnd(t + 4); }
  t += 120; p.frameStart(t); // one long frame
  t += 16.7; p.frameStart(t);
  const s = p.snapshot({ render: { calls: 40, triangles: 5000 }, memory: { geometries: 3, textures: 1 } }, { entities: 2 });
  assert.ok(s.fps > 50 && s.fps < 62, `${s.fps}`);
  assert.equal(s.spikes, 1);
  assert.equal(s.drawCalls, 40);
  assert.equal(s.entities, 2);
  p.begin('a'); t += 5; p.end('a');
  assert.ok(p.sections().a.ms > 4);
});

test('diagnose explains CPU-bound, GPU-bound and spikes', () => {
  const base = { fpsTarget: 60, avgMs: 40, cpuMs: 35, spikes: 0, drawCalls: 10, triangles: 10, meshMs: 1, queued: 0, heapGrowthMBPerMin: 0 };
  assert.match(diagnose(base)[0].text, /CPU-bound/);
  assert.match(diagnose({ ...base, cpuMs: 8 })[0].text, /GPU-bound/);
  assert.equal(diagnose({ ...base, avgMs: 16, cpuMs: 8 }).length, 0);
  assert.ok(diagnose({ ...base, avgMs: 16, spikes: 4 }).some((w) => /spikes/.test(w.text)));
  assert.ok(diagnose({ ...base, avgMs: 16, workers: { fallback: true } }).some((w) => /Workers/.test(w.text)));
});

test('scheduler runs jobs at their rate, scales background jobs and survives pauses', () => {
  const s = createScheduler();
  let fast = 0, slow = 0, bg = 0, lastStep = 0;
  s.every(0, () => fast++);
  s.every(0.5, (dt) => { slow++; lastStep = dt; });
  s.every(1, () => bg++, { background: true });
  for (let i = 0; i < 120; i++) s.tick(1 / 60);   // 2 s
  assert.equal(fast, 120);
  assert.ok(slow >= 3 && slow <= 5, `${slow}`);
  assert.ok(bg >= 1 && bg <= 3);
  s.setBackgroundQuality(0); bg = 0;                // half as often
  for (let i = 0; i < 240; i++) s.tick(1 / 60);     // 4 s: every 2 s
  assert.ok(bg >= 1 && bg <= 2, `${bg}`);
  s.tick(30);                                       // a long pause is capped
  assert.ok(lastStep < 1.1, `${lastStep}`); // never the full 30 s
  s.setActive(false); slow = 0; s.tick(5); assert.equal(slow, 0);
});

test('settings are clamped, persisted and restorable', () => {
  const st = memory(), p = createPerfSettings(st);
  assert.equal(p.values.auto, true);
  p.set('fpsTarget', 50); assert.equal(p.values.fpsTarget, 45);
  p.set('entityDistance', 99999); assert.equal(p.values.entityDistance, 600);
  p.set('batterySaver', true); assert.equal(p.effectiveFps, 30);
  assert.equal(createPerfSettings(st).values.batterySaver, true, 'saved');
  p.set('nonsense', 1); assert.equal(p.values.nonsense, undefined);
  p.restore(); assert.equal(p.values.batterySaver, false); assert.equal(p.values.firstRunDone, true);
  assert.deepEqual(cleanSettings({ auto: 'yes', fpsTarget: 'abc' }), {});
  assert.ok(Object.keys(DEFAULTS).length >= 10);
});

test('quality keeps the player choice and applies a temporary modifier on top', () => {
  const st = memory(), q = createQuality(st, false);
  q.preset('HIGH');
  assert.equal(q.values.radius, 6);
  let calls = 0; q.onChange(() => calls++);
  q.setModifier({ scale: 0.8, radius: 2, density: 0.5 });
  assert.equal(q.values.radius, 4); assert.equal(q.base.radius, 6);
  assert.ok(Math.abs(q.values.scale - 1.25 * 0.8) < 1e-9);
  assert.equal(calls, 1);
  assert.equal(JSON.parse(st.m.get('blockverse.quality')).radius, 6, 'saved value untouched');
  q.setModifier({ scale: 0.8, radius: 2, density: 0.5 }); assert.equal(calls, 1, 'no change, no event');
  q.set('radius', 8); assert.equal(q.base.radius, 8); assert.equal(q.values.radius, 6);
  q.preset('VERY LOW'); assert.equal(q.base.radius, 2); assert.equal(q.values.radius, 2, 'never below 2');
  q.preset('AUTO', 'LOW'); assert.equal(q.values.preset, 'AUTO'); assert.equal(q.base.radius, 3);
  assert.equal(createQuality(st, false).values.preset, 'AUTO', 'AUTO is saved');
});

function drive(a, perf, seconds, ms, p95 = ms) {
  for (let i = 0; i < seconds; i++) { for (let f = 0; f < 60; f++) a.update(1 / 60); a.evaluate(ms, p95, 1); }
}

test('adaptive lowers on sustained slowness, with cooldown, and restores after a calm period', () => {
  const st = memory(), q = createQuality(st), perf = createPerfSettings(st);
  q.preset('HIGH');
  const a = createAdaptive({ perf, quality: q });
  drive(a, perf, 2, 40); assert.equal(a.level, 0, 'two slow seconds are not enough');
  drive(a, perf, 1, 40); assert.equal(a.level, 1, 'third slow second lowers one level');
  drive(a, perf, 3, 40); assert.equal(a.level, 1, 'cooldown holds the next drop');
  drive(a, perf, 3, 40); assert.equal(a.level, 2);
  assert.ok(q.values.scale < q.base.scale, 'resolution was lowered');
  assert.equal(q.base.scale, 1.25, 'but the saved value was not');
  const low = a.level;
  drive(a, perf, 20, 16); assert.equal(a.level, low, '20 calm seconds are not enough to restore');
  drive(a, perf, 30, 16); assert.equal(a.level, low - 1, 'restored one step after 30+ calm seconds');
});

test('adaptive does nothing when auto is off and never flaps on a borderline level', () => {
  const st = memory(), q = createQuality(st), perf = createPerfSettings(st);
  perf.set('auto', false);
  const a = createAdaptive({ perf, quality: q });
  drive(a, perf, 20, 60); assert.equal(a.level, 0); assert.equal(q.values.scale, q.base.scale);
  perf.set('auto', true);
  // A level that is fine only when idle: raise fails, then it is not tried again for 2 minutes.
  const b = createAdaptive({ perf, quality: q });
  drive(b, perf, 8, 40); const l1 = b.level; assert.ok(l1 >= 1);
  drive(b, perf, 40, 16); assert.equal(b.level, l1 - 1);   // restored
  drive(b, perf, 6, 40); assert.equal(b.level, l1);         // dropped again soon after
  const changes = b.history.length;
  drive(b, perf, 60, 16);                                   // calm, but that level is blocked for 2 minutes
  assert.equal(b.level, l1, 'does not flap');
  assert.equal(b.history.length, changes);
});

test('adaptive resolution off keeps the resolution; battery saver always applies', () => {
  const st = memory(), q = createQuality(st), perf = createPerfSettings(st);
  q.preset('MEDIUM');
  perf.set('adaptiveRes', false);
  const a = createAdaptive({ perf, quality: q });
  drive(a, perf, 12, 50); assert.ok(a.level >= 1); assert.equal(q.values.scale, q.base.scale);
  perf.set('batterySaver', true); drive(a, perf, 6, 16);
  assert.ok(q.values.scale < q.base.scale && q.values.radius < q.base.radius);
  assert.equal(perf.effectiveFps, 30);
  a.setBattery({ level: 0.1, charging: false }); assert.equal(a.batteryLow, true);
});

test('recommendPreset ranks devices sensibly', () => {
  assert.equal(recommendPreset({ cpuMs: 90, cores: 2, memoryGB: 2, coarse: true, pixels: 2e6 }), 'VERY LOW');
  assert.equal(recommendPreset({ cpuMs: 25, cores: 6, memoryGB: 4, coarse: true, pixels: 2e6 }), 'LOW');
  assert.ok(['MEDIUM', 'HIGH'].includes(recommendPreset({ cpuMs: 14, cores: 8, memoryGB: 6, coarse: true, pixels: 2e6 })));
  assert.equal(recommendPreset({ cpuMs: 5, cores: 16, memoryGB: 16, coarse: false, pixels: 2e6 }), 'ULTRA');
  assert.equal(LEVELS[0].scale, 1);
});

test('chunk priority favours near chunks and the view direction', () => {
  assert.ok(chunkScore(0, 0, 0, -1) < chunkScore(1, 0, 0, -1));
  assert.ok(chunkScore(0, -4, 0, -1) < chunkScore(0, 4, 0, -1), 'ahead before behind');
  assert.ok(chunkScore(0, -4, 0, -1) < chunkScore(4, 0, 0, -1) + 1e-9);
  const list = rankedOffsets(5, 0, -1);
  assert.equal(list.length, 121); assert.deepEqual(list[0].slice(0, 2), [0, 0]);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1][2] <= list[i][2]);
  assert.equal(turnedEnough(0, -1, 0, -1), false); assert.equal(turnedEnough(0, -1, 1, 0), true);
});

test('frame limiter averages the requested rate on a 60 Hz screen', () => {
  const rate = (fps) => { const l = createFrameLimiter(); let n = 0; for (let i = 0; i < 600; i++) if (l.shouldRender(i * 1000 / 60, fps)) n++; return n / 10; };
  assert.ok(Math.abs(rate(30) - 30) < 1.5, `${rate(30)}`);
  assert.ok(Math.abs(rate(45) - 45) < 2, `${rate(45)}`);
  assert.ok(rate(60) >= 59.5);
  assert.ok(rate(120) >= 59.5, 'a limit above the screen rate never skips frames');
  const l = createFrameLimiter(); l.shouldRender(0, 30);
  assert.equal(l.shouldRender(100000, 30), true, 'after a long pause the next frame is drawn at once');
});

test('dragon level of detail by distance', () => {
  assert.equal(lodEvery(10), 1); assert.equal(lodEvery(120), 2); assert.equal(lodEvery(250), 5); assert.equal(lodEvery(500), 10);
  assert.equal(lodEvery(500, { important: true }), 1);
  assert.equal(lodEvery(250, { entityDistance: 200 }), 10);
  assert.equal(isDrawn(400, false, 300), false); assert.equal(isDrawn(400, true, 300), true); assert.equal(isDrawn(100, false, 300), true);
});
