/**
 * Deterministic terrain: a pure function of (seed, chunk coordinates). 20 biomes, blended terrain, rivers, caves,
 * crystal caverns, volcanoes, oases, floating islands, structures, trees and plants.
 *
 * Everything is derived from world coordinates (never from chunk coordinates), so a chunk generated alone looks
 * exactly like the same chunk generated with its neighbours: no cracks at borders, and the same seed always gives
 * the same world. Caves stay below the surface skin, so the ground has no accidental holes.
 */
import { oreFor } from './ores.js';
import { CHUNK, HEIGHT, SEA } from '../core/config.js';
import { createNoise, hash2, hashSeed } from '../core/noise.js';
import { ID } from '../blocks/registry.js';
import { BIOMES, BIOME_INDEX, OCEAN } from '../world/biomes/registry.js';
import { createClimate, smooth } from '../world/biomes/climate.js';
import { buildTree, TREE_REACH } from '../world/biomes/trees.js';
import { createFeatures, GARDEN_CELL, GARDEN_HALF } from '../world/biomes/features.js';

export const blockIndex = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
const NB = BIOMES.length;
const SAND = new Set([ID.sand, ID.white_sand, ID.red_sand, ID.sandstone]);
const GROUND = new Set([ID.grass, ID.grass_cherry, ID.grass_alpine, ID.grass_autumn, ID.grass_savanna, ID.grass_jungle, ID.grass_mystic,
  ID.grass_mushroom, ID.grass_swamp, ID.grass_persian, ID.grass_dragon, ID.grass_meadow, ID.dirt, ID.moss, ID.mud, ID.sand, ID.white_sand,
  ID.red_sand, ID.snow, ID.ash, ID.basalt, ID.clay, ID.gravel]);
const COLD_PLANTS = new Set(['snow_grass', 'alpine_flower', 'bluebell']);
const BIG_TREES = new Set(['jungle_giant', 'dragon_giant', 'fantasy_big', 'cherry_big']);
const BAND = [ID.canyon_a, ID.canyon_b, ID.canyon_a, ID.canyon_c, ID.canyon_d ?? ID.canyon_b, ID.canyon_a, ID.canyon_c];
const CORAL = [ID.coral_pink, ID.coral_orange, ID.coral_purple];
const key = (x, z) => x * 8388608 + z;

