/** Deterministic ore veins inside stone: clustered 2x2x2 cells, rarer and deeper for better ores. Pure function of (seed, x, y, z). */
import { hash2 } from '../core/noise.js';
import { ID } from '../blocks/registry.js';

// [block, minY, maxY, veinChance per 2x2x2 cell, fill chance inside a vein]
const ORES = [
  [ID.coal_ore, 4, 70, 0.085, 0.7], [ID.copper_ore, 4, 48, 0.05, 0.7], [ID.iron_ore, 4, 42, 0.05, 0.65],
  [ID.gold_ore, 4, 24, 0.022, 0.6], [ID.diamond_ore, 4, 16, 0.012, 0.55],
];
export function oreFor(seed, x, y, z) {
  const cx = x >> 1, cy = y >> 1, cz = z >> 1;
  for (let i = 0; i < ORES.length; i++) {
    const [id, lo, hi, vein, fill] = ORES[i];
    if (y < lo || y > hi) continue;
    if (hash2(seed + 700 + i * 13, cx * 7 + cy * 131, cz) < vein && hash2(seed + 900 + i, x * 3 + y * 17, z) < fill) return id;
  }
  return 0;
}
