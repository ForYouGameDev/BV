/**
 * Original 16x16 pixel textures for the biome blocks and plants (painted at runtime, no image assets).
 * Every painter returns [r,g,b,a] for one texel. Plants use transparent backgrounds.
 */
import { hash2 } from '../core/noise.js';

const clamp = (v) => Math.max(0, Math.min(255, v));
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const vary = (rgb, n, amount = 24, a = 255) => [...rgb.map((c) => clamp(c + (n - 0.5) * amount)), a];
const NONE = [0, 0, 0, 0];
const disc = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/** Noisy single-colour tiles: [r,g,b], amount. */
const FLAT = {
  grass_cherry_top: [[124, 190, 96], 34], grass_alpine_top: [[96, 156, 110], 34], grass_autumn_top: [[150, 150, 60], 40],
  grass_savanna_top: [[196, 170, 78], 38], grass_jungle_top: [[40, 130, 52], 40], grass_mystic_top: [[44, 150, 150], 40],
  grass_mushroom_top: [[112, 78, 150], 40], grass_swamp_top: [[78, 104, 54], 36], grass_persian_top: [[70, 164, 82], 30],
  grass_dragon_top: [[66, 110, 70], 40], grass_meadow_top: [[88, 190, 60], 36],
  sandstone: [[214, 188, 130], 20], red_sand: [[196, 98, 54], 28], red_sandstone: [[178, 84, 44], 20],
  canyon_a: [[190, 92, 56], 16], canyon_b: [[214, 150, 104], 16], canyon_c: [[132, 62, 48], 16], canyon_d: [[226, 196, 150], 14],
  basalt: [[48, 48, 54], 22], ash: [[96, 94, 98], 26], obsidian: [[26, 16, 44], 16],
  blue_ice: [[120, 180, 236], 16], glacier_ice: [[166, 214, 246], 14],
  moss: [[62, 112, 48], 34], mud: [[84, 64, 48], 24], marble: [[238, 236, 232], 10],
  white_sand: [[246, 238, 214], 12], hay: [[214, 180, 70], 28], dragon_stone: [[58, 44, 76], 26],
  mushroom_stem: [[232, 224, 208], 16], cap_red: [[196, 52, 52], 20],
};

const LEAVES = {
  cherry_leaves: [[246, 164, 196], 40], blossom_leaves: [[252, 226, 236], 34], leaves_orange: [[224, 120, 32], 50],
  leaves_red: [[184, 44, 36], 50], leaves_gold: [[232, 184, 48], 46], palm_leaves: [[70, 158, 62], 50],
  acacia_leaves: [[120, 150, 52], 50], jungle_leaves: [[28, 102, 44], 50], swamp_leaves: [[70, 96, 52], 50],
  blue_leaves: [[40, 130, 170], 50], glow_leaves: [[90, 230, 220], 50], cypress_leaves: [[30, 84, 52], 40],
  snow_pine_leaves: [[210, 230, 226], 40],
};

const LOGS = { cherry_log: [[88, 56, 56], [60, 36, 40]], palm_log: [[150, 120, 80], [110, 86, 56]],
  acacia_log: [[130, 100, 82], [86, 70, 56]], jungle_log: [[76, 60, 36], [48, 38, 24]] };

