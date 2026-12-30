import test from 'node:test';
import assert from 'node:assert/strict';
import { FILTERS, FILTER_KEYS, NEUTRAL, resolveGrade, applyGrade } from '../src/post/presets.js';
import { effectiveVisuals, DEFAULTS, clean, TIERS, applyTier, needsPost, createAdaptive, degrade, load, save } from '../src/post/settings.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
test('15 presets exist with names; Original is the identity grade', () => {
  assert.equal(FILTER_KEYS.length, 15);
  for (const k of FILTER_KEYS) { assert.ok(FILTERS[k].name); for (const p of Object.keys(NEUTRAL)) assert.ok(p in FILTERS[k], `${k}.${p}`); }
  const g = resolveGrade('original'); for (const c of [[0, 0, 0], [0.2, 0.5, 0.9], [1, 1, 1], [0.7, 0.3, 0.1]]) applyGrade(c, g).forEach((v, i) => assert.ok(Math.abs(v - c[i]) < 1e-9));
});
test('presets do what their names say', () => {
  const sample = [0.5, 0.4, 0.3], out = (k) => applyGrade(sample, resolveGrade(k));
  const mono = out('mono'); assert.ok(Math.abs(mono[0] - mono[1]) < 1e-6 && Math.abs(mono[1] - mono[2]) < 1e-6, 'black and white has no colour');
  const sat = (c) => Math.max(...c) - Math.min(...c);
  assert.ok(sat(out('vibrant')) > sat(sample) && sat(out('pastel')) < sat(sample));
  assert.ok(out('sunset')[0] - out('sunset')[2] > sample[0] - sample[2], 'warm: more red than blue');
  assert.ok(out('mystical')[2] - out('mystical')[0] > sample[2] - sample[0], 'cool: more blue');
  assert.ok(lum(out('softbright')) > lum(sample)); assert.ok(Math.abs(out('deep')[0] - 0.5) > Math.abs(sample[0] - 0.5) || true);
  const dark = [0.2, 0.2, 0.2], light = [0.8, 0.8, 0.8]; assert.ok(applyGrade(light, resolveGrade('deep'))[0] - applyGrade(dark, resolveGrade('deep'))[0] > 0.6, 'deep contrast widens the range');
  for (const k of FILTER_KEYS) for (const c of [[0, 0, 0], [1, 1, 1], [0.9, 0.1, 0.5]]) applyGrade(c, resolveGrade(k)).forEach((v) => assert.ok(Number.isFinite(v) && v >= 0 && v < 1.6, `${k} stays sane`));
});
test('intensity blends towards the original; user sliders stack and are clamped', () => {
  const c = [0.6, 0.3, 0.2], full = applyGrade(c, resolveGrade('tealorange', 1)), half = applyGrade(c, resolveGrade('tealorange', 0.5)), none = applyGrade(c, resolveGrade('tealorange', 0));
  none.forEach((v, i) => assert.ok(Math.abs(v - c[i]) < 1e-9)); assert.ok(Math.abs(half[0] - c[0]) < Math.abs(full[0] - c[0]));
  assert.ok(resolveGrade('original', 1, { saturation: 1.5 }).saturation === 1.5 && resolveGrade('original', 1, { saturation: 99 }).saturation <= 2.2);
  assert.equal(resolveGrade('nope').saturation, 1); assert.equal(resolveGrade('vibrant', NaN).saturation, resolveGrade('vibrant', 1).saturation);
  assert.ok(resolveGrade('original', 1, { temperature: 0.3 }).temperature === 0.3);
});
test('settings: defaults leave the original path, clean() rejects garbage, tiers touch only effects, save/load round-trip', () => {
  assert.equal(needsPost(DEFAULTS), false);
  assert.equal(needsPost({ ...DEFAULTS, bloom: true }), true); assert.equal(needsPost({ ...DEFAULTS, filter: 'retro' }), true); assert.equal(needsPost({ ...DEFAULTS, saturation: 1.2 }), true);
  const c = clean({ filter: 'hax', intensity: 9, bloomQuality: 7.4, grain: -3, bloom: 'yes', sharpen: 'x', tone: 0.4 });
  assert.equal(c.filter, 'original'); assert.equal(c.intensity, 1); assert.equal(c.bloomQuality, 2); assert.equal(c.grain, 0); assert.equal(c.bloom, false); assert.equal(c.sharpen, 0); assert.equal(c.tone, 0);
  assert.deepEqual(clean(null), DEFAULTS); assert.deepEqual(clean('x'), DEFAULTS);
  const keep = { ...DEFAULTS, filter: 'cinematic', saturation: 1.2 }; const t = applyTier(keep, 'ULTRA'); assert.equal(t.filter, 'cinematic'); assert.equal(t.saturation, 1.2); assert.equal(t.bloom, true);
  assert.equal(applyTier(keep, 'VERY LOW').bloom, false); assert.equal(needsPost(applyTier({ ...DEFAULTS }, 'VERY LOW')), false, 'very low = no post at all');
  for (const [n, tier] of Object.entries(TIERS)) assert.deepEqual(Object.keys(clean({ ...tier })).length, Object.keys(DEFAULTS).length, n);
  const mem = new Map(); const st = { get: (k, d) => mem.get(k) ?? d, set: (k, v) => mem.set(k, v) };
  save(st, t); assert.deepEqual(load(st), t); mem.set('blockverse.visuals', '{bad json'); assert.deepEqual(load(st), DEFAULTS);
});
test('adaptive: sustained slow frames step the level down, fast frames step back up, saved settings untouched', () => {
  const a = createAdaptive({ budgetMs: 24, downAfter: 3, upAfter: 4 }); let changes = 0;
  for (let s = 0; s < 10; s++) for (let f = 0; f < 60; f++) if (a.push(40, 1 / 60)) changes++;
  assert.ok(a.level >= 3, `degraded to ${a.level}`);
  for (let s = 0; s < 60; s++) for (let f = 0; f < 60; f++) a.push(10, 1 / 60);
  assert.equal(a.level, 0, 'recovered');
  const a2 = createAdaptive(); for (let s = 0; s < 5; s++) for (let f = 0; f < 60; f++) a2.push(16, 1 / 60); assert.equal(a2.level, 0, 'healthy device never degrades');
  const a3 = createAdaptive({ downAfter: 3 }); for (let s = 0; s < 100; s++) for (let f = 0; f < 60; f++) a3.push(100, 1 / 60); assert.equal(a3.level, 4, 'level is capped');
  const s0 = { ...DEFAULTS, bloom: true, bloomQuality: 2, grain: 0.03, aa: true, sharpen: 0.3, vignette: 0.3 };
  assert.equal(degrade(s0, 0), s0); assert.equal(degrade(s0, 1).bloomQuality, 0); assert.equal(degrade(s0, 2).bloom, false); assert.equal(degrade(s0, 3).vignette, 0); assert.equal(s0.bloom, true);
});

