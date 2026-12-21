/**
 * Procedural tree families. Each tree is built from block shapes (trunk, branches, canopy blobs) and every
 * choice comes from a hash of the tree's own position, so the same seed always grows the same trees and a
 * tree that crosses a chunk border is drawn identically by both chunks. No two trees share a silhouette
 * because height, lean, canopy size and leaf mix all vary per tree.
 *
 * build(kind, wx, wz, ground, r, put): r(k) is a stable random number in [0,1), put(x,y,z,id,onlyAir).
 */
import { ID } from '../../blocks/registry.js';

export const TREE_REACH = 9; // no tree reaches further than this from its trunk (checked by tests)

const pick = (r, k, a, b) => a + Math.floor(r(k) * (b - a + 1));

function blob(put, r, salt, cx, cy, cz, rx, ry, rz, ids, hole = 0.08) {
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dz = -rz; dz <= rz; dz++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const d = (dx / (rx + 0.5)) ** 2 + (dy / (ry + 0.5)) ** 2 + (dz / (rz + 0.5)) ** 2;
        if (d > 1) continue;
        const h = ((dx * 73856093) ^ (dy * 19349663) ^ (dz * 83492791) ^ (salt * 2654435761)) >>> 0;
        const u = (h % 1000) / 1000;
        if (d > 0.62 && u < hole * 3) continue;   // ragged edge
        if (u < hole * 0.4) continue;
        put(cx + dx, cy + dy, cz + dz, ids[(h >>> 10) % ids.length], true);
      }
    }
  }
}

const column = (put, x, y0, y1, z, id) => { for (let y = y0; y <= y1; y++) put(x, y, z, id, false); };

