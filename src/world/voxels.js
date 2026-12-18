/** Block storage with persistent-in-session edits. No rendering code. */
import { CHUNK, HEIGHT } from '../core/config.js';
import { ID } from '../blocks/registry.js';
import { blockIndex } from '../terrain/generator.js';

export const chunkKey = (cx, cz) => `${cx},${cz}`;

export function createVoxels() {
  const chunks = new Map(); // key -> Uint8Array
  const edits = new Map();  // key -> Map(index -> id), survives chunk unloading

  function locate(x, y, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    return { cx, cz, key: chunkKey(cx, cz), i: blockIndex(x - cx * CHUNK, y, z - cz * CHUNK) };
  }

  return {
    chunks,
    add(cx, cz, data) {
      const key = chunkKey(cx, cz);
      for (const [i, id] of edits.get(key) ?? []) data[i] = id;
      chunks.set(key, data);
    },
    remove(key) { chunks.delete(key); },
    isLoaded(x, z) { return chunks.has(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); },
    /** Unloaded space reads as bedrock so nothing can fall through it. */
    get(x, y, z) {
      if (y >= HEIGHT) return ID.air;
      if (y < 0) return ID.bedrock;
      const { key, i } = locate(x, y, z);
      const data = chunks.get(key);
      return data ? data[i] : ID.bedrock;
    },
    /** Returns the affected chunk keys, or null if the edit is not possible. */
    set(x, y, z, id) {
      if (y < 0 || y >= HEIGHT) return null;
      const { cx, cz, key, i } = locate(x, y, z);
      const data = chunks.get(key);
      if (!data) return null;
      data[i] = id;
      if (!edits.has(key)) edits.set(key, new Map());
      edits.get(key).set(i, id);
      // Neighbours share faces, ambient occlusion and sky light near borders.
      const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
      const xs = [0, ...(lx === 0 ? [-1] : lx === CHUNK - 1 ? [1] : [])];
      const zs = [0, ...(lz === 0 ? [-1] : lz === CHUNK - 1 ? [1] : [])];
      return xs.flatMap((dx) => zs.map((dz) => chunkKey(cx + dx, cz + dz)));
    },
  };
}