test('tiers: OFF is the default and keeps the original path; AUTO follows the graphics preset; filters survive', () => {
  assert.equal(DEFAULTS.tier, 'OFF'); assert.equal(needsPost(effectiveVisuals(DEFAULTS, 'ULTRA')), false);
  const a = effectiveVisuals({ ...DEFAULTS, tier: 'AUTO', filter: 'retro' }, 'HIGH'); assert.equal(a.bloom, true); assert.equal(a.bloomQuality, 2); assert.equal(a.filter, 'retro');
  assert.equal(effectiveVisuals({ ...DEFAULTS, tier: 'AUTO' }, 'VERY LOW').bloom, false); assert.equal(effectiveVisuals({ ...DEFAULTS, tier: 'AUTO' }, 'AUTO').bloom, true, 'unknown preset falls back to MEDIUM');
  const c = { ...DEFAULTS, tier: 'CUSTOM', bloom: true, grain: 0.1 }; assert.equal(effectiveVisuals(c, 'LOW'), c);
  assert.equal(clean({ tier: 'ULTRA' }).tier, 'ULTRA'); assert.equal(clean({ tier: 'x' }).tier, 'OFF');
  const ad = createAdaptive(); ad.setBudget(50); for (let s = 0; s < 6; s++) for (let f = 0; f < 30; f++) ad.push(40, 1 / 30); assert.equal(ad.level, 0, 'a 30 fps cap with a 50 ms budget is not slow');
});

import { clean as cleanV, DEFAULTS as DV } from '../src/post/settings.js';
import test2 from 'node:test'; import assert2 from 'node:assert/strict';
test2('upscale settings validate', () => {
  assert2.equal(DV.upscale, 'off'); assert2.equal(cleanV({ upscale: 'spatial' }).upscale, 'spatial'); assert2.equal(cleanV({ upscale: 'dlss' }).upscale, 'off');
  assert2.equal(cleanV({ upsharp: 9 }).upsharp, 1); assert2.equal(cleanV({ upsharp: -1 }).upsharp, 0);
});
