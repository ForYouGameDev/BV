/**
 * World saves in IndexedDB.
 *
 * What is saved, per world (a world is identified by its seed):
 *   - one small record per chunk that the player changed (only the changed blocks, not the whole chunk)
 *   - one meta record: save version, player position, game clock and weather state
 * Terrain itself is never stored: the seed regenerates it, so a save is tiny and cannot drift
 * from the generator.
 *
 * Safety rules:
 *   - writes are batched and happen in ONE IndexedDB transaction, which is atomic: after a crash
 *     or a closed tab either the whole batch is there or none of it
 *   - saving only starts after the stored edits were read successfully, so an unreadable save is
 *     never overwritten with an incomplete one
 *   - records written by a NEWER game version are left alone (the world loads without them and
 *     saving is paused for that chunk) instead of being overwritten
 *   - a full disk or blocked storage keeps the changes in memory, reports once, and retries later
 *   - `adapter` is the storage backend; tests inject an in-memory one
 */
import { sealMeta, openMeta } from './session.js';
export const SAVE_VERSION = 1;
const DB_NAME = 'blockverse', DB_VERSION = 1;

/** Packs edits (Map index -> block id) into a Uint32Array: (index << 8) | id. */
export function packEdits(map) {
  const out = new Uint32Array(map.size);
  let n = 0;
  for (const [i, id] of map) out[n++] = (i << 8) | (id & 255);
  return out;
}
export function unpackEdits(arr) {
  const map = new Map();
  for (const v of arr) map.set(v >>> 8, v & 255);
  return map;
}

/** The browser backend. Every call resolves or rejects; nothing throws synchronously. */
export function createIndexedDbAdapter(factory = globalThis.indexedDB) {
  let dbPromise = null;
  const open = () => dbPromise ??= new Promise((resolve, reject) => {
    if (!factory) return reject(new Error('IndexedDB is not available'));
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'world' });
      if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: 'id' }).createIndex('world', 'world');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  return {
    async load(world) {
      const db = await open();
      const tx = db.transaction(['meta', 'chunks'], 'readonly');
      const meta = await wrap(tx.objectStore('meta').get(world));
      const chunks = await wrap(tx.objectStore('chunks').index('world').getAll(world));
      return { meta: meta ?? null, chunks };
    },
    /** Writes metas and chunk records (put) and deletions in one atomic transaction. */
    async write({ meta, put, remove }) {
      const db = await open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['meta', 'chunks'], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('save aborted'));
        if (meta) tx.objectStore('meta').put(meta);
        for (const r of put) tx.objectStore('chunks').put(r);
        for (const id of remove) tx.objectStore('chunks').delete(id);
      });
    },
    async erase(world) {
      const db = await open();
      const { chunks } = await this.load(world);
      await this.write({ meta: null, put: [], remove: chunks.map((c) => c.id) });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').delete(world);
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
      });
    },
  };
}

/**
 * Opens the save of one world. `voxels` supplies edits(key -> Map) and onEdit(fn).
 * `getMeta()` returns the extra data to store (player position, clock ...).
 */
export function createWorldSave({
  world, voxels, adapter = createIndexedDbAdapter(), getMeta = () => ({}),
  metaOptions, debounceMs = 2000, maxWaitMs = 10000, retryMs = 30000, onStatus = () => {},
  setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now(),
}) {
  const dirty = new Set();
  const lockedChunks = new Set();   // chunks stored by a newer version: never overwritten
  let lastRecord = null, recovered = false, metaDirty = false, enabled = false, timer = null, firstDirty = 0, saving = null, closed = false, failed = false, savedChunks = 0, lastSaved = 0, meta = null;
  const id = (key) => `${world}|${key}`;

  function schedule(delay) {
    if (closed || timer !== null) return;
    timer = setTimer(() => { timer = null; flush(); }, delay);
  }

  async function flush() {
    if (!enabled || closed) return false;
    if (saving) { await saving; if (!dirty.size) return true; }
    if (!dirty.size && !metaDirty) return true;
    const keys = [...dirty];
    dirty.clear(); firstDirty = 0; metaDirty = false;
    const put = [], remove = [];
    for (const key of keys) {
      if (lockedChunks.has(key)) continue;
      const edits = voxels.edits.get(key);
      if (edits && edits.size) put.push({ id: id(key), world, key, v: SAVE_VERSION, edits: packEdits(edits) });
      else remove.push(id(key));
    }
    const record = sealMeta({ world, v: SAVE_VERSION, updated: now(), ...getMeta() }, lastRecord);
    saving = adapter.write({ meta: record, put, remove }).then(() => {
      lastRecord = record;
      savedChunks += put.length; lastSaved = now();
      if (failed) { failed = false; onStatus({ ok: true }); }
      return true;
    }).catch((error) => {
      for (const k of keys) dirty.add(k);           // keep them, try again later
      metaDirty = true;
      const quota = error?.name === 'QuotaExceededError' || /quota/i.test(String(error?.message));
      if (!failed) { failed = true; onStatus({ ok: false, quota, message: quota ? 'Storage is full: new changes are kept in memory only.' : 'Could not save the world. Will retry.' }); }
      schedule(retryMs);
      return false;
    }).finally(() => { saving = null; });
    return saving;
  }

  const api = {
    /**
     * Reads the stored world. Resolves to { meta, chunks } (counts) or rejects; saving stays OFF
     * unless loading succeeded.
     */
    async load() {
      let data;
      try { data = await adapter.load(world); } catch (error) { enabled = false; throw error; }
      let loaded = 0;
      for (const rec of data.chunks) {
        if (rec.v > SAVE_VERSION) { lockedChunks.add(rec.key); continue; }   // from a newer game: leave untouched
        const edits = unpackEdits(rec.edits);
        if (edits.size) { voxels.setEdits(rec.key, edits); loaded++; }
      }
      const opened = data.meta && data.meta.v <= SAVE_VERSION ? openMeta(data.meta, metaOptions) : { meta: null, source: 'none' };
      meta = opened.meta; recovered = opened.source === 'backup';
      lastRecord = opened.source === 'current' ? data.meta : opened.source === 'backup' ? data.meta.prev : null;
      if (data.meta && data.meta.v > SAVE_VERSION) lockedChunks.add('__meta');
      enabled = true;
      voxels.onEdit((key) => {
        if (!enabled || closed) return;
        dirty.add(key);
        const t = now();
        if (!firstDirty) firstDirty = t;
        if (timer !== null) { clearTimer(timer); timer = null; }
        schedule(Math.max(0, Math.min(debounceMs, maxWaitMs - (t - firstDirty))));
      });
      return { meta, chunks: loaded, locked: lockedChunks.size };
    },
    get meta() { return meta; },
    get recovered() { return recovered; },
    /** Request a write soon (inventory change, important progress). */
    requestFlush(delay = 1500) { if (!enabled || closed) return; metaDirty = true; if (timer === null) schedule(delay); },
    markDirty(key) { if (enabled) dirty.add(key); },
    /** Ask for the player/clock record to be written at the next flush (no block changes needed). */
    touch() { if (enabled) metaDirty = true; },
    /** Saves now (used when the tab is hidden or the game quits). */
    flush,
    async close() { await flush(); closed = true; if (timer !== null) { clearTimer(timer); timer = null; } },
    async erase() { closed = true; dirty.clear(); await adapter.erase(world); },
    stats: () => ({ recovered, enabled, dirty: dirty.size, saving: Boolean(saving), failed, savedChunks, lastSaved, locked: lockedChunks.size }),
  };
  return api;
}
