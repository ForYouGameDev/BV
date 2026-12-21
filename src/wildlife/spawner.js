/**
 * Deterministic spawn plan. The world is cut into CELL x CELL squares; every square gets the same animals
 * every time for a given seed (a hash of seed + cell), so wildlife is stable and tests can check it.
 * Which animals appear depends on the biome at the cell centre and on whether it is land or deep water:
 *   land            -> species whose `biomes` include the biome
 *   deep sea water  -> sea species (ocean and coastal biomes)       deep lake/river water -> fresh-water species
 * Rarer species have a smaller weight (RARITY). Group sizes come from each species' `group` range.
 */
import { SPECIES, speciesFor, weight } from './species.js';

export const CELL = 40;
const SEA_LEVEL = 32;

export function hash3(seed, a, b) {
  let h = 2166136261 ^ seed;
  h = Math.imul(h ^ (a | 0), 16777619); h = Math.imul(h ^ ((a | 0) >>> 13), 2246822519);
  h = Math.imul(h ^ (b | 0), 3266489917); h = Math.imul(h ^ ((b | 0) >>> 11), 668265263);
  h ^= h >>> 15; return h >>> 0;
}
export const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const seedNumber = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export function pickWeighted(list, r) {
  let total = 0; for (const s of list) total += weight(s);
  let t = r * total;
  for (const s of list) { t -= weight(s); if (t <= 0) return s; }
  return list[list.length - 1];
}

/**
 * world: { loaded(x,z), col(x,z,fromY)->{top,water}, biomeAt(x,z)->id }
 * Returns null when the area is not loaded yet (try again later), [] for an empty cell, else the spawn list.
 */
export function planCell(seed, cx, cz, world, { density = 1 } = {}) {
  const rng = mulberry(hash3(seed, cx, cz));
  const x = (cx + 0.15 + rng() * 0.7) * CELL, z = (cz + 0.15 + rng() * 0.7) * CELL;
  if (!world.loaded(x, z)) return null;
  const roll = rng();
  const c = world.col(x, z, 95), biome = world.biomeAt(x, z);
  const deep = c.water && c.water - c.top >= 3.5;
  const pool = deep ? speciesFor(biome, biome === 'ocean' || biome === 'coastal' ? 'sea' : 'fresh') : (c.water || c.top < SEA_LEVEL - 1 && biome !== 'sky' ? [] : speciesFor(biome, 'land'));
  if (!pool.length) return [];
  if (roll > (deep ? 0.55 : 0.5) * density) return [];
  const sp = pickWeighted(pool, rng());
  const [lo, hi] = sp.group;
  const n = lo + Math.floor(rng() * (hi - lo + 1));
  const out = [];
  const home = { x, z };
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = i === 0 ? 0 : 1.5 + rng() * (sp.water ? 5 : 4);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!world.loaded(px, pz)) continue;
    const pc = world.col(px, pz, 95);
    let y;
    if (sp.water) { if (!pc.water || pc.water - pc.top < 3) continue; y = pc.top + 1.2 + rng() * Math.max(0.1, pc.water - pc.top - 2.4); }
    else {
      if (pc.water && !sp.swim && sp.id !== 'crocodile' && !sp.fly) continue;
      if (pc.top < 2) continue;
      y = pc.top;
    }
    const spec = { sp, x: px, y, z: pz, home, group: hash3(seed, cx, cz), leader: i === 0 };
    if (sp.fly === 'soar' || sp.fly === 'flutter' || sp.fly === 'float') spec.y = Math.max(pc.top, pc.water || 0) + (sp.id === 'skywhale' ? 22 : sp.fly === 'soar' ? 20 : 1.5);
    out.push(spec);
  }
  return out;
}

export const ALL_SPECIES = SPECIES;