export function createGenerator(seedText) {
  const seed = hashSeed(seedText);
  const { noise3, fbm2 } = createNoise(seed);
  const climate = createClimate(seed);
  const IDX = BIOME_INDEX;
  const cache = new Map();

  // ------------------------------------------------------------------ columns
  function column(x, z) {
    const k = key(x, z);
    let c = cache.get(k);
    if (c) return c;
    const f = climate.fields(x, z), w = new Float64Array(NB);
    const dom = climate.blend(f, fbm2(x / 9 + 17, z / 9 - 3, 2), w);
    let sec = -1;
    for (let i = 0; i < NB; i++) if (i !== dom && (sec < 0 || w[i] > w[sec])) sec = i;
    // Where two biomes meet, the ground changes in soft patches (a few blocks wide), not block by block.
    const patch = 0.5 + 0.9 * fbm2(x / 13 + 91, z / 13 - 57, 2);
    const eff = sec >= 0 && patch < Math.min(0.45, w[sec] * 0.95) ? sec : dom;

    // Blend the terrain numbers of every biome that has weight here.
    let base = 0, hills = 0, peaks = 0, dunes = 0, mesa = 0;
    for (let i = 0; i < NB; i++) {
      const wi = w[i]; if (wi < 0.003) continue;
      const t = BIOMES[i].terrain;
      base += wi * t.base; hills += wi * t.hills; peaks += wi * t.peaks; dunes += wi * (t.dunes ?? 0); mesa += wi * (t.mesa ?? 0);
    }
    const Hn = fbm2(x / 90 + 40, z / 90 - 40, 4), Hs = fbm2(x / 33, z / 33 + 9, 2);
    const Pk = 1 - Math.abs(fbm2(x / 170 + 7, z / 170 + 3, 3)), zf = smooth(0.35, 0.85, f.z);
    let hb = base + Hn * hills + Hs * 1.4 + peaks * Pk * Pk * zf + Math.max(0, f.c) * 7;
    if (dunes > 0.05) {
      const r = Math.max(0, 1 - Math.abs(fbm2((x * 0.8 + z * 0.6) / 46, (z * 0.8 - x * 0.6) / 46, 2) * 1.8));
      hb += dunes * (r * r - 0.4);
    }
    if (mesa > 0.03) {
      const q = fbm2(x / 85 + 300, z / 85 - 100, 3) * 2.4 + 2.5, fl = Math.floor(q);
      hb += mesa * (fl + smooth(0.4, 0.6, q - fl)) * 4.5;
      hb -= mesa * (1 - smooth(0, 0.07, Math.abs(fbm2(x / 140 + 60, z / 140 + 11, 3)))) * 17;
    }
    // Persian terraces: flat squares (gardens are drawn on them), blended by the biome weight.
    const wp = w[IDX.persian];
    if (wp > 0.02) {
      const dx = Math.abs(x - (Math.floor(x / GARDEN_CELL) * GARDEN_CELL + GARDEN_CELL / 2)), dz = Math.abs(z - (Math.floor(z / GARDEN_CELL) * GARDEN_CELL + GARDEN_CELL / 2));
      const fl = 1 - smooth(GARDEN_HALF + 1, GARDEN_HALF + 7, Math.max(dx, dz));
      hb += (BIOMES[IDX.persian].terrain.base - hb) * fl * smooth(0.3, 0.9, wp);
    }
    // Oases: a bowl down to just below sea level, with palms and grass around it.
    let oasis = 0;
    const wd = w[IDX.desert];
    if (wd > 0.25) {
      const gx = Math.floor(x / 90), gz = Math.floor(z / 90);
      for (let jz = gz - 1; jz <= gz + 1; jz++) for (let jx = gx - 1; jx <= gx + 1; jx++) {
        if (hash2(seed + 21, jx, jz) > 0.45) continue;
        const ox = jx * 90 + 20 + hash2(seed + 22, jx, jz) * 50, oz = jz * 90 + 20 + hash2(seed + 23, jx, jz) * 50;
        const d = Math.hypot(x - ox, z - oz);
        if (d < 15) oasis = Math.max(oasis, 1 - d / 15);
        if (d < 11) hb += (-(base) - 1.5 - hb) * (1 - smooth(4, 11, d)) * smooth(0.25, 0.6, wd);
      }
    }
    // Rivers follow the zero line of a low-frequency field. Wet biomes fill them, dry biomes keep a dry bed.
    const river = 1 - smooth(0.012, 0.075, Math.abs(fbm2(x / 330 + 200, z / 330 + 200, 3)));
    let wet = 0;
    for (let i = 0; i < NB; i++) if (!BIOMES[i].dry) wet += w[i];
    let hLand = SEA + hb;
    if (hLand > SEA - 3) hLand += ((SEA - 3 - hLand) * wet - 3.5 * (1 - wet)) * river;

    // Volcanoes: lava rivers, lava lakes and crater lakes inside the volcanic biome.
    let lava = 0;
    const wv = w[IDX.volcanic];
    if (wv > 0.45 && hLand > SEA + 2) {
      const raw = hLand, crater = SEA + 40;
      if (raw > crater) { hLand = crater - (raw - crater) * 0.8; if (hLand < crater - 3) lava = crater - 3; }
      else if (Math.abs(fbm2(x / 70 + 500, z / 70 - 200, 3)) < 0.034) { hLand = raw - 4; lava = Math.floor(raw) - 2; }
      else if (fbm2(x / 40 + 90, z / 40 - 90, 2) < -0.42) { hLand = raw - 6; lava = Math.floor(raw) - 3; }
    }

    // Coast: the land factor fades the biome terrain out into the sea.
    const land = smooth(-0.06, 0.2, f.c);
    const hSea = Math.max(5, SEA - 2 - Math.max(0, -(f.c + 0.06)) * 95);
    let h = hSea + (hLand - hSea) * land;
    h = Math.max(4, Math.min(HEIGHT - 12, Math.floor(h)));
    if (lava && (h > lava || land < 0.6)) lava = 0;

    const freeze = BIOMES[eff].icy || BIOMES[eff].cold && f.t < 0.3 || f.t < 0.13;
    c = { h, eff, dom, sec, w, f, freeze, lava, oasis, sf: null, slope: 0 };
    cache.set(k, c);
    if (cache.size > 60000) cache.clear();
    return c;
  }

  const features = createFeatures({ seed, column, hash2, fbm2, noise3, SEA, HEIGHT });

  // ------------------------------------------------------------------ surface
  function surface(col, x, z) {
    if (col.sf) return col.sf;
    const b = BIOMES[col.eff], h = col.h;
    col.slope = Math.max(Math.abs(h - column(x + 1, z).h), Math.abs(h - column(x - 1, z).h), Math.abs(h - column(x, z + 1).h), Math.abs(h - column(x, z - 1).h));
    const n = fbm2(x / 25, z / 25, 2), slope = col.slope;
    let top, filler, deep = b.deep ? ID[b.deep] : ID.stone;
    if (h <= SEA - 4) {
      const reef = b.coral && n > 0.02 && hash2(seed + 31, x, z) < 0.8;
      top = reef ? CORAL[Math.floor(hash2(seed + 32, x >> 2, z >> 2) * 3)] : b.id === 'swamp' ? ID.mud : col.f.t < 0.25 ? ID.gravel : b.coastal ? ID.white_sand : n > 0.12 ? ID.clay : ID.sand;
      filler = ID.sand;
    } else if (h <= SEA + 1) {
      top = b.icy ? ID.snow : b.id === 'swamp' ? ID.mud : b.coastal || b.id === 'sky' ? ID.white_sand : col.f.t < 0.22 ? ID.gravel : ID.sand;
      filler = top === ID.mud ? ID.mud : ID.sand;
    } else {
      top = ID[b.top]; filler = b.filler ? ID[b.filler] : ID.dirt;
      const rock = ID[b.rockBlock ?? 'stone'];
      if (b.snowLine && h >= b.snowLine + n * 5) { top = ID.snow; filler = rock; }
      else if ((b.rockLine && h >= b.rockLine + n * 4) || (slope >= 4 && h > SEA + 3 && !b.dry && !b.coastal)) { top = rock; filler = rock; }
      else if (b.id === 'volcanic') {
        const vein = Math.abs(fbm2(x / 9 + 50, z / 9, 2));
        top = col.lava ? ID.obsidian : vein < 0.045 ? ID.magma_rock : fbm2(x / 16, z / 16, 2) > 0.12 ? ID.ash : ID.basalt;
      } else if (b.id === 'glacier') { top = n > 0.2 ? ID.blue_ice : ID.snow; filler = ID.blue_ice; }
      else if (b.id === 'canyon') { if (slope >= 2) { top = BAND[(h >> 1) % BAND.length]; filler = top; } }
      else if (b.id === 'desert' && col.oasis > 0.1 && h <= SEA + 3) { top = ID.grass_meadow; filler = ID.dirt; }
      else if (b.id === 'swamp' && h <= SEA + 2) { top = ID.mud; filler = ID.mud; }
      if (col.oasis > 0.25 && h <= SEA + 2 && !b.icy) { top = hash2(seed + 33, x, z) < 0.55 ? ID.grass_meadow : ID.sand; filler = ID.sand; }
    }
    col.sf = { top, filler, deep };
    return col.sf;
  }

  // ------------------------------------------------------------------ trees and plants
  const forest = (x, z) => smooth(-0.15, 0.4, fbm2(x / 70 - 300, z / 70 + 300, 2));
  const pickWeighted = (list, r) => { let t = 0; for (const [, wt] of list) t += wt; r *= t; for (const [k, wt] of list) { r -= wt; if (r <= 0) return k; } return list[0][0]; };

  /** The tree rooted at column (x,z) or null. Pure function of the world. */
  function treeAt(x, z) {
    const hv = hash2(seed, x, z);
    if (hv > 0.11) return null;
    const col = column(x, z), b = BIOMES[col.eff];
    if (col.h <= SEA || col.lava || col.h > HEIGHT - 34) return null;
    let kinds = b.trees.kinds, p = b.trees.density * (0.004 + 0.032 * forest(x, z));
    if (col.oasis > 0.3 && col.h > SEA) { kinds = [['palm', 1]]; p = 0.1 * col.oasis; }
    if (!kinds.length || hv >= p) return null;
    const kind = pickWeighted(kinds, hash2(seed + 7, x, z));
    const sf = surface(col, x, z);
    const sandy = SAND.has(sf.top);
    if (kind === 'palm' || kind === 'cactus' || kind === 'dead') { if (!GROUND.has(sf.top)) return null; }
    else if (!GROUND.has(sf.top) || sandy || (sf.top === ID.snow && !kind.includes('pine'))) return null;
    if (kind === 'cactus' && !sandy) return null;
    if (col.slope > 3) return null;
    const rad = BIG_TREES.has(kind) ? 5 : 2;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) if ((dx || dz) && hash2(seed, x + dx, z + dz) < hv) return null;
    if (features.gardenAt(x, z) || features.blocked(x, z)) return null;
    return { kind, ground: col.h };
  }

  function plantAt(x, z, col, sf) {
    const b = BIOMES[col.eff], top = sf.top;
    if (!GROUND.has(top) || col.lava || col.slope > 4) return 0;
    const cold = top === ID.snow;
    for (let k = 0; k < b.plants.length; k++) {
      const [name, density, scale] = b.plants[k];
      if (cold && !COLD_PLANTS.has(name)) continue;
      if (name === 'reed' && col.h > SEA + 2) continue;
      const patch = smooth(0.05, 0.45, noise3(x / scale + k * 17.3, k * 7.1, z / scale));
      if (hash2(seed + 977 * (k + 1), x, z) < density * patch) return ID[name];
    }
    return 0;
  }

  // ------------------------------------------------------------------ chunk
  function generateChunk(cx, cz) {
    const data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
    const ox = cx * CHUNK, oz = cz * CHUNK;
    const put = (wx, y, wz, id, onlyAir) => {
      const x = wx - ox, z = wz - oz;
      if (x < 0 || z < 0 || x >= CHUNK || z >= CHUNK || y < 1 || y >= HEIGHT) return;
      const i = blockIndex(x, y, z);
      if (!onlyAir || data[i] === ID.air) data[i] = id;
    };
    const tops = new Int16Array(CHUNK * CHUNK);

    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const wx = ox + x, wz = oz + z, col = column(wx, wz), sf = surface(col, wx, wz), h = col.h;
        const b = BIOMES[col.eff], banded = b.banded;
        const cav = features.cavernAt(wx, wz, col), shaft = cav ? features.shaftAt(wx, wz) : null;
        for (let y = 0; y <= h; y++) {
          let id = y === h ? sf.top : y > h - 4 ? sf.filler : sf.deep;
          if (banded && y < h && y > SEA - 6) id = BAND[Math.floor((y + 2 * noise3(wx / 40, 0.5, wz / 40)) / 2 + 40) % BAND.length];
          if (id === sf.deep && id === ID.stone && y >= 4 && y < h - 3) id = oreFor(seed, wx, y, wz) || id;
          if (y === 0 || (y < 3 && hash2(seed + y, wx, wz) < 0.5)) id = ID.bedrock;
          else if (y >= 4 && y <= h - (h > SEA + 1 ? 5 : 6) && isCave(wx, y, wz)) id = ID.air;
          if (cav && y >= cav.floor && y <= cav.ceiling) id = ID.air;
          else if (cav && y === cav.floor - 1 && id === sf.deep && hash2(seed + 61, wx, wz) < 0.35) id = ID.moss;
          if (shaft && cav && y >= cav.floor && y <= h) id = ID.air;
          data[blockIndex(x, y, z)] = id;
        }
        for (let y = h + 1; y <= SEA; y++) data[blockIndex(x, y, z)] = ID.water;
        if (col.freeze && h < SEA) data[blockIndex(x, SEA, z)] = ID.ice;
        for (let y = h + 1; y <= col.lava; y++) data[blockIndex(x, y, z)] = ID.lava;
        if (cav) {
          for (let y = cav.floor; y <= Math.min(cav.ceiling, features.CAVERN_WATER); y++) data[blockIndex(x, y, z)] = ID.water;
          const r = hash2(seed + 62, wx, wz);
          const dry = cav.floor > features.CAVERN_WATER;
          if (dry && r < 0.045) { const kind = [ID.crystal_blue, ID.crystal_purple, ID.crystal_teal][Math.floor(hash2(seed + 63, wx >> 1, wz >> 1) * 3)], len = 2 + Math.floor(hash2(seed + 64, wx, wz) * 4); for (let i = 0; i < len; i++) put(wx, cav.floor + i, wz, kind, true); }
          else if (r > 0.965) { const kind = [ID.crystal_teal, ID.crystal_blue, ID.crystal_purple][Math.floor(hash2(seed + 65, wx >> 1, wz >> 1) * 3)], len = 2 + Math.floor(hash2(seed + 66, wx, wz) * 3); for (let i = 0; i < len; i++) put(wx, cav.ceiling - i, wz, kind, true); }
          else if (dry && r > 0.8 && r < 0.9) put(wx, cav.floor, wz, [ID.crystal_sprout, ID.glow_flower, ID.mushroom_glow][Math.floor(hash2(seed + 67, wx, wz) * 3)], true);
          if (shaft && Math.hypot(wx - shaft.cx, wz - shaft.cz) > 1.4) put(wx, h + 1, wz, ID.crystal_sprout, true);
        }
        tops[x + z * CHUNK] = h;
        const garden = features.gardenAt(wx, wz);
        if (garden && h > SEA) features.drawGardenColumn(put, wx, wz, h, garden);
      }
    }

    features.drawIslands(put, ox, oz, CHUNK);

    // Trees rooted just outside the chunk are included so canopies join up across borders.
    for (let wz = oz - TREE_REACH; wz < oz + CHUNK + TREE_REACH; wz++) {
      for (let wx = ox - TREE_REACH; wx < ox + CHUNK + TREE_REACH; wx++) {
        const t = treeAt(wx, wz);
        if (t) buildTree(t.kind, wx, wz, t.ground, (k) => hash2(seed + 1000 + k * 131, wx, wz), put);
      }
    }
    for (const t of features.islandTrees(ox, oz, CHUNK)) {
      buildTree(t.kind, t.x, t.z, t.ground, (k) => hash2(seed + 2000 + k * 131, t.x, t.z), put);
    }

    // Plants (flowers, grass, mushrooms, ...) on the top block.
    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const wx = ox + x, wz = oz + z, col = column(wx, wz), h = col.h;
        if (features.gardenAt(wx, wz)) continue;
        if (h <= SEA) {                      // coral reefs get a few raised pillars
          const b = BIOMES[col.eff];
          if (b.coral && h > SEA - 14 && surface(col, wx, wz).top >= ID.coral_pink && surface(col, wx, wz).top <= ID.coral_purple && hash2(seed + 71, wx, wz) < 0.12) {
            for (let i = 1; i <= 1 + Math.floor(hash2(seed + 72, wx, wz) * 3); i++) put(wx, h + i, wz, surface(col, wx, wz).top, true);
          }
          continue;
        }
        const id = plantAt(wx, wz, col, surface(col, wx, wz));
        if (id) put(wx, h + 1, wz, id, true);
      }
    }

    features.drawSprings(put, ox, oz, CHUNK);
    features.drawStructures(put, ox, oz, CHUNK);
    return data;
  }

  function isCave(x, y, z) {
    const a = noise3(x / 38, y / 24, z / 38);
    const b = noise3(x / 38 + 71, y / 24 + 13, z / 38 + 29);
    return a * a + b * b < 0.009;
  }

  // ------------------------------------------------------------------ queries
  /** Biome record at a column. y (optional) detects crystal caverns underground. */
  function biomeAt(x, z, y) {
    const col = column(Math.floor(x), Math.floor(z));
    if (y !== undefined) {
      const cav = features.cavernAt(Math.floor(x), Math.floor(z), col);
      if (cav && y >= cav.floor - 2 && y <= cav.ceiling + 2) return { index: IDX.crystal, ...BIOMES[IDX.crystal] };
    }
    if (col.h < SEA - 1 && col.f.c < -0.02 && !BIOMES[col.dom].coastal) return { index: -1, ...OCEAN };
    return { index: col.dom, ...BIOMES[col.dom] };
  }
  /** Climate numbers and blend weights for the atmosphere (weights array is shared: do not modify). */
  function climateAt(x, z) {
    const col = column(Math.floor(x), Math.floor(z));
    return { index: col.dom, weights: col.w, t: col.f.t, m: col.f.m, h: col.h, ocean: col.h < SEA - 1 && col.f.c < -0.02 };
  }
  const walkable = (col, x, z) => col.h > SEA + 1 && col.h < 56 && GROUND.has(surface(col, x, z).top) && !col.lava;
  const treeNear = (x, z) => { for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (treeAt(x + dx, z + dz)) return true; return false; };
  const SPAWN_OK = new Set(['meadow', 'cherry', 'flower', 'autumn', 'highlands', 'persian', 'savanna', 'emerald']);

  /** A dry, clear column near the origin in a friendly biome. */
  function findSpawn() {
    for (let pass = 0; pass < 2; pass++) {
      for (let r = 0; r < 4000; r += 7) {
        for (let a = 0; a < 8; a++) {
          const x = Math.round(Math.cos(a * Math.PI / 4) * r), z = Math.round(Math.sin(a * Math.PI / 4) * r), col = column(x, z);
          if (!walkable(col, x, z) || (pass === 0 && !SPAWN_OK.has(BIOMES[col.dom].id)) || features.gardenAt(x, z)) continue;
          if (!treeNear(x, z) && col.slope <= 1 && !features.blocked(x, z)) return { x: x + 0.5, y: col.h + 1.01, z: z + 0.5 };
        }
      }
    }
    return { x: 0.5, y: HEIGHT - 2, z: 0.5 };
  }

  /**
   * Nearest place (spiral search from ox,oz) where biome `id` dominates. Returns a standing position or null.
   * Used by the developer panel and the tests.
   */
  function findBiome(id, ox = 0, oz = 0, maxR = 6000, step = 40) {
    const idx = BIOME_INDEX[id];
    if (idx === undefined) return null;
    for (let r = 0; r <= maxR; r += step) {
      const n = Math.max(1, Math.floor((r * 2 * Math.PI) / step));
      for (let a = 0; a < n; a++) {
        const x = Math.round(ox + Math.cos((a / n) * Math.PI * 2) * r), z = Math.round(oz + Math.sin((a / n) * Math.PI * 2) * r), col = column(x, z);
        if (id === 'crystal') {
          const cav = features.cavernAt(x, z, col);
          if (cav && cav.floor > features.CAVERN_WATER + 1) return { x: x + 0.5, y: cav.floor + 0.01, z: z + 0.5, h: col.h };
          continue;
        }
        if (col.dom !== idx || col.w[idx] < 0.7 || col.h <= SEA + 1 || col.lava) continue;
        if (id === 'sky') {
          for (const i of features.islandsNear(x - 20, z - 20, x + 20, z + 20)) { const t = features.islandTop(i, i.x, i.z); if (t) return { x: i.x + 0.5, y: t.top + 1.01, z: i.z + 0.5, h: t.top }; }
          continue;
        }
        if (id === 'volcanic' && col.slope > 2) continue;
        return { x: x + 0.5, y: col.h + 1.01, z: z + 0.5, h: col.h };
      }
    }
    return null;
  }

  /** One terrain column as the far-terrain mesher needs it: height, top block, forest cover, biome. Same data as generateChunk. */
  function farSample(x, z) {
    const col = column(x, z), sf = surface(col, x, z), b = BIOMES[col.eff];
    const cover = col.h > SEA && !col.lava && b.trees.kinds.length ? Math.min(1, b.trees.density * (0.15 + 1.1 * forest(x, z))) : 0;
    return { h: col.h, top: sf.top, lava: !!col.lava, cover, biome: b.id, trees: b.trees.kinds.length ? b.trees.kinds[0][0] : null };
  }

  return { generateChunk, farSample, heightAt: (x, z) => column(x, z).h, findSpawn, biomeAt, climateAt, findBiome, treeAt, structuresNear: features.structuresNear, column };
}
