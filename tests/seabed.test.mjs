import test from 'node:test';
import assert from 'node:assert/strict';
import { plantsForCell, seedNumber, SEA, KINDS } from '../src/environment/seabed.js';
import { createGenerator } from '../src/terrain/generator.js';

const col = (h, t = 0.5) => () => ({ h, f: { t } });

test('plants are deterministic for the same seed and cell', () => {
  const a = plantsForCell(3, -4, seedNumber('s'), col(25)), b = plantsForCell(3, -4, seedNumber('s'), col(25));
  assert.deepEqual(a, b); assert.ok(a.length > 5);
  assert.notDeepEqual(a, plantsForCell(3, -4, seedNumber('other'), col(25)));
});
test('nothing grows on land or on columns flush with the surface', () => {
  assert.equal(plantsForCell(0, 0, 1, col(SEA + 5)).length, 0); assert.equal(plantsForCell(0, 0, 1, col(SEA)).length, 0);
});
test('habitat: warm shallows grow coral, cold mid-depth grows kelp, deep water only glow plants and rocks', () => {
  const kinds = (c) => new Set(Array.from({ length: 30 }, (_, i) => plantsForCell(i, 7, 5, c)).flat().map((p) => p.kind));
  assert.ok(kinds(col(24, 0.8)).has('coral')); assert.ok(!kinds(col(24, 0.2)).has('coral'));
  assert.ok(kinds(col(22, 0.2)).has('kelp')); assert.ok(!kinds(col(22, 0.8)).has('kelp'));
  const deep = kinds(col(10)); assert.ok(deep.has('glow')); for (const k of deep) assert.ok(['glow', 'rock'].includes(k), k);
});
test('kelp never grows taller than the water above it; every plant stands on the seabed', () => {
  for (let i = 0; i < 40; i++) for (const p of plantsForCell(i, 2, 9, col(20, 0.2))) { assert.equal(p.y, 21); assert.ok(KINDS.includes(p.kind)); if (p.kind === 'kelp') assert.ok(p.h <= SEA - 20 - 0.8 + 1e-9); }
});
test('real world: reef seed has plants only over water', () => {
  const g = createGenerator('reef1'); let n = 0;
  for (let cx = -6; cx < 6; cx++) for (let cz = -6; cz < 6; cz++) for (const p of plantsForCell(cx, cz, seedNumber('reef1'), (x, z) => g.column(x, z))) { n++; assert.ok(g.column(Math.floor(p.x), Math.floor(p.z)).h < SEA); }
  assert.ok(n > 20, `plants ${n}`);
});
