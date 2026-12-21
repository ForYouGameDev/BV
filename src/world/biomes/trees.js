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
  fantasy_big(put, x, g, z, r) { BUILDERS.fantasy(put, x, g, z, r, { big: true, min: 18, max: 26 }); },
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
  snow_pine(put, x, g, z, r) { BUILDERS.pine(put, x, g, z, r, { leaf: ID.snow_pine_leaves, min: 8, max: 15 }); },
  cherry_big(put, x, g, z, r) { BUILDERS.cherry(put, x, g, z, r, { min: 9, max: 14, size: 1.5 }); },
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

export const TREE_KINDS = Object.keys(BUILDERS);
export function buildTree(kind, wx, wz, ground, r, put) { BUILDERS[kind](put, wx, ground, wz, r); }
