/**
 * Save/resume helpers (pure, no DOM, testable in node).
 *
 *  - sealMeta / openMeta: the per-world meta record carries a schema version (`mv`), a checksum (`sum`) and the PREVIOUS
 *    valid record (`prev`), written in the same atomic IndexedDB transaction. A damaged or half-written current record
 *    falls back to the previous checkpoint instead of losing the session. Older formats are migrated.
 *  - validateMeta: every field is checked and clamped; a bad part is dropped, never trusted.
 *  - safeRestorePose: after loading, never put the player inside terrain; underwater/swimming positions stay in the water.
 *  - createWorldIndex: the list of saved worlds (last played first) used by the CONTINUE button.
 */
export const META_VERSION = 2;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
export function checksum(obj) {      // FNV-1a over stable JSON
  const s = JSON.stringify(obj, (k, v) => (k === 'sum' || k === 'prev' ? undefined : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Builds the record to write; `prevRecord` is the last record known to be valid (or null). */
export function sealMeta(payload, prevRecord = null) {
  const rec = { ...payload, mv: META_VERSION };
  if (prevRecord) { const { prev, ...keep } = prevRecord; rec.prev = keep; }
  rec.sum = checksum(rec);
  return rec;
}

/** Cleans one record; returns null when it is unusable. Migrates older versions. */
export function validateMeta(rec, { maxHotbar = 9, validBlock = (id) => Number.isInteger(id) && id > 0 && id < 256 } = {}) {
  if (!rec || typeof rec !== 'object') return null;
  const mv = rec.mv ?? 1;
  if (mv > META_VERSION) return null;                                   // written by a newer game: do not interpret
  if (rec.sum !== undefined && rec.sum !== checksum(rec)) return null;  // corrupted or interrupted
  const out = { ...rec, mv: META_VERSION };
  delete out.prev; delete out.sum;
  const p = rec.player;
  out.player = p && [p.x, p.y, p.z, p.yaw, p.pitch].every(finite) && p.y > -64 && p.y < 400 && Math.abs(p.x) < 1e7 && Math.abs(p.z) < 1e7
    ? { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: Math.max(-1.6, Math.min(1.6, p.pitch)), swimming: Boolean(p.swimming), flying: Boolean(p.flying), crouching: Boolean(p.crouching), view: ['first', 'third', 'front'].includes(p.view) ? p.view : null }
    : null;
  const inv = rec.inventory;                                            // v2: hotbar slots + selected slot
  out.inventory = inv && Array.isArray(inv.slots) && inv.slots.length === maxHotbar && inv.slots.every(validBlock)
    ? { slots: inv.slots.slice(), selected: Number.isInteger(inv.selected) ? Math.max(0, Math.min(maxHotbar - 1, inv.selected)) : 0 }
    : null;
  out.mode = rec.mode === 'survival' ? 'survival' : 'creative';
  out.health = finite(rec.health) ? Math.max(0, Math.min(1000, rec.health)) : null;
  out.survival = rec.survival && typeof rec.survival === 'object' && !Array.isArray(rec.survival) ? rec.survival : null;   // validated again by survival.load
  if (rec.env !== undefined && (rec.env === null || typeof rec.env !== 'object')) out.env = null;
  if (typeof rec.seed !== 'string') delete out.seed;
  return out;
}

/** Picks the current record if valid, otherwise the backup. -> { meta, source: 'current'|'backup'|'none'|'newer' } */
export function openMeta(rec, opts) {
  if (!rec) return { meta: null, source: 'none' };
  if ((rec.mv ?? 1) > META_VERSION) return { meta: null, source: 'newer' };
  const cur = validateMeta(rec, opts);
  if (cur) return { meta: cur, source: 'current' };
  const bak = rec.prev ? validateMeta(rec.prev, opts) : null;
  return bak ? { meta: bak, source: 'backup' } : { meta: null, source: 'none' };
}

/**
 * Moves a restored pose out of terrain. `world`: { get(x,y,z)->id, isLoaded(x,z), solid(id), water(id) } (water id = liquid).
 * Returns { x, y, z, swimming, moved, ready }. ready=false: the chunk is not loaded yet, try again later.
 */
export function safeRestorePose(pose, world, { height = 1.8, surfaceY = 33 } = {}) {
  const { x, z } = pose; let y = pose.y;
  if (!world.isLoaded(x, z)) return { x, y, z, swimming: Boolean(pose.swimming), moved: false, ready: false };
  const bx = Math.floor(x), bz = Math.floor(z);
  const blocked = (yy) => { for (let k = 0; k < 2; k++) if (world.solid(world.get(bx, Math.floor(yy) + k, bz))) return true; return false; };
  let moved = false, guard = 0;
  while (blocked(y) && guard++ < 120) { y = Math.floor(y) + 1; moved = true; }          // dig out: go up to the first free space
  if (blocked(y)) { y = 120; moved = true; }
  let swimming = false;
  const feet = world.get(bx, Math.floor(y), bz), head = world.get(bx, Math.floor(y + height * 0.9), bz);
  if (world.water(feet) || world.water(head)) {
    swimming = true;
    let top = Math.floor(y); while (top < 120 && world.water(world.get(bx, top + 1, bz))) top++;
    const surface = top + 1;                                                              // water surface level above this column
    if (y + height * 0.9 > surface + 0.6) { y = surface - 1.45; moved = true; }          // never hang above the surface
  } else if (pose.swimming) {
    // saved while swimming but the spot is dry now: stand on the ground below
    let g = Math.floor(y); while (g > 0 && !world.solid(world.get(bx, g - 1, bz))) g--;
    y = g; moved = true;
  } else {
    // saved in the air (fall/fly): keep flying positions, but never beyond 4 m above ground when walking
    let g = Math.floor(y); while (g > 0 && !world.solid(world.get(bx, g - 1, bz)) && !world.water(world.get(bx, g - 1, bz))) g--;
    if (!pose.flying && y - g > 4) { y = g; moved = true; }
  }
  return { x, y, z, swimming, moved, ready: true };
}

/** Saved worlds, newest first, kept in a small key/value store (localStorage). */
export function createWorldIndex(storage, key = 'bv.worlds') {
  const read = () => { try { const a = JSON.parse(storage.get(key, '[]')); return Array.isArray(a) ? a.filter((w) => w && typeof w.world === 'string' && typeof w.seed === 'string') : []; } catch { return []; } };
  return {
    list: read,
    last: () => read()[0] ?? null,
    touch(entry) { const rest = read().filter((w) => w.world !== entry.world); storage.set(key, JSON.stringify([{ ...entry, updated: Date.now() }, ...rest].slice(0, 12))); },
    remove(world) { storage.set(key, JSON.stringify(read().filter((w) => w.world !== world))); },
  };
}
