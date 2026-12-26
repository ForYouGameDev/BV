import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldSave, packEdits, unpackEdits, SAVE_VERSION } from '../src/storage/saves.js';
import { createVoxels } from '../src/world/voxels.js';

/** In-memory stand-in for IndexedDB; `failNext` makes the next write fail. */
function fakeAdapter() {
  const metas = new Map(), chunks = new Map();
  const a = {
    metas, chunks, writes: 0, failNext: null, failLoad: false,
    async load(world) {
      if (a.failLoad) throw new Error('read failed');
      return { meta: metas.get(world) ?? null, chunks: [...chunks.values()].filter((c) => c.world === world) };
    },
    async write({ meta, put, remove }) {
      if (a.failNext) { const e = a.failNext; a.failNext = null; throw e; }
      a.writes++;
      if (meta) metas.set(meta.world, meta);
      for (const r of put) chunks.set(r.id, r);
      for (const id of remove) chunks.delete(id);
    },
    async erase(world) { for (const [k, c] of chunks) if (c.world === world) chunks.delete(k); metas.delete(world); },
  };
  return a;
}
// Manual timers so tests control time.
function clock() {
  let t = 0, id = 0; const q = new Map();
  return {
    now: () => t, setTimer: (fn, ms) => { q.set(++id, [t + ms, fn]); return id; }, clearTimer: (i) => q.delete(i),
    advance(ms) { t += ms; for (const [i, [at, fn]] of [...q]) if (at <= t) { q.delete(i); fn(); } },
  };
}
const chunk = () => new Uint8Array(16 * 16 * 96);
const tick = () => new Promise((r) => setImmediate(r));

test('edits pack and unpack exactly', () => {
  const m = new Map([[0, 3], [24575, 255], [1234, 7]]);
  assert.deepEqual([...unpackEdits(packEdits(m))].sort(), [...m].sort());
});

test('edits are batched, saved once, and restored into a new session', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels();
  voxels.add(0, 0, chunk()); voxels.add(1, 0, chunk());
  const save = createWorldSave({ world: 'w', voxels, adapter, getMeta: () => ({ player: { x: 5, y: 40, z: 1, yaw: 0, pitch: 0 } }), ...c });
  await save.load();
  voxels.set(1, 5, 1, 4); voxels.set(2, 5, 1, 5); voxels.set(17, 5, 1, 6);
  assert.equal(adapter.writes, 0, 'not written immediately');
  c.advance(2100); await tick();
  assert.equal(adapter.writes, 1, 'one batch');
  assert.equal(adapter.chunks.size, 2);
  assert.equal(adapter.metas.get('w').player.x, 5);
  assert.equal(adapter.metas.get('w').v, SAVE_VERSION);

  const voxels2 = createVoxels();
  const save2 = createWorldSave({ world: 'w', voxels: voxels2, adapter, ...clock() });
  const info = await save2.load();
  assert.equal(info.chunks, 2); assert.equal(info.meta.player.x, 5);
  const data = chunk(); voxels2.add(0, 0, data);
  assert.equal(voxels2.get(1, 5, 1), 4); assert.equal(voxels2.get(2, 5, 1), 5);
});

test('a change that is reverted removes the stored record; other worlds are untouched', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels();
  adapter.chunks.set('other|0,0', { id: 'other|0,0', world: 'other', key: '0,0', v: 1, edits: packEdits(new Map([[1, 1]])) });
  voxels.add(0, 0, chunk());
  const save = createWorldSave({ world: 'w', voxels, adapter, ...c });
  await save.load();
  voxels.set(1, 5, 1, 4); c.advance(2100); await tick();
  assert.ok(adapter.chunks.has('w|0,0'));
  voxels.edits.get('0,0').clear(); save.markDirty('0,0'); await save.flush();
  assert.ok(!adapter.chunks.has('w|0,0'));
  assert.ok(adapter.chunks.has('other|0,0'));
});

test('an unreadable save disables saving instead of overwriting it', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels();
  voxels.add(0, 0, chunk()); adapter.failLoad = true;
  const save = createWorldSave({ world: 'w', voxels, adapter, ...c });
  await assert.rejects(save.load());
  voxels.set(1, 5, 1, 4); c.advance(5000); await tick(); await save.flush();
  assert.equal(adapter.writes, 0);
  assert.equal(save.stats().enabled, false);
});

test('records from a newer game version are never overwritten', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels();
  adapter.chunks.set('w|0,0', { id: 'w|0,0', world: 'w', key: '0,0', v: SAVE_VERSION + 1, edits: new Uint32Array([1]) });
  voxels.add(0, 0, chunk());
  const save = createWorldSave({ world: 'w', voxels, adapter, ...c });
  const info = await save.load();
  assert.equal(info.locked, 1);
  voxels.set(1, 5, 1, 4); await save.flush();
  assert.equal(adapter.chunks.get('w|0,0').v, SAVE_VERSION + 1);
});

test('a full disk is reported once, keeps the edits and retries', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels(), status = [];
  voxels.add(0, 0, chunk());
  const save = createWorldSave({ world: 'w', voxels, adapter, onStatus: (s) => status.push(s), ...c });
  await save.load();
  const quota = new Error('full'); quota.name = 'QuotaExceededError';
  adapter.failNext = quota;
  voxels.set(1, 5, 1, 4); c.advance(2100); await tick(); await tick();
  assert.equal(status.length, 1); assert.equal(status[0].quota, true);
  assert.equal(save.stats().dirty, 1, 'still waiting to be saved');
  adapter.failNext = quota; c.advance(31000); await tick(); await tick();
  assert.equal(status.length, 1, 'no repeated warning');
  c.advance(31000); await tick(); await tick();
  assert.equal(adapter.chunks.size, 1, 'saved once space was available');
  assert.equal(status.at(-1).ok, true);
});

test('constant editing still saves within the max wait', async () => {
  const adapter = fakeAdapter(), c = clock(), voxels = createVoxels();
  voxels.add(0, 0, chunk());
  const save = createWorldSave({ world: 'w', voxels, adapter, ...c });
  await save.load();
  for (let i = 0; i < 30; i++) { voxels.set(i % 16, 5, 1, 4); c.advance(500); }
  await tick();
  assert.ok(adapter.writes >= 1, 'saved while the player kept building');
});
