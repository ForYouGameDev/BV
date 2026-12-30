/** Visual settings: defaults, validation, effect tiers, saved in localStorage ('blockverse.visuals'). Pure. */
import { FILTERS } from './presets.js';

export const DEFAULTS = {
  filter: 'original', intensity: 1, saturation: 1, contrast: 1, temperature: 0,
  bloom: false, bloomThreshold: 1.0, bloomIntensity: 0.6, bloomRadius: 1, bloomQuality: 1,
  vignette: 0, grain: 0, sharpen: 0, chroma: 0, aa: false, tone: 1, adaptive: true, tier: 'OFF', upscale: 'off', upsharp: 0.6,
};
const LIM = { intensity: [0, 1], saturation: [0, 2], contrast: [0.5, 1.6], temperature: [-0.5, 0.5], bloomThreshold: [0.4, 2], bloomIntensity: [0, 2], bloomRadius: [0.5, 2.5], bloomQuality: [0, 2, 1], vignette: [0, 1], grain: [0, 0.2], sharpen: [0, 1], chroma: [0, 1], tone: [0, 1, 1], upsharp: [0, 1] };
const BOOL = ['bloom', 'aa', 'adaptive'];

export function clean(raw) {
  const out = { ...DEFAULTS };
  if (raw && typeof raw === 'object') {
    if (FILTERS[raw.filter]) out.filter = raw.filter;
    for (const [k, [lo, hi, whole]] of Object.entries(LIM)) { const n = Number(raw[k]); if (raw[k] !== undefined && raw[k] !== null && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, whole ? Math.round(n) : n)); }
    if (raw.tier === 'OFF' || raw.tier === 'AUTO' || raw.tier === 'CUSTOM' || TIERS[raw.tier]) out.tier = raw.tier;
    if (raw.upscale === 'off' || raw.upscale === 'spatial') out.upscale = raw.upscale;
    for (const k of BOOL) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  }
  return out;
}
/** Effect tiers (follow the graphics preset names). They only touch effects, never the colour filter. */
export const TIERS = {
  'VERY LOW': { bloom: false, vignette: 0, grain: 0, sharpen: 0, chroma: 0, aa: false },
  LOW: { bloom: true, bloomQuality: 0, bloomIntensity: 0.35, bloomThreshold: 1.1, vignette: 0.15, grain: 0, sharpen: 0, chroma: 0, aa: false },
  MEDIUM: { bloom: true, bloomQuality: 1, bloomIntensity: 0.5, bloomThreshold: 1.0, vignette: 0.2, grain: 0, sharpen: 0.1, chroma: 0, aa: true },
  HIGH: { bloom: true, bloomQuality: 2, bloomIntensity: 0.6, bloomThreshold: 0.95, vignette: 0.25, grain: 0.02, sharpen: 0.2, chroma: 0, aa: true },
  ULTRA: { bloom: true, bloomQuality: 2, bloomIntensity: 0.7, bloomThreshold: 0.9, bloomRadius: 1.3, vignette: 0.3, grain: 0.03, sharpen: 0.3, chroma: 0.15, aa: true },
};
export const OFF = { bloom: false, vignette: 0, grain: 0, sharpen: 0, chroma: 0, aa: false };
/** Settings the pipeline really uses: tier OFF = no effects, AUTO = follows the Graphics preset, a tier name = that tier, CUSTOM = as set. The colour filter is never touched. */
export function effectiveVisuals(s, graphicsPreset) {
  if (s.tier === 'OFF') return clean({ ...s, ...OFF });
  if (s.tier === 'AUTO') return clean({ ...s, ...(TIERS[graphicsPreset] ?? TIERS.MEDIUM) });
  if (TIERS[s.tier]) return clean({ ...s, ...TIERS[s.tier] });
  return s;
}
export const applyTier = (s, name) => clean({ ...s, ...(TIERS[name] ?? {}) });

export const load = (storage) => { try { return clean(JSON.parse(storage.get('blockverse.visuals', 'null'))); } catch { return { ...DEFAULTS }; } };
export const save = (storage, s) => { try { storage.set('blockverse.visuals', JSON.stringify(s)); } catch { /* storage full: keep running */ } };

/** True when the frame needs the post pipeline (otherwise the original direct render path is used). */
export const needsPost = (s) => s.filter !== 'original' || s.bloom || s.vignette > 0 || s.grain > 0 || s.sharpen > 0 || s.chroma > 0 || s.aa
  || s.saturation !== 1 || s.contrast !== 1 || s.temperature !== 0;

/**
 * Adaptive quality: feeds frame times, steps the effect level down when the average frame time is over budget for a while and
 * back up when there is lots of headroom. Level 0 = as configured ... 4 = post pipeline off. The saved settings are never changed.
 */
export function createAdaptive({ budgetMs: initialBudget = 24, downAfter = 3, upAfter = 12 } = {}) {
  let budgetMs = initialBudget;
  let level = 0, sum = 0, n = 0, t = 0, calm = 0, bad = 0;
  return {
    get level() { return level; },
    setBudget(ms) { budgetMs = Math.max(16, ms); },
    reset() { level = 0; sum = n = t = calm = bad = 0; },
    /** ms: frame time, dt: seconds since last call. Returns true when the level changed. */
    push(ms, dt) {
      sum += ms; n++; t += dt; if (t < 1) return false;
      const avg = sum / n; sum = n = t = 0;
      if (avg > budgetMs) { calm = 0; if (++bad >= downAfter && level < 4) { level++; bad = 0; return true; } return false; }
      bad = 0;
      if (avg < budgetMs * 0.65) { if (++calm >= upAfter && level > 0) { level--; calm = 0; return true; } } else calm = 0;
      return false;
    },
  };
}
/** Settings after the adaptive level was applied. */
export function degrade(s, level) {
  if (level <= 0) return s;
  const o = { ...s };
  if (level >= 1) { o.bloomQuality = 0; o.grain = 0; o.chroma = 0; o.aa = false; }
  if (level >= 2) { o.bloom = false; o.sharpen = 0; }
  if (level >= 3) { o.vignette = 0; }
  return o;
}
