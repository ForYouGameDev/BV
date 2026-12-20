/** Deterministic terrain: a pure function of (seed, chunk coordinates). */
import { CHUNK, HEIGHT, SEA } from '../core/config.js';
import { createNoise, hash2, hashSeed } from '../core/noise.js';
import { ID } from '../blocks/registry.js';

const TREE_REACH = 2; // how far leaves extend from a trunk
const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const blockIndex = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;

export function createGenerator(seedText) {
  const seed = hashSeed(seedText);
  const { noise3, fbm2 } = createNoise(seed);

  function heightAt(x, z) {
    const continent = fbm2(x / 380, z / 380, 4);
    const hills = fbm2(x / 90 + 40, z / 90 - 40, 4);
    const range = smooth(-0.1, 0.36, fbm2(x / 320 - 90, z / 320 + 70, 3));
    const peaks = 1 - Math.abs(fbm2(x / 190 + 7, z / 190 + 3, 3));
    let h = SEA + 5 + continent * 26 + hills * 9 + range * peaks * peaks * 44;
    // Rivers follow the zero line of a low-frequency field and cut below sea level.
    const river = 1 - smooth(0.012, 0.075, Math.abs(fbm2(x / 330 + 200, z / 330 + 200, 3)));
    if (h > SEA - 3) h += (SEA - 3 - h) * river;
    return Math.max(4, Math.min(HEIGHT - 12, Math.floor(h)));
  }

  function surfaceAt(x, z, h) {
    if (h <= SEA - 4) return fbm2(x / 30, z / 30, 2) > 0.12 ? ID.clay : ID.gravel;
    if (h <= SEA + 1) return ID.sand;
    if (h >= 64 + fbm2(x / 20, z / 20, 2) * 6) return ID.snow;
    if (h >= 56 + fbm2(x / 25, z / 25, 2) * 8) return ID.stone;
    return ID.grass;
  }

  function isCave(x, y, z) {
    const a = noise3(x / 38, y / 24, z / 38);
    const b = noise3(x / 38 + 71, y / 24 + 13, z / 38 + 29);
    return a * a + b * b < 0.009;
  }

  /** Tree rooted at world column (x,z), or null. */
  function treeAt(x, z) {
    const forest = smooth(-0.05, 0.3, fbm2(x / 110 - 300, z / 110 + 300, 3));
    if (hash2(seed, x, z) > 0.003 + forest * 0.035) return null;
    const h = heightAt(x, z);
    if (surfaceAt(x, z, h) !== ID.grass || isCave(x, h, z)) return null;
    const kind = h > 46 ? 'pine' : hash2(seed ^ 99, x, z) < 0.25 ? 'birch' : 'oak';
    const trunk = 4 + Math.floor(hash2(seed ^ 7, x, z) * 3);
    return { h, kind, trunk };
  }

  /** True when a trunk or canopy could reach column (x,z). */
  function treeNear(x, z) {
    for (let dz = -TREE_REACH; dz <= TREE_REACH; dz++) {
      for (let dx = -TREE_REACH; dx <= TREE_REACH; dx++) if (treeAt(x + dx, z + dz)) return true;
    }
    return false;
  }

  function generateChunk(cx, cz) {
    const data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
    const ox = cx * CHUNK, oz = cz * CHUNK;

    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const wx = ox + x, wz = oz + z;
        const h = heightAt(wx, wz);
        const top = surfaceAt(wx, wz, h);
        const filler = top === ID.grass ? ID.dirt : top === ID.snow ? ID.stone : top;
        for (let y = 0; y <= h; y++) {
          let id = y === h ? top : y > h - 4 ? filler : ID.stone;
          if (y === 0 || (y < 3 && hash2(seed + y, wx, wz) < 0.5)) id = ID.bedrock;
          // Keep a roof under water so caves do not leave floating lakes.
          else if ((h > SEA + 1 || y < h - 6) && isCave(wx, y, wz)) id = ID.air;
          data[blockIndex(x, y, z)] = id;
        }
        for (let y = h + 1; y <= SEA; y++) data[blockIndex(x, y, z)] = ID.water;
      }
    }

    const put = (wx, y, wz, id, onlyAir) => {
      const x = wx - ox, z = wz - oz;
      if (x < 0 || z < 0 || x >= CHUNK || z >= CHUNK || y >= HEIGHT) return;
      const i = blockIndex(x, y, z);
      if (!onlyAir || data[i] === ID.air) data[i] = id;
    };

    // Trees rooted just outside the chunk are included so canopies join up.
    for (let wz = oz - TREE_REACH; wz < oz + CHUNK + TREE_REACH; wz++) {
      for (let wx = ox - TREE_REACH; wx < ox + CHUNK + TREE_REACH; wx++) {
        const tree = treeAt(wx, wz);
        if (!tree) continue;
        const { h, kind, trunk } = tree;
        const top = h + trunk;
        const log = kind === 'pine' ? ID.pine_log : kind === 'birch' ? ID.birch_log : ID.oak_log;
        for (let dy = -2; dy <= 2; dy++) {
          const r = kind === 'pine' ? (dy === 2 ? 0 : dy % 2 === 0 ? 2 : 1) : (dy <= 0 ? 2 : 1);
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
              put(wx + dx, top + dy, wz + dz, ID.leaves, true);
            }
          }
        }
        for (let y = h + 1; y <= top; y++) put(wx, y, wz, log, false);
      }
    }
    return data;
  }

  /** A dry, clear column near the origin. */
  function findSpawn() {
    for (let r = 0; r < 4000; r += 7) {
      for (let a = 0; a < 8; a++) {
        const x = Math.round(Math.cos(a * Math.PI / 4) * r), z = Math.round(Math.sin(a * Math.PI / 4) * r);
        const h = heightAt(x, z);
        if (h > SEA + 1 && h < 52 && surfaceAt(x, z, h) === ID.grass && !isCave(x, h, z)
          && !treeNear(x, z)) return { x: x + 0.5, y: h + 1.01, z: z + 0.5 };
      }
    }
    return { x: 0.5, y: HEIGHT - 2, z: 0.5 };
  }

  return { generateChunk, heightAt, findSpawn };
}
