/** Original 16x16 pixel textures, painted at runtime (no image assets). */
import { hash2 } from '../core/noise.js';
import { BIOME_TILES, biomeTexel } from './tiles-biome.js';
import { SURVIVAL_TILES, survivalTexel } from './tiles-survival.js';

export const TILE = 16;
export const COLUMNS = 8;
export const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'cobblestone', 'sand', 'gravel', 'clay',
  'snow', 'ice', 'water', 'bedrock', 'oak_log', 'oak_log_top', 'birch_log', 'pine_log',
  'leaves', 'oak_planks', 'bricks', 'glass',
  ...BIOME_TILES,
  ...SURVIVAL_TILES,
];
export const ROWS = Math.ceil(TILE_NAMES.length / COLUMNS);

/** Returns [r,g,b,a] for one texel of a named tile. */
function texel(name, x, y) {
  const n = hash2(TILE_NAMES.indexOf(name) + 101, x, y);
  const shade = (rgb, amount = 24, a = 255) => [...rgb.map((c) => c + (n - 0.5) * amount), a];
  switch (name) {
    case 'grass_top': return shade([92, 168, 64], 40);
    case 'grass_side': return y < 3 + (hash2(5, x, 0) * 3 | 0) ? shade([92, 168, 64], 36) : shade([134, 96, 62], 30);
    case 'dirt': return shade([134, 96, 62], 36);
    case 'stone': return shade([128, 131, 136], (x + y * 3) % 11 < 3 ? 46 : 18);
    case 'cobblestone': {
      const row = y >> 2, col = (x + (row % 2) * 3) >> 3;
      const edge = y % 4 === 0 || (x + (row % 2) * 3) % 8 === 0;
      const tone = 110 + hash2(9, row, col) * 45;
      return edge ? shade([72, 74, 78]) : shade([tone, tone, tone + 4]);
    }
    case 'sand': return shade([222, 204, 148], 26);
    case 'gravel': return shade(n > 0.6 ? [150, 142, 138] : [110, 104, 102], 40);
    case 'clay': return shade([158, 164, 178], 14);
    case 'snow': return shade([240, 246, 252], 12);
    case 'ice': return shade((x + y) % 9 === 0 ? [214, 240, 255] : [158, 204, 244], 12, 200);
    case 'water': return shade((y + (x >> 2)) % 6 === 0 ? [96, 164, 230] : [52, 112, 204], 12, 160);
    case 'bedrock': return shade(n > 0.5 ? [96, 96, 100] : [40, 40, 44], 30);
    case 'oak_log': return shade(x % 4 === 0 ? [78, 56, 32] : [112, 82, 48], 18);
    case 'birch_log': return n > 0.86 || (y % 5 === 0 && n > 0.6) ? shade([60, 60, 58]) : shade([218, 214, 200], 14);
    case 'pine_log': return shade(x % 3 === 0 ? [52, 36, 26] : [82, 56, 38], 20);
    case 'oak_log_top': {
      const r = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
      return r >= 7 ? shade([94, 68, 40]) : shade(r % 2 ? [186, 148, 92] : [154, 118, 70], 14);
    }
    case 'leaves': return n < 0.2 ? [0, 0, 0, 0] : shade([54, 128, 48], 60);
    case 'oak_planks': return y % 4 === 3 || (x === ((y >> 2) * 5 + 3) % 16) ? shade([108, 80, 46]) : shade([176, 136, 82], 18);
    case 'bricks': return y % 4 === 3 || (x + ((y >> 2) % 2) * 4) % 8 === 0 ? shade([196, 188, 178], 14) : shade([164, 78, 62], 26);
    case 'glass': return x === 0 || y === 0 || x === 15 || y === 15 || x - y === 0 && x > 2 && x < 7
      ? [220, 244, 250, 255] : [0, 0, 0, 0];
    default: return biomeTexel(name, x, y, n) ?? survivalTexel(name, x, y, n) ?? [255, 0, 255, 255];
  }
}

const avgCache = new Map();
/** Average colour (0..1 r,g,b) of a tile's visible texels. Used by the far terrain so distant ground matches the voxel textures. */
export function tileAverage(name) {
  let v = avgCache.get(name);
  if (v) return v;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const t = texel(name, x, y); if (t[3] > 100) { r += t[0]; g += t[1]; b += t[2]; n++; } }
  v = n ? [r / n / 255, g / n / 255, b / n / 255] : [0.5, 0.5, 0.5];
  avgCache.set(name, v);
  return v;
}

export function tileIndex(name) {
  const i = TILE_NAMES.indexOf(name);
  if (i < 0) throw new Error(`Unknown texture tile: ${name}`);
  return i;
}

/** Paints the whole atlas into a new canvas. */
export function createAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(canvas.width, canvas.height);
  TILE_NAMES.forEach((name, i) => {
    const ox = (i % COLUMNS) * TILE, oy = Math.floor(i / COLUMNS) * TILE;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) img.data.set(texel(name, x, y), ((oy + y) * canvas.width + ox + x) * 4);
    }
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}
