/** Block storage with persistent-in-session edits. No rendering code. */
import { CHUNK, HEIGHT } from '../core/config.js';
import { ID } from '../blocks/registry.js';
import { blockIndex } from '../terrain/generator.js';

export const chunkKey = (cx, cz) => `${cx},${cz}`;

export function createVoxels() {
  const chunks = new Map(); // key -> Uint8Array
  const edits = new Map();  // key -> Map(index -> id), survives chunk unloading
  const listeners = new Set();
  // The player and the AI read blocks thousands of times a frame, nearly always in the same
  // chunk, so remember the last chunk looked up instead of building a string key every time.
  let lastCx = NaN, lastCz = NaN, lastData = null;

  return {
    chunks,
    edits,
    add(cx, cz, data) {
      const key = chunkKey(cx, cz);
      for (const [i, id] of edits.get(key) ?? []) data[i] = id;
      chunks.set(key, data);
      lastData = null; lastCx = NaN;
    },
    remove(key) { chunks.delete(key); lastData = null; lastCx = NaN; },
    isLoaded(x, z) { return chunks.has(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); },
    /** Unloaded space reads as bedrock so nothing can fall through it. */
    get(x, y, z) {
      if (y >= HEIGHT) return ID.air;
      if (y < 0) return ID.bedrock;
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      let data;
      if (cx === lastCx && cz === lastCz && lastData) data = lastData;
      else {
        data = chunks.get(chunkKey(cx, cz));
        if (!data) return ID.bedrock;
        lastCx = cx; lastCz = cz; lastData = data;
      }
      return data[blockIndex(x - cx * CHUNK, y, z - cz * CHUNK)];
    },
    /** Returns the affected chunk keys (the edited chunk first), or null if the edit is not possible. */
    set(x, y, z, id) {
      if (y < 0 || y >= HEIGHT) return null;
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = chunkKey(cx, cz);
      const data = chunks.get(key);
      if (!data) return null;
      const i = blockIndex(x - cx * CHUNK, y, z - cz * CHUNK);
      data[i] = id;
      if (!edits.has(key)) edits.set(key, new Map());
      edits.get(key).set(i, id);
      for (const fn of listeners) fn(key);
      // Neighbours share faces, ambient occlusion and sky light near borders.
      const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
      const xs = [0, ...(lx === 0 ? [-1] : lx === CHUNK - 1 ? [1] : [])];
      const zs = [0, ...(lz === 0 ? [-1] : lz === CHUNK - 1 ? [1] : [])];
      return xs.flatMap((dx) => zs.map((dz) => chunkKey(cx + dx, cz + dz)));
    },
    /** Replaces the stored edits of one chunk (used when a saved world is loaded). */
    setEdits(key, map) { edits.set(key, map); },
    /** Called with the chunk key after every player edit (the save system listens here). */
    onEdit(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    clear() { chunks.clear(); edits.clear(); lastData = null; lastCx = NaN; },
  };
}