/** A straight-ish branch of logs; returns its end point. */
function branch(put, x, y, z, dx, dz, len, id) {
  let cx = x, cz = z, cy = y;
  for (let i = 0; i < len; i++) {
    cx += dx; cz += dz; if (i % 2 === 1) cy++;
    put(Math.round(cx), cy, Math.round(cz), id, false);
  }
  return [Math.round(cx), cy, Math.round(cz)];
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

const BUILDERS = {
  oak(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 6, o.max ?? 11), s = o.size ?? 1;
    column(put, x, g + 1, g + h, z, o.log ?? ID.oak_log);
    const leaf = o.leaves ?? [ID.leaves];
    const rr = Math.round((3 + r(2) * 1.6) * s);
    blob(put, r, 1, x, g + h, z, rr, Math.max(2, Math.round(rr * 0.7)), rr, leaf);
    const n = 1 + Math.floor(r(3) * 3);
    for (let i = 0; i < n; i++) {
      const [dx, dz] = DIRS[Math.floor(r(10 + i) * 8)];
      const by = g + Math.floor(h * (0.5 + r(20 + i) * 0.3));
      const e = branch(put, x, by, z, dx, dz, 3 + Math.floor(r(30 + i) * 2), o.log ?? ID.oak_log);
      blob(put, r, 5 + i, e[0], e[1] + 1, e[2], Math.round(2 * s), 2, Math.round(2 * s), leaf);
    }
  },
  birch(put, x, g, z, r) {
    const h = pick(r, 1, 7, 12);
    column(put, x, g + 1, g + h, z, ID.birch_log);
    blob(put, r, 2, x, g + h - 1, z, 2, 3, 2, [ID.leaves]);
    blob(put, r, 3, x, g + h + 2, z, 1, 1, 1, [ID.leaves]);
  },
  pine(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 9, o.max ?? 17), leaf = o.leaf ?? ID.leaves;
    column(put, x, g + 1, g + h, z, ID.pine_log);
    const base = g + 3 + Math.floor(r(2) * 2), maxR = h > 13 ? 4 : 3;
    for (let y = base; y <= g + h + 1; y++) {
      const t = (y - base) / (g + h + 1 - base);
      const rad = Math.max(0, Math.round((1 - t) * maxR + (y % 2 === 0 ? 0.6 : -0.3)));
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) + Math.abs(dz) <= rad + (rad > 2 ? 1 : 0)) put(x + dx, y, z + dz, leaf, true);
      }
    }
    put(x, g + h + 2, z, leaf, true);
  },
  cherry(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 5, o.max ?? 9), s = o.size ?? 1;
    const leaf = [ID.cherry_leaves, ID.cherry_leaves, ID.cherry_leaves, ID.blossom_leaves];
    column(put, x, g + 1, g + h - 2, z, ID.cherry_log);
    const arms = 2 + Math.floor(r(2) * 3), start = Math.floor(r(3) * 8);
    for (let i = 0; i < arms; i++) {
      const [dx, dz] = DIRS[(start + i * Math.floor(8 / arms)) % 8];
      const e = branch(put, x, g + h - 3, z, dx, dz, Math.round((3 + r(5 + i) * 2) * s), ID.cherry_log);
      blob(put, r, 10 + i, e[0], e[1] + 1, e[2], Math.round(3.4 * s), 2, Math.round(3.4 * s), leaf, 0.05);
    }
    blob(put, r, 4, x, g + h, z, Math.round(4 * s), 2, Math.round(4 * s), leaf, 0.05);
  },
  autumn(put, x, g, z, r) {
    const mix = [[ID.leaves_orange, ID.leaves_red], [ID.leaves_gold, ID.leaves_orange], [ID.leaves_red, ID.leaves_gold], [ID.leaves_orange, ID.leaves_gold, ID.leaves_red]][Math.floor(r(40) * 4)];
    BUILDERS.oak(put, x, g, z, r, { min: 7, max: 13, size: 1.15, leaves: mix });
  },
  jungle(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 13, o.max ?? 21), leaf = [ID.jungle_leaves];
    column(put, x, g + 1, g + h, z, ID.jungle_log);
    if (o.fat) for (const [dx, dz] of [[1, 0], [0, 1], [1, 1]]) column(put, x + dx, g + 1, g + h - 2, z + dz, ID.jungle_log);
    const rad = o.fat ? 7 : 5;
    blob(put, r, 1, x, g + h, z, rad, 2, rad, leaf, 0.05);
    blob(put, r, 2, x, g + h + 2, z, rad - 2, 2, rad - 2, leaf, 0.05);
    for (let i = 0; i < 10; i++) {
      const a = r(50 + i) * Math.PI * 2, d = rad - 1 + r(60 + i) * 1.5;
      const vx = x + Math.round(Math.cos(a) * d), vz = z + Math.round(Math.sin(a) * d);
      const len = 2 + Math.floor(r(70 + i) * 6);
      for (let k = 1; k <= len; k++) put(vx, g + h - 1 - k, vz, ID.vine, true);
    }
    // Buttress roots
    for (let i = 0; i < 4; i++) { const [dx, dz] = DIRS[i]; put(x + dx, g + 1, z + dz, ID.jungle_log, false); put(x + dx, g + 2, z + dz, ID.jungle_log, false); }
  },
  jungle_giant(put, x, g, z, r) { BUILDERS.jungle(put, x, g, z, r, { min: 22, max: 30, fat: true }); },
  palm(put, x, g, z, r) {
    const h = pick(r, 1, 6, 10), [lx, lz] = DIRS[Math.floor(r(2) * 4)];
    let cx = x, cz = z;
    for (let y = 1; y <= h; y++) {
      if (y > 2 && y % 3 === 0) { cx += lx; cz += lz; }
      put(cx, g + y, cz, ID.palm_log, false);
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + r(5) * 0.5;
      for (let k = 1; k <= 4; k++) put(cx + Math.round(Math.cos(a) * k), g + h + (k < 3 ? 1 : k < 4 ? 0 : -1), cz + Math.round(Math.sin(a) * k), ID.palm_leaves, true);
    }
    put(cx, g + h + 1, cz, ID.palm_leaves, true);
  },
  acacia(put, x, g, z, r) {
    const h = pick(r, 1, 5, 8), [lx, lz] = DIRS[Math.floor(r(2) * 4)];
    column(put, x, g + 1, g + h - 2, z, ID.acacia_log);
    const e = branch(put, x, g + h - 3, z, lx, lz, 3, ID.acacia_log);
    const rr = 4 + Math.floor(r(3) * 2);
    blob(put, r, 1, e[0], e[1] + 1, e[2], rr, 1, rr, [ID.acacia_leaves], 0.06);
    blob(put, r, 2, e[0], e[1] + 2, e[2], rr - 2, 0, rr - 2, [ID.acacia_leaves], 0.04);
  },
  cypress(put, x, g, z, r) {
    const h = pick(r, 1, 12, 20);
    column(put, x, g + 1, g + h, z, ID.pine_log);
    for (let y = g + 2; y <= g + h + 2; y++) {
      const t = (y - g) / (h + 2), rad = t < 0.15 ? 0 : t > 0.92 ? 0 : t < 0.5 ? 2 : 1;
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) + Math.abs(dz) <= rad || (rad === 1 && Math.abs(dx) + Math.abs(dz) === 2 && (y + dx) % 3 === 0)) put(x + dx, y, z + dz, ID.cypress_leaves, true);
      }
    }
  },
  blossom(put, x, g, z, r) {
    const h = pick(r, 1, 4, 6);
    column(put, x, g + 1, g + h, z, ID.cherry_log);
    blob(put, r, 1, x, g + h + 1, z, 3, 2, 3, [ID.blossom_leaves, ID.cherry_leaves], 0.05);
  },
  persian_pomegranate(put, x, g, z, r) {
    const h = pick(r, 1, 3, 5);
    column(put, x, g + 1, g + h, z, ID.oak_log);
    blob(put, r, 1, x, g + h + 1, z, 2, 2, 2, [ID.leaves, ID.leaves, ID.leaves_red], 0.05);
  },
  mushroom(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 7, o.max ?? 13), rad = 3 + Math.floor(r(2) * 3), cap = o.cap ?? ID.cap_purple;
    const wide = h > 11;
    column(put, x, g + 1, g + h, z, ID.mushroom_stem);
    if (wide) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) column(put, x + dx, g + 1, g + h - 2, z + dz, ID.mushroom_stem);
    const R = wide ? rad + 2 : rad;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > R + 0.3) continue;
      const dome = Math.round((1 - (d / (R + 0.5)) ** 2) * 3);
      for (let k = 0; k <= dome; k++) if (k === dome || d > R - 1) put(x + dx, g + h + k, z + dz, cap, true);
    }
  },
  mushroom_purple(put, x, g, z, r) { BUILDERS.mushroom(put, x, g, z, r, { cap: ID.cap_purple }); },
  mushroom_blue(put, x, g, z, r) { BUILDERS.mushroom(put, x, g, z, r, { cap: ID.cap_blue, min: 8, max: 15 }); },
  mushroom_red(put, x, g, z, r) { BUILDERS.mushroom(put, x, g, z, r, { cap: ID.cap_red, min: 4, max: 8 }); },
  fantasy(put, x, g, z, r, o = {}) {
    const h = pick(r, 1, o.min ?? 10, o.max ?? 17), leaf = [ID.blue_leaves, ID.blue_leaves, ID.blue_leaves, ID.glow_leaves];
    column(put, x, g + 1, g + h, z, ID.pine_log);
    const rad = o.big ? 6 : 4;
    blob(put, r, 1, x, g + h, z, rad, 3, rad, leaf, 0.06);
    for (let i = 0; i < 3; i++) {
      const [dx, dz] = DIRS[Math.floor(r(10 + i) * 8)];
      const e = branch(put, x, g + Math.floor(h * 0.6), z, dx, dz, 4, ID.pine_log);
      blob(put, r, 20 + i, e[0], e[1] + 1, e[2], 3, 2, 3, leaf, 0.06);
    }
    for (let i = 0; i < 3; i++) put(x + Math.round(Math.cos(i * 2.1) * 2), g + 1, z + Math.round(Math.sin(i * 2.1) * 2), ID.pine_log, false);
  },
  fantasy_big(put, x, g, z, r) { BUILDERS.fantasy(put, x, g, z, r, { big: true, min: 16, max: 24 }); },
  willow(put, x, g, z, r) {
    const h = pick(r, 1, 5, 8), [lx, lz] = DIRS[Math.floor(r(2) * 4)];
    let cx = x, cz = z;
    for (let y = 1; y <= h; y++) { if (y > 2 && y % 2 === 0) { cx += lx; cz += lz; } put(cx, g + y, cz, ID.oak_log, false); }
    blob(put, r, 1, cx, g + h, cz, 4, 2, 4, [ID.swamp_leaves], 0.08);
    for (let i = 0; i < 12; i++) {
      const a = r(40 + i) * Math.PI * 2, d = 2.5 + r(50 + i) * 1.8;
      const vx = cx + Math.round(Math.cos(a) * d), vz = cz + Math.round(Math.sin(a) * d), len = 2 + Math.floor(r(60 + i) * 4);
      for (let k = 1; k <= len; k++) put(vx, g + h - 1 - k, vz, ID.vine, true);
    }
  },
  dragon_giant(put, x, g, z, r) {
    const h = pick(r, 1, 20, 30);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) column(put, x + dx, g + 1, g + h, z + dz, ID.oak_log);
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) column(put, x + dx, g + 1, g + 3, z + dz, ID.oak_log);
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = DIRS[i * 2 % 8], e = branch(put, x, g + Math.floor(h * 0.6) + i, z, dx, dz, 5, ID.oak_log);
      blob(put, r, 30 + i, e[0], e[1] + 1, e[2], 4, 3, 4, [ID.jungle_leaves, ID.leaves], 0.06);
    }
    blob(put, r, 1, x, g + h, z, 7, 3, 7, [ID.leaves, ID.jungle_leaves], 0.05);
  },
  /**
   * Height classes (blocks): small 4-7, medium 8-14, tall 15-24, giant 25-40, legendary 40-65.
   * One parametric builder: a straight (or 3x3 for giant+) trunk, several canopy tiers that widen
   * toward the middle, a few short branches and buttress roots. Canopy radius is always <= 7 so the
   * tree never reaches past TREE_REACH. Tall trees are readable from far away.
   */
  tower(put, x, g, z, r, o) {
    const h = pick(r, 1, o.min, o.max), log = o.log ?? ID.oak_log, leaf = o.leaves ?? [ID.leaves];
    const fat = o.fat ?? 0;                       // 0: 1x1, 1: plus shape, 2: 3x3
    const cols = [[0, 0]];
    if (fat >= 1) cols.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    if (fat >= 2) cols.push([1, 1], [-1, 1], [1, -1], [-1, -1]);
    for (const [dx, dz] of cols) column(put, x + dx, g + 1, g + h - (dx || dz ? 2 : 0), z + dz, log);
    if (fat) for (let i = 0; i < 8; i++) { const [dx, dz] = DIRS[i % 8]; const ex = Math.round(dx * (2 + fat)), ez = Math.round(dz * (2 + fat)); column(put, x + ex, g + 1, g + 2 + (i % 2), z + ez, log); }
    const maxR = Math.min(7, o.rad ?? 3 + Math.floor(h / 8));
    const tiers = h >= 40 ? 5 : h >= 25 ? 4 : h >= 15 ? 3 : 2;
    const top = g + h, span = Math.max(4, Math.floor(h * (h >= 25 ? 0.55 : 0.4)));
    for (let t = 0; t < tiers; t++) {
      const f = tiers === 1 ? 1 : t / (tiers - 1);                 // 0 = lowest tier, 1 = crown
      const y = top - Math.round((1 - f) * span);
      const rr = Math.max(2, Math.round(maxR * (t === tiers - 1 ? 0.8 : 0.6 + 0.4 * Math.sin((0.25 + f * 0.6) * Math.PI))));
      blob(put, r, 10 + t, x, y, z, rr, Math.max(1, Math.round(rr * 0.45)), rr, leaf, 0.06);
      if (t < tiers - 1) {                                          // a branch carrying the tier
        const [dx, dz] = DIRS[(Math.floor(r(30 + t) * 4)) % 4];
        branch(put, x, y - 1, z, dx, dz, Math.min(3, rr - 1), log);
      }
    }
    blob(put, r, 40, x, top + 2, z, Math.max(1, maxR - 4), 1, Math.max(1, maxR - 4), leaf, 0.04);
    if (o.glow) for (let i = 0; i < 10; i++) put(x + Math.round((r(60 + i) - 0.5) * 2 * maxR), top - Math.floor(r(70 + i) * span), z + Math.round((r(80 + i) - 0.5) * 2 * maxR), o.glow, true);
  },
  oak_tall(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 13, max: 21 }); },
  oak_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 23, max: 37, fat: 2, rad: 7 }); },
  oak_legend(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 38, max: 59, fat: 2, rad: 7 }); },
  autumn_tall(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 13, max: 21, leaves: [ID.leaves_orange, ID.leaves_gold, ID.leaves_red] }); },
  autumn_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 23, max: 36, fat: 2, rad: 7, leaves: [ID.leaves_gold, ID.leaves_orange, ID.leaves_red] }); },
  cherry_tall(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 13, max: 20, log: ID.cherry_log, leaves: [ID.cherry_leaves, ID.cherry_leaves, ID.blossom_leaves] }); },
  cherry_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 23, max: 34, fat: 2, rad: 7, log: ID.cherry_log, leaves: [ID.cherry_leaves, ID.cherry_leaves, ID.blossom_leaves] }); },
  pine_tall(put, x, g, z, r) { BUILDERS.pine(put, x, g, z, r, { min: 16, max: 24 }); },
  pine_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 24, max: 37, fat: 1, rad: 5, log: ID.pine_log, leaves: [ID.leaves] }); },
  snow_pine_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 24, max: 37, fat: 1, rad: 5, log: ID.pine_log, leaves: [ID.snow_pine_leaves] }); },
  jungle_legend(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 40, max: 58, fat: 2, rad: 7, log: ID.jungle_log, leaves: [ID.jungle_leaves] }); },
  mystic_giant(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 26, max: 39, fat: 2, rad: 7, log: ID.pine_log, leaves: [ID.blue_leaves, ID.blue_leaves, ID.glow_leaves], glow: ID.glow_leaves }); },
  mystic_legend(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 42, max: 61, fat: 2, rad: 7, log: ID.pine_log, leaves: [ID.blue_leaves, ID.glow_leaves], glow: ID.glow_leaves }); },
  willow_tall(put, x, g, z, r) { BUILDERS.tower(put, x, g, z, r, { min: 12, max: 18, leaves: [ID.swamp_leaves] }); },
  snow_pine(put, x, g, z, r) { BUILDERS.pine(put, x, g, z, r, { leaf: ID.snow_pine_leaves, min: 8, max: 15 }); },
  cherry_big(put, x, g, z, r) { BUILDERS.cherry(put, x, g, z, r, { min: 9, max: 14, size: 1 }); },
  cactus(put, x, g, z, r) {
    const h = pick(r, 1, 2, 4);
    column(put, x, g + 1, g + h, z, ID.cactus);
    if (h >= 3 && r(2) > 0.4) { const [dx, dz] = DIRS[Math.floor(r(3) * 4)]; put(x + dx, g + 2, z + dz, ID.cactus, false); put(x + dx, g + 3, z + dz, ID.cactus, false); }
  },
  dead(put, x, g, z, r) {
    const h = pick(r, 1, 4, 7);
    column(put, x, g + 1, g + h, z, ID.acacia_log);
    for (let i = 0; i < 2; i++) { const [dx, dz] = DIRS[Math.floor(r(5 + i) * 4)]; branch(put, x, g + h - 2, z, dx, dz, 2, ID.acacia_log); }
  },
  charred(put, x, g, z, r) {
    const h = pick(r, 1, 3, 6);
    column(put, x, g + 1, g + h, z, ID.basalt);
    const [dx, dz] = DIRS[Math.floor(r(2) * 4)]; branch(put, x, g + h - 1, z, dx, dz, 2, ID.obsidian);
  },
};

export const TREE_KINDS = Object.keys(BUILDERS).filter((k) => k !== 'tower');
export function buildTree(kind, wx, wz, ground, r, put) { BUILDERS[kind](put, wx, ground, wz, r); }
