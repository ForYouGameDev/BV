/**
 * Larger world features that are not plain terrain: structures (shrines, cabins, ruins, temples, arches, nests,
 * castles, shipwrecks), Persian garden layouts, floating islands, crystal caverns and waterfall / lavafall springs.
 *
 * Every feature is chosen from a hash of its grid cell and the climate at its centre, so it is a pure function of
 * (seed, position): two chunks that both overlap a feature draw the same blocks, and nothing is stored.
 * Drawing uses put(wx, y, wz, id, onlyAir), which ignores positions outside the chunk being generated.
 */
import { ID } from '../../blocks/registry.js';
import { BIOMES, BIOME_INDEX } from './registry.js';

export const CELL = 40;           // structure grid
export const STRUCT_REACH = 12;   // no structure extends further than this from its centre
export const GARDEN_CELL = 44, GARDEN_HALF = 16;
const SKY_CELL = 52;
const key = (a, b) => a * 65536 + b;

export function createFeatures({ seed, column, hash2, fbm2, noise3, SEA, HEIGHT }) {
  const rnd = (salt, a, b) => hash2(seed + salt, a, b);

  // ---------------------------------------------------------------- structures
  const structCache = new Map();
  const flat = (x, z, r, limit) => {
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]]) { const h = column(x + dx, z + dz).h; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    return hi - lo <= limit;
  };

  function structureAt(gx, gz) {
    const k = key(gx + 32768, gz + 32768);
    if (structCache.has(k)) return structCache.get(k);
    let res = null;
    if (rnd(301, gx, gz) < 0.5) {
      const x = gx * CELL + 12 + Math.floor(rnd(302, gx, gz) * 16), z = gz * CELL + 12 + Math.floor(rnd(303, gx, gz) * 16);
      const col = column(x, z);
      const types = BIOMES[col.eff].structures.filter((t) => t !== 'pavilion');
      if (types.length && !gardenAt(x, z)) {
        const type = types[Math.floor(rnd(304, gx, gz) * types.length)];
        const wet = type === 'shipwreck';
        const ok = wet ? col.h < SEA - 3 && col.h > SEA - 14 : col.h > SEA + 1 && !col.lava && flat(x, z, type === 'castle' ? 7 : 4, type === 'castle' ? 5 : 3);
        if (ok) res = { type, x, z, y: col.h, r: (hash2(seed + 305, x, z)), reach: type === 'castle' ? 11 : 8 };
      }
    }
    structCache.set(k, res);
    if (structCache.size > 4000) structCache.clear();
    return res;
  }
  /** Structures whose reach touches the square [x0,x1] x [z0,z1]. */
  function structuresNear(x0, z0, x1, z1) {
    const out = [];
    for (let gz = Math.floor((z0 - STRUCT_REACH) / CELL); gz <= Math.floor((z1 + STRUCT_REACH) / CELL); gz++) {
      for (let gx = Math.floor((x0 - STRUCT_REACH) / CELL); gx <= Math.floor((x1 + STRUCT_REACH) / CELL); gx++) {
        const s = structureAt(gx, gz); if (s) out.push(s);
      }
    }
    return out;
  }
  const blocked = (x, z) => {
    for (const s of structuresNear(x, z, x, z)) if (Math.abs(x - s.x) <= s.reach && Math.abs(z - s.z) <= s.reach) return true;
    return false;
  };

  function foundation(put, s, half, id = ID.cobblestone) {
    for (let dz = -half; dz <= half; dz++) for (let dx = -half; dx <= half; dx++) {
      const h = column(s.x + dx, s.z + dz).h;
      for (let y = h; y <= s.y; y++) put(s.x + dx, y, s.z + dz, y === s.y ? id : ID.dirt, false);
    }
  }
  const clearBox = (put, s, half, height) => {
    for (let dz = -half; dz <= half; dz++) for (let dx = -half; dx <= half; dx++) for (let y = 1; y <= height; y++) put(s.x + dx, s.y + y, s.z + dz, ID.air, false);
  };

  const DRAW = {
    shrine(put, s) {
      foundation(put, s, 4); clearBox(put, s, 4, 8);
      const B = (x, y, z, id) => put(s.x + x, s.y + y, s.z + z, id, false);
      for (const sx of [-3, 3]) for (let y = 1; y <= 5; y++) B(sx, y, 3, ID.cherry_log);
      for (let x = -4; x <= 4; x++) { B(x, 5, 3, ID.cherry_log); B(x, 6, 3, ID.oak_planks); if (Math.abs(x) <= 3) B(x, 4, 3, ID.bricks); }
      for (const [x, z] of [[-1, -2], [1, -2], [-1, 0], [1, 0]]) for (let y = 1; y <= 3; y++) B(x, y, z, ID.cherry_log);
      for (let x = -2; x <= 2; x++) for (let z = -3; z <= 1; z++) B(x, 4, z, ID.oak_planks);
      for (let x = -1; x <= 1; x++) { B(x, 5, -1, ID.cherry_leaves); B(x, 1, -1, ID.oak_planks); }
      B(0, 2, -2, ID.glass);
    },
    garden_hidden(put, s) {
      clearBox(put, s, 5, 3);
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
        const edge = Math.max(Math.abs(dx), Math.abs(dz)) === 4, h = column(s.x + dx, s.z + dz).h;
        if (edge && !(dz === 4 && Math.abs(dx) <= 1)) { for (let y = h + 1; y <= h + 2; y++) put(s.x + dx, y, s.z + dz, ID.cherry_leaves, false); continue; }
        if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) { put(s.x + dx, h, s.z + dz, ID.water, false); continue; }
        const f = [ID.cherry_flower, ID.tulip, ID.daisy, ID.rose, ID.lily][(Math.abs(dx * 3 + dz * 5)) % 5];
        put(s.x + dx, h + 1, s.z + dz, f, true);
      }
    },
    cabin(put, s) {
      foundation(put, s, 3, ID.oak_planks); clearBox(put, s, 3, 7);
      const B = (x, y, z, id) => put(s.x + x, s.y + y, s.z + z, id, false);
      for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
        const edge = Math.max(Math.abs(x), Math.abs(z)) === 3, corner = Math.abs(x) === 3 && Math.abs(z) === 3;
        for (let y = 1; y <= 3; y++) {
          if (!edge) continue;
          let id = corner ? ID.oak_log : ID.oak_planks;
          if (z === 3 && x === 0 && y <= 2) id = ID.air;
          else if (y === 2 && (Math.abs(x) === 3 && z === 0 || Math.abs(z) === 3 && Math.abs(x) === 1)) id = ID.glass;
          B(x, y, z, id);
        }
        for (let k = 0; k < 4; k++) if (Math.max(Math.abs(x), Math.abs(z)) <= 3 - k) B(x, 4 + k, z, k === 3 ? ID.oak_log : ID.bricks);
      }
    },
    ruin(put, s) {
      foundation(put, s, 4, ID.cobblestone);
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
        const edge = Math.max(Math.abs(dx), Math.abs(dz)) === 4, pillar = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        const h = column(s.x + dx, s.z + dz).h;
        if (!edge && !pillar) { if (hash2(seed + 311, s.x + dx, s.z + dz) < 0.25) put(s.x + dx, s.y, s.z + dz, ID.moss, false); continue; }
        const height = Math.floor(hash2(seed + 312, s.x + dx, s.z + dz) * (pillar ? 6 : 4));
        for (let y = 1; y <= height; y++) put(s.x + dx, s.y + y, s.z + dz, hash2(seed + 313, s.x + dx + y, s.z + dz) < 0.3 ? ID.moss : ID.cobblestone, false);
        void h;
      }
    },
    temple(put, s) {
      foundation(put, s, 6, ID.sandstone); clearBox(put, s, 6, 12);
      const B = (x, y, z, id) => put(s.x + x, s.y + y, s.z + z, id, false);
      for (let k = 0; k < 5; k++) for (let x = -6 + k; x <= 6 - k; x++) for (let z = -6 + k; z <= 6 - k; z++) {
        const shell = Math.abs(x) === 6 - k || Math.abs(z) === 6 - k;
        if (shell || k === 4) B(x, 1 + k, z, k % 2 ? ID.sandstone : ID.red_sandstone);
      }
      for (let x = -1; x <= 1; x++) for (let y = 1; y <= 3; y++) for (let z = -6; z <= 0; z++) B(x, y, z, ID.air);
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 1; y <= 3; y++) B(x, y, z, ID.air);
      B(0, 1, 0, ID.tile_blue);
      B(0, 5, 0, ID.crystal_teal);
    },
    arch(put, s) {
      const r = s.r;
      const w = 5 + Math.floor(r * 3), hgt = 9 + Math.floor(r * 4);
      for (const side of [-1, 1]) for (let dz = -1; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) {
        const x = s.x + side * w + dx * side;
        const h = column(x, s.z + dz).h;
        for (let y = h; y <= s.y + hgt; y++) put(x, y, s.z + dz, [ID.canyon_a, ID.canyon_b, ID.canyon_c][(y >> 1) % 3], false);
      }
      for (let dx = -w; dx <= w; dx++) {
        const lift = Math.round(Math.sqrt(Math.max(0, 1 - (dx / w) ** 2)) * 3);
        for (let dz = -1; dz <= 1; dz++) for (let t = 0; t < 2; t++) put(s.x + dx, s.y + hgt + lift - t, s.z + dz, [ID.canyon_a, ID.canyon_b, ID.canyon_c][(dx + 9) % 3], false);
      }
    },
    nest(put, s) {
      clearBox(put, s, 5, 4);
      for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
        const d = Math.hypot(dx, dz), h = column(s.x + dx, s.z + dz).h;
        if (d <= 4.2) { for (let y = h; y <= s.y; y++) put(s.x + dx, y, s.z + dz, y === s.y ? ID.hay : ID.dirt, false); }
        else if (d <= 5.2 && hash2(seed + 321, s.x + dx, s.z + dz) < 0.85) {
          for (let y = h; y <= s.y + 1 + (hash2(seed + 322, s.x + dx, s.z + dz) < 0.5 ? 1 : 0); y++) put(s.x + dx, y, s.z + dz, ID.dragon_stone, false);
        }
      }
      const eggs = 1 + Math.floor(s.r * 3);
      for (let i = 0; i < eggs; i++) put(s.x + (i % 2 ? 1 : -1) * (i > 1 ? 2 : 1), s.y + 1, s.z + (i > 1 ? 1 : 0), ID.dragon_egg, false);
    },
    castle(put, s) {
      foundation(put, s, 9, ID.dragon_stone); clearBox(put, s, 9, 14);
      for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dz)) === 8, tower = Math.abs(dx) >= 6 && Math.abs(dz) >= 6 && Math.max(Math.abs(dx), Math.abs(dz)) <= 8 && (Math.abs(dx) === 6 || Math.abs(dz) === 6 || Math.abs(dx) === 8 || Math.abs(dz) === 8);
        const keep = Math.max(Math.abs(dx), Math.abs(dz)) === 3;
        const rr = hash2(seed + 331, s.x + dx, s.z + dz);
        if (tower) for (let y = 1; y <= 8 + Math.floor(rr * 5); y++) put(s.x + dx, s.y + y, s.z + dz, rr < 0.2 ? ID.moss : ID.cobblestone, false);
        else if (ring && !(Math.abs(dx) <= 1 || Math.abs(dz) <= 1)) for (let y = 1; y <= 2 + Math.floor(rr * 4); y++) put(s.x + dx, s.y + y, s.z + dz, rr < 0.25 ? ID.moss : ID.dragon_stone, false);
        else if (keep && rr > 0.18) for (let y = 1; y <= 4 + Math.floor(rr * 5); y++) put(s.x + dx, s.y + y, s.z + dz, ID.cobblestone, false);
      }
      put(s.x, s.y + 1, s.z, ID.crystal_purple, false);
    },
    shipwreck(put, s) {
      const B = (x, y, z, id) => put(s.x + x, s.y + y, s.z + z, id, false);
      for (let dx = -6; dx <= 6; dx++) {
        const half = Math.max(0, 2 - Math.floor(Math.abs(dx) / 3));
        for (let dz = -half; dz <= half; dz++) {
          B(dx, 1, dz, ID.oak_planks);
          if (Math.abs(dz) === half && hash2(seed + 341, s.x + dx, s.z) < 0.8) { B(dx, 2, dz, ID.oak_planks); if (dx % 2 === 0) B(dx, 3, dz, ID.oak_log); }
        }
      }
      for (let y = 2; y <= 6; y++) B(0, y, 0, ID.oak_log);
    },
  };

  /** Draws every structure that overlaps the chunk. */
  function drawStructures(put, ox, oz, size) {
    for (const s of structuresNear(ox, oz, ox + size - 1, oz + size - 1)) {
      if (Math.abs(s.x - (ox + size / 2)) > size / 2 + s.reach || Math.abs(s.z - (oz + size / 2)) > size / 2 + s.reach) continue;
      DRAW[s.type](put, s);
    }
  }

  // ---------------------------------------------------------------- Persian gardens
  const PERSIAN = BIOME_INDEX.persian;
  const gardenCache = new Map();
  function gardenCell(gx, gz) {
    const k = key(gx + 32768, gz + 32768);
    if (gardenCache.has(k)) return gardenCache.get(k);
    const x = gx * GARDEN_CELL + GARDEN_CELL / 2, z = gz * GARDEN_CELL + GARDEN_CELL / 2;
    let res = null;
    const c = column(x, z);
    if (c.w[PERSIAN] > 0.9 && c.h > SEA + 1 && !c.lava) {
      let ok = true;
      for (const [dx, dz] of [[-GARDEN_HALF, -GARDEN_HALF], [GARDEN_HALF, -GARDEN_HALF], [-GARDEN_HALF, GARDEN_HALF], [GARDEN_HALF, GARDEN_HALF]]) if (column(x + dx, z + dz).w[PERSIAN] < 0.75) ok = false;
      if (ok) res = { x, z, y: c.h };
    }
    gardenCache.set(k, res);
    if (gardenCache.size > 2000) gardenCache.clear();
    return res;
  }
  /** The garden whose square contains (x,z), with local offsets, or null. */
  function gardenAt(x, z) {
    const gx = Math.floor(x / GARDEN_CELL), gz = Math.floor(z / GARDEN_CELL), g = gardenCell(gx, gz);
    if (!g) return null;
    const dx = x - g.x, dz = z - g.z;
    return Math.abs(dx) <= GARDEN_HALF && Math.abs(dz) <= GARDEN_HALF ? { g, dx, dz } : null;
  }
  /** Flatten target for terrain near a garden: the garden's own level. */
  function gardenLevel(x, z) {
    const g = gardenCell(Math.floor(x / GARDEN_CELL), Math.floor(z / GARDEN_CELL));
    return g;
  }

  /** Writes one garden column. ground = top block y. Symmetrical: channels, central pool, flowerbeds, pavilions, cypress. */
  function drawGardenColumn(put, x, z, ground, hit) {
    const { dx, dz } = hit, ax = Math.abs(dx), az = Math.abs(dz), m = Math.max(ax, az);
    const set = (y, id) => put(x, y, z, id, false);
    const clearAbove = (n) => { for (let y = ground + 1; y <= ground + n; y++) set(y, ID.air); };
    clearAbove(7);
    const channel = (ax <= 1 || az <= 1);
    if (m === GARDEN_HALF) {                              // outer wall with four gates
      if (!(ax <= 1 || az <= 1)) { set(ground, ID.marble); set(ground + 1, ID.marble); if ((ax + az) % 4 === 0) set(ground + 2, ID.tile_turquoise); }
      else { set(ground, ID.marble); }
      return;
    }
    if (ax <= 5 && az <= 5) {                            // central reflective pool with fountain
      if (m === 5) { set(ground, ID.marble); return; }
      set(ground - 1, ID.tile_turquoise); set(ground, ID.water);
      if (ax <= 1 && az <= 1) { for (let y = ground; y <= ground + 3; y++) set(y, ID.marble); if (ax === 0 && az === 0) set(ground + 4, ID.water); }
      return;
    }
    if (channel) {                                         // turquoise water channels along both axes
      if (ax <= 0 || az <= 0) { set(ground - 1, ID.tile_turquoise); set(ground, ID.water); }
      else set(ground, ID.tile_blue);
      return;
    }
    if (ax === 2 || az === 2) { set(ground, ID.marble); return; }  // stone edge of the channel
    // quadrant: pavilion at its centre, flowerbeds elsewhere
    const qx = ax - 10, qz = az - 10;
    if (Math.abs(qx) <= 2 && Math.abs(qz) <= 2) {
      set(ground, ID.marble);
      if (Math.abs(qx) === 2 && Math.abs(qz) === 2) for (let y = 1; y <= 4; y++) set(ground + y, ID.marble);
      if (Math.abs(qx) <= 2 && Math.abs(qz) <= 2) set(ground + 5, ID.tile_blue);
      return;
    }
    if (ax % 4 === 0 || az % 4 === 0) { set(ground, ID.marble); if (ax === 12 && az === 12) { for (let y = 1; y <= 12; y++) set(ground + y, y > 2 ? ID.cypress_leaves : ID.pine_log); } return; }
    set(ground, ID.grass_persian);
    const kind = [ID.rose, ID.tulip, ID.lily, ID.lavender, ID.rose, ID.daisy][(ax + az * 2) % 6];
    if (hash2(seed + 351, x, z) < 0.8) set(ground + 1, kind);
  }

  // ---------------------------------------------------------------- floating islands
  const SKY = BIOME_INDEX.sky;
  const isleCache = new Map();
  function islandOf(gx, gz) {
    const k = key(gx + 32768, gz + 32768);
    if (isleCache.has(k)) return isleCache.get(k);
    let res = null;
    if (rnd(401, gx, gz) < 0.62) {
      const x = gx * SKY_CELL + 14 + Math.floor(rnd(402, gx, gz) * 24), z = gz * SKY_CELL + 14 + Math.floor(rnd(403, gx, gz) * 24);
      if (column(x, z).w[SKY] > 0.5) {
        const rx = 8 + Math.floor(rnd(404, gx, gz) * 9), rz = 8 + Math.floor(rnd(405, gx, gz) * 9);
        res = { x, z, rx, rz, top: 64 + Math.floor(rnd(406, gx, gz) * 14), depth: 8 + Math.floor(rnd(407, gx, gz) * 10), a: rnd(408, gx, gz) * Math.PI * 2, s: rnd(409, gx, gz) };
      }
    }
    isleCache.set(k, res);
    if (isleCache.size > 2000) isleCache.clear();
    return res;
  }
  function islandsNear(x0, z0, x1, z1) {
    const out = [];
    for (let gz = Math.floor((z0 - 20) / SKY_CELL); gz <= Math.floor((z1 + 20) / SKY_CELL); gz++) {
      for (let gx = Math.floor((x0 - 20) / SKY_CELL); gx <= Math.floor((x1 + 20) / SKY_CELL); gx++) { const i = islandOf(gx, gz); if (i) out.push(i); }
    }
    return out;
  }
  /** Top surface y of an island at (x,z) (a number) or -1. */
  function islandTop(i, x, z) {
    const dx = (x - i.x) / i.rx, dz = (z - i.z) / i.rz, e = dx * dx + dz * dz + 0.18 * noise3(x / 9, 3.1, z / 9);
    if (e >= 1) return null;
    const dome = Math.round((1 - e) * 3 + noise3(x / 7, 9.7, z / 7) * 0.8);
    return { top: i.top + dome, bottom: i.top - 2 - Math.round((1 - e) ** 1.4 * i.depth), e };
  }
  function drawIslands(put, ox, oz, size) {
    for (const i of islandsNear(ox, oz, ox + size - 1, oz + size - 1)) {
      for (let z = Math.max(oz, i.z - i.rz - 2); z <= Math.min(oz + size - 1, i.z + i.rz + 2); z++) {
        for (let x = Math.max(ox, i.x - i.rx - 2); x <= Math.min(ox + size - 1, i.x + i.rx + 2); x++) {
          const t = islandTop(i, x, z);
          if (!t) continue;
          for (let y = t.bottom; y <= t.top; y++) {
            const d = t.top - y;
            put(x, y, z, d === 0 ? ID.grass_meadow : d <= 3 ? ID.dirt : (hash2(seed + 411, x + y, z) < 0.04 ? ID.crystal_blue : ID.stone), false);
          }
        }
      }
      // A pond near the centre and a waterfall pouring off the edge.
      const px = Math.round(i.x + Math.cos(i.a) * i.rx * 0.3), pz = Math.round(i.z + Math.sin(i.a) * i.rz * 0.3);
      const tp = islandTop(i, px, pz);
      if (tp) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const q = islandTop(i, px + dx, pz + dz); if (q) put(px + dx, q.top, pz + dz, ID.water, false); }
      const fx = Math.round(i.x + Math.cos(i.a) * i.rx * 0.82), fz = Math.round(i.z + Math.sin(i.a) * i.rz * 0.82);
      const tf = islandTop(i, fx, fz);
      if (tf) for (let y = tf.top; y >= tf.bottom - 12; y--) put(fx, y, fz, ID.water, false);
      // Rare crystals and small trees (trees are drawn by the generator through islandTrees()).
      for (let k = 0; k < 4; k++) {
        const x = i.x + Math.round((hash2(seed + 421 + k, i.x, i.z) - 0.5) * i.rx * 1.2), z = i.z + Math.round((hash2(seed + 431 + k, i.x, i.z) - 0.5) * i.rz * 1.2);
        const t = islandTop(i, x, z);
        if (t && t.e < 0.7 && i.s > 0.35) { for (let y = 1; y <= 2 + (k % 3); y++) put(x, t.top + y, z, ID.crystal_purple, true); }
      }
    }
  }
  function islandTrees(ox, oz, size) {
    const out = [];
    for (const i of islandsNear(ox - 8, oz - 8, ox + size + 8, oz + size + 8)) {
      for (let k = 0; k < 5; k++) {
        const x = i.x + Math.round((hash2(seed + 441 + k, i.x, i.z) - 0.5) * i.rx * 1.3), z = i.z + Math.round((hash2(seed + 451 + k, i.x, i.z) - 0.5) * i.rz * 1.3);
        const t = islandTop(i, x, z);
        if (t && t.e < 0.6 && Math.abs(x - (i.x + Math.cos(i.a) * i.rx * 0.3)) > 2) out.push({ x, z, ground: t.top, kind: k % 3 === 0 ? 'fantasy' : 'oak' });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- crystal caverns
  const CRYSTAL_THR = 0.84;
  /** The cavern at a column: { floor, ceiling } of open air, or null. */
  function cavernAt(x, z, col) {
    const k = col.f.mk.crystal;
    if (k < CRYSTAL_THR || col.h < SEA + 6) return null;
    const mid = 21 + 5 * fbm2(x / 55 + 12, z / 55 - 7, 2);
    const th = (k - CRYSTAL_THR) / (1 - CRYSTAL_THR) * 12 + 3.5 + 2 * noise3(x / 13, 2.2, z / 13);
    const floor = Math.round(mid - th * 0.35), ceiling = Math.round(mid + th * 0.65);
    if (ceiling > col.h - 7 || ceiling - floor < 4) return null;
    return { floor, ceiling };
  }
  const CAVERN_WATER = 18;
  const shaftAt = (x, z) => {
    const gx = Math.floor(x / 40), gz = Math.floor(z / 40);
    if (rnd(501, gx, gz) > 0.55) return null;
    const cx = gx * 40 + 8 + Math.floor(rnd(502, gx, gz) * 24), cz = gz * 40 + 8 + Math.floor(rnd(503, gx, gz) * 24);
    return Math.hypot(x - cx, z - cz) <= 2.3 ? { cx, cz } : null;
  };

  // ---------------------------------------------------------------- springs: waterfalls and lavafalls
  const springCache = new Map();
  function springAt(gx, gz) {
    const k = key(gx + 32768, gz + 32768);
    if (springCache.has(k)) return springCache.get(k);
    let res = null;
    const x = gx * 28 + 6 + Math.floor(rnd(601, gx, gz) * 16), z = gz * 28 + 6 + Math.floor(rnd(602, gx, gz) * 16);
    const col = column(x, z), b = BIOMES[col.eff];
    if (b.springs && rnd(603, gx, gz) < b.springs * 0.6 && col.h >= SEA + 9 && !col.lava && col.h < HEIGHT - 16) {
      let best = null;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const lo = column(x + dx * 4, z + dz * 4).h;
        if (col.h - lo >= 5 && (!best || lo < best.lo)) best = { dx, dz, lo };
      }
      if (best) {
        const fluid = b.lavaSprings ? ID.lava : b.icy ? ID.blue_ice : ID.water;
        const path = []; let cur = col.h;
        for (let k2 = 2; k2 <= 14; k2++) {
          const px = x + best.dx * k2, pz = z + best.dz * k2, g = column(px, pz).h;
          if (g < cur) { path.push({ x: px, z: pz, from: g + 1, to: cur }); cur = g; }
          if (g <= SEA) break;
        }
        res = { x, z, y: col.h, fluid, path, dx: best.dx, dz: best.dz };
      }
    }
    springCache.set(k, res);
    if (springCache.size > 4000) springCache.clear();
    return res;
  }
  function drawSprings(put, ox, oz, size) {
    for (let gz = Math.floor((oz - 16) / 28); gz <= Math.floor((oz + size + 16) / 28); gz++) {
      for (let gx = Math.floor((ox - 16) / 28); gx <= Math.floor((ox + size + 16) / 28); gx++) {
        const s = springAt(gx, gz); if (!s) continue;
        for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) put(s.x + dx, s.y, s.z + dz, s.fluid, false);
        put(s.x + s.dx * 2, s.y, s.z + s.dz * 2, s.fluid, false);
        put(s.x + s.dx, s.y, s.z + s.dz, s.fluid, false);
        for (const p of s.path) for (let y = p.from; y <= p.to; y++) put(p.x, y, p.z, s.fluid, false);
      }
    }
  }

  return {
    structureAt, structuresNear, blocked, drawStructures,
    gardenAt, gardenLevel, drawGardenColumn,
    islandsNear, islandTop, drawIslands, islandTrees,
    cavernAt, shaftAt, CAVERN_WATER, drawSprings,
  };
}
