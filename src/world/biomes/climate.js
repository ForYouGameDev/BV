/**
 * Climate fields and biome selection. Everything is a pure function of (seed, x, z), so the same seed always
 * gives the same world and chunk borders always match.
 *
 * Fields: temperature t, moisture m, mountainousness z (all 0..1), continentalness c (negative = ocean),
 * erosion e, plus rare masks for the magical / volcanic biomes. Each surface biome gets a suitability score;
 * a softmax of the scores gives smooth blend weights (used for terrain height, fog and colours), and the
 * dominant biome, picked with a little noise jitter, gives ragged natural borders for the ground blocks.
 */
import { createNoise, hashSeed } from '../../core/noise.js';
import { BIOMES, SURFACE_BIOMES } from './registry.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Scales chosen so the fields cover 0..1 evenly (checked by tests/biomes.test.mjs).
const K = { t: 2.7, m: 2.7, z: 2.5, mask: 2.0 };
const MASK_OFFSETS = { volcanic: [311, 97], mushroom: [-203, 421], persian: [517, -311], mystic: [-619, -157], sky: [149, 733], dragon: [-433, -521], crystal: [263, -347] };
const TAU = 0.3;

export function createClimate(seedText) {
  const seed = typeof seedText === 'number' ? seedText : hashSeed(seedText);
  const { fbm2 } = createNoise((seed ^ 0x9e3779b9) >>> 0);
  const masks = Object.keys(MASK_OFFSETS);

  /** Raw climate at a column. */
  function fields(x, z) {
    const t = clamp01(0.5 + 0.5 * K.t * fbm2(x / 900 + 5, z / 900 - 9, 3));
    const m = clamp01(0.5 + 0.5 * K.m * fbm2(x / 760 - 31, z / 760 + 44, 3));
    const zz = clamp01(0.5 + 0.5 * K.z * fbm2(x / 560 + 71, z / 560 - 63, 3));
    const c = fbm2(x / 520 - 400, z / 520 + 250, 4) * 1.5 + 0.22;
    const mk = {};
    for (const k of masks) {
      const [ox, oz] = MASK_OFFSETS[k];
      mk[k] = clamp01(0.5 + 0.5 * K.mask * fbm2(x / 640 + ox, z / 640 + oz, 2));
    }
    return { t, m, z: zz, c, mk };
  }

  /** Suitability scores for every surface biome (higher = better). Written into `out`. */
  function scores(f, out) {
    const coast = 1 - smooth(0.0, 0.3, f.c);        // 1 right at the shore, 0 well inland
    for (let i = 0; i < BIOMES.length; i++) {
      const b = BIOMES[i];
      if (b.underground) { out[i] = -99; continue; }
      let s = b.bias;
      const c = b.clim;
      if (c.t) s -= ((f.t - c.t[0]) / c.t[1]) ** 2 * 0.5 + ((f.m - c.m[0]) / c.m[1]) ** 2 * 0.5 + ((f.z - c.z[0]) / c.z[1]) ** 2 * 0.5;
      if (b.mask) {
        const k = f.mk[b.mask.key];
        s = k < b.mask.thr - 0.02 ? -99 : 0.3 + 8 * (k - b.mask.thr) + s * 0.25;
      }
      if (b.coastal) s = f.t < 0.5 ? -99 : 5 * (coast - 0.62) + (f.t - 0.5);
      else if (coast > 0.75) s -= 1.2 * (coast - 0.75);   // keep inland biomes off the very edge of the sea
      out[i] = s;
    }
  }

  const tmp = new Float64Array(BIOMES.length);
  /**
   * Blend weights (sum 1) and the dominant surface biome index at a column.
   * jitter: -1..1 noise value that roughens the border between biomes.
   */
  function blend(f, jitter, weights) {
    scores(f, tmp);
    let best = 0, bestScore = -Infinity, max = -Infinity;
    for (let i = 0; i < BIOMES.length; i++) {
      if (tmp[i] > max) max = tmp[i];
      const j = tmp[i] + jitter * 0.22;
      if (j > bestScore) { bestScore = j; best = i; }
    }
    let sum = 0;
    for (let i = 0; i < BIOMES.length; i++) { const w = Math.exp((tmp[i] - max) / TAU); weights[i] = w; sum += w; }
    for (let i = 0; i < BIOMES.length; i++) weights[i] /= sum;
    return best;
  }

  return { fields, blend, noise: fbm2 };
}