/** Painted plant sprites. */
function plant(name, x, y, n) {
  const stem = (cx, top, col = [60, 140, 50]) => (x === cx || x === cx - 1 && n > 0.7) && y >= top ? [...col, 255] : null;
  const head = (cx, cy, r, col) => (disc(x, y, cx, cy, r) ? vary(col, n, 20) : null);
  const blade = (cx, top, col, lean = 0) => (Math.abs(x - (cx + lean * (15 - y) / 15 * 2)) < 0.7 && y >= top ? vary(col, n, 24) : null);
  switch (name) {
    case 'tall_grass': return blade(3, 5, [92, 168, 64], -1) || blade(7, 2, [110, 186, 70]) || blade(11, 4, [84, 156, 60], 1) || blade(13, 8, [100, 176, 66], -1) || NONE;
    case 'dry_grass': return blade(3, 4, [200, 174, 84], -1) || blade(7, 1, [222, 190, 96]) || blade(11, 3, [190, 160, 76], 1) || blade(13, 7, [210, 178, 88]) || NONE;
    case 'grass_glow': return blade(3, 5, [70, 220, 200], -1) || blade(7, 1, [120, 255, 230]) || blade(11, 4, [80, 210, 220], 1) || (y === 1 && x % 5 === 2 ? [255, 255, 255, 255] : NONE);
    case 'snow_grass': return blade(4, 7, [210, 226, 220], -1) || blade(8, 4, [196, 218, 214]) || blade(11, 8, [220, 232, 230], 1) || NONE;
    case 'fern': { const d = Math.abs(x - 7.5); return y > 3 && d < (y - 3) * 0.55 + 0.5 && (y % 3 !== 0 || d < 1) && d > 0.4 - (y > 12 ? 1 : 0) || (x === 7 && y > 3) ? vary([46, 128, 56], n, 30) : NONE; }
    case 'poppy': return stem(7, 7) || head(7, 5, 2.6, [220, 40, 36]) || (x === 7 && y === 5 ? [30, 20, 20, 255] : NONE);
    case 'daisy': return stem(7, 7) || (y === 5 && x === 7 ? [240, 190, 40, 255] : null) || head(7, 5, 3, [250, 250, 244]) || NONE;
    case 'tulip': return stem(7, 7) || (y > 7 && y < 11 && Math.abs(x - 7) === 2 ? [58, 150, 54, 255] : null) || head(7, 5, 2.4, [236, 90, 150]) || NONE;
    case 'lavender': return stem(7, 6) || (y > 1 && y < 8 && Math.abs(x - 7.5) < 1.4 && y % 2 === 0 ? vary([150, 110, 210], n, 30) : null) || (y > 1 && y < 8 && x === 7 ? [130, 96, 190, 255] : NONE);
    case 'bluebell': return stem(7, 5) || (y > 3 && y < 8 && (x === 5 || x === 9) ? vary([90, 110, 230], n, 24) : null) || head(7, 4, 1.8, [100, 120, 240]) || NONE;
    case 'cornflower': return stem(7, 6) || head(7, 4, 2.8, [70, 100, 240]) || NONE;
    case 'sunflower': return stem(7, 6, [70, 130, 40]) || (disc(x, y, 7.5, 4, 1.6) ? [90, 56, 24, 255] : null) || head(7.5, 4, 3.8, [250, 200, 30]) || NONE;
    case 'lily': return stem(7, 7) || head(7, 5, 3, [252, 244, 250]) || (y === 5 && x === 7 ? [250, 180, 60, 255] : NONE);
    case 'rose': return stem(7, 7, [50, 110, 44]) || head(7, 5, 3, [210, 40, 70]) || (x === 7 && y === 5 ? [140, 20, 40, 255] : NONE);
    case 'cherry_flower': return stem(7, 9) || head(5, 6, 2.2, [250, 170, 200]) || head(10, 8, 2.2, [255, 205, 224]) || head(7, 4, 2, [246, 150, 190]) || NONE;
    case 'alpine_flower': return stem(7, 9, [70, 130, 80]) || head(7, 7, 2.4, [200, 170, 250]) || NONE;
    case 'tropical_flower': return stem(7, 8, [40, 120, 40]) || head(7, 5, 3.2, [255, 120, 30]) || (y === 5 && x === 7 ? [255, 230, 60, 255] : NONE);
    case 'glow_flower': return stem(7, 8, [40, 160, 160]) || head(7, 5, 3, [90, 240, 255]) || (y === 5 && x === 7 ? [255, 255, 255, 255] : NONE);
    case 'fire_flower': return stem(7, 8, [60, 40, 30]) || head(7, 5, 3, [255, 130, 20]) || (y === 5 && x === 7 ? [255, 240, 120, 255] : NONE);
    case 'mushroom_red': return (x >= 7 && x <= 8 && y > 9 ? [232, 224, 206, 255] : null) || (y > 5 && y < 10 && disc(x, y, 7.5, 10, 4.6) ? ((x + y) % 5 === 0 ? [250, 250, 250, 255] : vary([210, 50, 50], n, 20)) : NONE);
    case 'mushroom_glow': return (x >= 7 && x <= 8 && y > 9 ? [160, 230, 250, 255] : null) || (y > 5 && y < 10 && disc(x, y, 7.5, 10, 4.6) ? ((x + y) % 4 === 0 ? [220, 255, 255, 255] : vary([60, 150, 250], n, 20)) : NONE);
    case 'dead_bush': return (Math.abs(x - 7.5) < 0.8 && y > 8) || (y > 4 && y < 12 && Math.abs(x - 7.5) < (12 - y) * 0.55 && (x + y) % 3 === 0) ? vary([130, 96, 58], n, 30) : NONE;
    case 'reed': return (x === 6 || x === 9) && y > (x === 6 ? 1 : 4) ? vary([120, 150, 70], n, 24) : (x === 7 && y > 7 ? [100, 70, 40, 255] : NONE);
    case 'vine': return (x === 4 || x === 11 || (x === 8 && y < 9)) && y < 15 ? vary([38, 110, 44], n, 30) : (n > 0.8 && y < 12 && Math.abs(x - 7.5) < 4 ? [56, 140, 56, 255] : NONE);
    case 'crystal_sprout': { const d = Math.abs(x - 7.5); return y > 14 - (6 - d * 1.4) * 1.5 && d < 4 ? vary(d < 1.5 ? [200, 160, 255] : [110, 170, 250], n, 30) : NONE; }
    case 'bush': return disc(x, y, 7.5, 10, 5.5) && n > 0.12 ? vary([54, 120, 50], n, 60) : NONE;
    default: return NONE;
  }
}

