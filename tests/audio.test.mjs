import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CATALOG, MATERIALS, names } from '../src/audio/catalog.js';
import { makeSound } from '../src/audio/synth.js';
import { analyzeSpace } from '../src/audio/space.js';

test('every catalogue sound has a generated fallback (except weather, music and future ones)', () => {
  for (const name of names()) {
    const d = CATALOG[name];
    if (d.external || d.future) continue;
    const a = makeSound(name, 22050);
    assert.ok(a && a.length > 100, `${name} generates`);
    let peak = 0; for (const v of a) { assert.ok(Number.isFinite(v), `${name} finite`); peak = Math.max(peak, Math.abs(v)); }
    assert.ok(peak > 0.2 && peak <= 1, `${name} peak ${peak.toFixed(2)}`);
  }
});

test('loops end where they begin (no click)', () => {
  for (const name of names().filter((n) => CATALOG[n].loop && !CATALOG[n].external && !CATALOG[n].future)) {
    const a = makeSound(name, 22050);
    assert.ok(Math.abs(a[0] - a[a.length - 1]) < 0.35, `${name} ends ${a[a.length - 1].toFixed(2)} starts ${a[0].toFixed(2)}`);
    assert.ok(a.length > 22050 * 2, `${name} long enough`);
  }
});

test('variants differ per material and per dragon species', () => {
  const sum = (a) => a.reduce((s, v) => s + Math.abs(v), 0);
  const steps = MATERIALS.map((m) => sum(makeSound(`step_${m}`, 22050)).toFixed(2));
  assert.equal(new Set(steps).size, MATERIALS.length);
  assert.notEqual(sum(makeSound('dragon_roar_moss', 22050)).toFixed(1), sum(makeSound('dragon_roar_storm', 22050)).toFixed(1));
});

test('every fallback points at a real sound; materials all have break, place and step', () => {
  for (const d of Object.values(CATALOG)) if (d.fallback) assert.ok(CATALOG[d.fallback], `${d.name} -> ${d.fallback}`);
  for (const m of MATERIALS) for (const k of ['step', 'break', 'place']) assert.ok(CATALOG[`${k}_${m}`]);
});

test('README lists every sound', async () => {
  const text = await readFile(new URL('../assets/sounds/README.txt', import.meta.url), 'utf8');
  for (const name of names()) assert.ok(text.includes(name), `${name} in README (run node scripts/sound-list.mjs)`);
});

test('space analysis: open field, small room, deep cave', () => {
  const field = (x, y, z) => (y < 40 ? 1 : 0);
  assert.equal(analyzeSpace(field, 0, 41, 0).zone, 'open');
  const room = (x, y, z) => (y < 40 || y > 44 || Math.abs(x) > 2 || Math.abs(z) > 2 ? 1 : 0);
  const r = analyzeSpace(room, 0, 41, 0);
  assert.ok(r.zone === 'room' || r.zone === 'cave', r.zone);
  assert.ok(r.wet > 0.6);
  const cave = (x, y, z) => (y < 10 || y > 20 || Math.abs(x) > 6 || Math.abs(z) > 6 ? 1 : 0);
  assert.equal(analyzeSpace(cave, 0, 12, 0).zone, 'cave');
  const leaves = (x, y, z) => (y < 40 ? 1 : y >= 46 && y <= 50 ? 2 : 0);
  assert.equal(analyzeSpace(leaves, 0, 41, 0).zone, 'room');
  assert.ok(analyzeSpace(field, 0, 41, 0).wet < r.wet);
});
