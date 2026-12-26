import test from 'node:test';
import assert from 'node:assert/strict';
import { sealMeta, openMeta, validateMeta, safeRestorePose, createWorldIndex, checksum, META_VERSION } from '../src/storage/session.js';

const pose = { x: 10.5, y: 40, z: -3.2, yaw: 1, pitch: 0.2 };
const full = { world: 'w', v: 1, player: pose, inventory: { slots: [1, 2, 3, 4, 5, 6, 7, 8, 9], selected: 4 }, mode: 'creative', env: { t: 1 } };

test('sealed meta round-trips and keeps the previous checkpoint', () => {
  const a = sealMeta({ ...full, updated: 1 }), b = sealMeta({ ...full, updated: 2 }, a);
  assert.equal(b.prev.updated, 1); assert.equal(b.mv, META_VERSION);
  const o = openMeta(b); assert.equal(o.source, 'current'); assert.equal(o.meta.inventory.selected, 4); assert.equal(o.meta.player.x, 10.5);
});

test('a corrupted current record falls back to the backup checkpoint; both broken -> none', () => {
  const a = sealMeta({ ...full, updated: 1 }), b = sealMeta({ ...full, updated: 2 }, a);
  const bad = { ...b, player: { ...pose, x: 999 } };           // checksum no longer matches (interrupted/garbled write)
  const o = openMeta(bad); assert.equal(o.source, 'backup'); assert.equal(o.meta.updated, 1);
  assert.equal(openMeta({ ...bad, prev: { ...a, mode: 'x', sum: 'zzzz' } }).source, 'none');
});

test('older (v1, no checksum) records are migrated; records from a newer game are left alone', () => {
  const o = openMeta({ world: 'w', v: 1, player: pose, env: null }); assert.equal(o.source, 'current'); assert.equal(o.meta.mv, META_VERSION); assert.equal(o.meta.inventory, null); assert.equal(o.meta.mode, 'creative');
  assert.equal(openMeta({ ...sealMeta(full), mv: 99 }).source, 'newer');
});

test('validation drops bad fields instead of trusting them', () => {
  const m = validateMeta({ player: { x: NaN, y: 5, z: 1, yaw: 0, pitch: 0 }, inventory: { slots: [1, 2], selected: 1 }, mode: 'hax', health: -5 });
  assert.equal(m.player, null); assert.equal(m.inventory, null); assert.equal(m.mode, 'creative'); assert.equal(m.health, 0);
  assert.equal(validateMeta({ player: { ...pose, y: 5000 } }).player, null);
  assert.equal(validateMeta({ player: { ...pose, pitch: 9 } }).player.pitch, 1.6);
});

// world: stone y<=h, water fills up to 32 (surface 33)
const mkWorld = (h, loaded = true) => ({ isLoaded: () => loaded, get: (x, y, z) => (y <= h(x, z) ? 1 : y <= 32 ? 10 : 0), solid: (id) => id === 1, water: (id) => id === 10 });

test('restore: a position inside terrain is lifted out', () => {
  const r = safeRestorePose({ x: 1.5, y: 20, z: 1.5 }, mkWorld(() => 50)); assert.ok(r.ready && r.moved && r.y >= 51, `y ${r.y}`);
});
test('restore: underwater stays underwater; hanging above the surface is pulled to a floating swim position', () => {
  const w = mkWorld(() => 10);
  const down = safeRestorePose({ x: 1.5, y: 20, z: 1.5, swimming: true }, w); assert.ok(down.swimming && down.y === 20 && !down.moved);
  const up = safeRestorePose({ x: 1.5, y: 32.9, z: 1.5, swimming: true }, w); assert.ok(up.swimming && up.y <= 31.6, `y ${up.y}`);
});
test('restore: saved while swimming but now dry ground -> stands on the ground; unloaded chunk -> not ready yet', () => {
  const r = safeRestorePose({ x: 1.5, y: 36, z: 1.5, swimming: true }, mkWorld(() => 34)); assert.ok(!r.swimming && r.y === 35, `y ${r.y}`);
  assert.equal(safeRestorePose(pose, mkWorld(() => 10, false)).ready, false);
});
test('restore: a walking player saved high in the air is dropped to the ground, a flying one is kept', () => {
  const w = mkWorld(() => 40);
  assert.equal(safeRestorePose({ x: 1.5, y: 70, z: 1.5 }, w).y, 41);
  assert.equal(safeRestorePose({ x: 1.5, y: 70, z: 1.5, flying: true }, w).y, 70);
});

test('world index keeps newest first, dedupes and survives garbage', () => {
  const mem = new Map(), st = { get: (k, d) => mem.get(k) ?? d, set: (k, v) => mem.set(k, v) };
  const idx = createWorldIndex(st); assert.equal(idx.last(), null);
  idx.touch({ world: 'a#1', seed: 'a' }); idx.touch({ world: 'b#1', seed: 'b' }); idx.touch({ world: 'a#1', seed: 'a' });
  assert.deepEqual(idx.list().map((w) => w.seed), ['a', 'b']); assert.equal(idx.last().seed, 'a');
  idx.remove('a#1'); assert.equal(idx.last().seed, 'b');
  mem.set('bv.worlds', '{oops'); assert.deepEqual(idx.list(), []);
});
test('checksum ignores prev/sum and changes with content', () => { assert.equal(checksum({ a: 1, sum: 'x' }), checksum({ a: 1 })); assert.notEqual(checksum({ a: 1 }), checksum({ a: 2 })); });