export const BIOME_TILES = [
  ...Object.keys(FLAT).flatMap((k) => (k.startsWith('grass_') ? [k, k.replace('_top', '_side')] : [k])),
  ...Object.keys(LEAVES), ...Object.keys(LOGS), 'cherry_log_top', 'tile_turquoise', 'tile_blue', 'lava', 'magma_rock',
  'crystal_blue', 'crystal_purple', 'crystal_teal', 'cap_purple', 'cap_blue', 'coral_pink', 'coral_orange', 'coral_purple',
  'dragon_egg', 'cactus_side', 'cactus_top',
  'tall_grass', 'dry_grass', 'grass_glow', 'snow_grass', 'fern', 'poppy', 'daisy', 'tulip', 'lavender', 'bluebell', 'cornflower',
  'sunflower', 'lily', 'rose', 'cherry_flower', 'alpine_flower', 'tropical_flower', 'glow_flower', 'fire_flower',
  'mushroom_red', 'mushroom_glow', 'dead_bush', 'reed', 'vine', 'crystal_sprout', 'bush',
];

const crystal = (x, y, n, a, b) => {
  const facet = (x + y * 2) % 7 < 2 || (x * 2 - y + 32) % 9 < 1;
  return vary(mix(a, b, facet ? 0.2 : 0.8 - Math.abs(Math.sin(x * 0.7 + y * 0.4)) * 0.4), n, 18, 255);
};

/** Returns [r,g,b,a], or null when the name is not a biome tile. */
export function biomeTexel(name, x, y, n) {
  if (FLAT[name]) return vary(FLAT[name][0], n, FLAT[name][1]);
  if (name.startsWith('grass_') && name.endsWith('_side')) {
    const top = FLAT[name.replace('_side', '_top')];
    return y < 3 + (hash2(5, x, 0) * 3 | 0) ? vary(top[0], n, top[1]) : vary([134, 96, 62], n, 30);
  }
  if (LEAVES[name]) return n < 0.2 ? NONE : vary(LEAVES[name][0], n, LEAVES[name][1]);
  if (LOGS[name]) return vary(x % 4 === 0 ? LOGS[name][1] : LOGS[name][0], n, 18);
  switch (name) {
    case 'cherry_log_top': { const r = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))); return r >= 7 ? vary([92, 58, 60], n, 12) : vary(r % 2 ? [230, 190, 190] : [200, 150, 160], n, 14); }
    case 'tile_turquoise': return (x % 8 === 0 || y % 8 === 0) ? vary([236, 236, 230], n, 10) : vary((x + y) % 5 === 0 ? [30, 170, 190] : [20, 140, 170], n, 14);
    case 'tile_blue': return (x % 8 === 0 || y % 8 === 0) ? vary([240, 236, 220], n, 10) : vary(Math.abs(x % 8 - 4) + Math.abs(y % 8 - 4) < 3 ? [230, 190, 60] : [28, 70, 160], n, 14);
    case 'lava': return vary(((x * 3 + y * 5 + (hash2(3, x >> 1, y >> 1) * 7 | 0)) % 9) < 2 ? [255, 220, 80] : [236, 96, 20], n, 30);
    case 'magma_rock': return (x + y * 2) % 7 === 0 || (x * 2 + y) % 11 === 0 ? vary([255, 150, 40], n, 30) : vary([54, 40, 40], n, 20);
    case 'crystal_blue': return crystal(x, y, n, [220, 245, 255], [70, 130, 240]);
    case 'crystal_purple': return crystal(x, y, n, [240, 220, 255], [150, 70, 220]);
    case 'crystal_teal': return crystal(x, y, n, [220, 255, 246], [30, 190, 180]);
    case 'cap_purple': return (x + y * 3) % 6 === 0 ? vary([240, 200, 255], n, 10) : vary([140, 70, 190], n, 30);
    case 'cap_blue': return (x * 3 + y) % 6 === 0 ? vary([200, 250, 255], n, 10) : vary([40, 120, 220], n, 30);
    case 'coral_pink': return vary((x * y) % 5 < 2 ? [250, 130, 170] : [226, 90, 140], n, 30);
    case 'coral_orange': return vary((x + y) % 4 < 2 ? [255, 160, 60] : [230, 110, 40], n, 30);
    case 'coral_purple': return vary((x + y * 2) % 5 < 2 ? [180, 90, 220] : [130, 60, 190], n, 30);
    case 'dragon_egg': return vary((x + y) % 6 < 1 ? [250, 200, 90] : Math.abs(x - 7.5) + Math.abs(y - 7.5) < 6 ? [120, 40, 70] : [60, 20, 50], n, 24);
    case 'cactus_side': return x % 5 === 2 && y % 3 === 0 ? [240, 240, 210, 255] : vary(x === 0 || x === 15 ? [30, 90, 40] : [50, 130, 60], n, 20);
    case 'cactus_top': return vary(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 5.5 ? [30, 90, 40] : [90, 160, 80], n, 20);
    default: return BIOME_TILES.includes(name) ? plant(name, x, y, n) : null;
  }
}
