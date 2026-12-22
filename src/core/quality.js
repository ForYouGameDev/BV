/**
 * Graphics settings. A preset sets every value; each value can then be changed on its own,
 * which marks the preset as CUSTOM. Saved in localStorage.
 *   cloud   0-3  cloud layers and detail        weather  0-3  rain/snow/wind particle budget
 *   density 0.2-2 extra particle multiplier     scale    0.5-2 render resolution multiplier
 *   radius  2-10  view distance in chunks
 *   shadows 0-3   sun/moon shadows: off, low, medium, high
 *   shadowDark 0.1-1 how dark shadows are
 *   veg     1-8   plant draw distance in chunks    vegAnim 0/1  plants sway and bend

 *   animals 0-1.5 wildlife amount (0 = no animals)
 *   plants  0.1-1 share of flowers/grass that is drawn      trees 0-2  tree quality (0 thin leaves, 2 full)
 */
export const PRESETS = {
  'VERY LOW': { cloud: 0, weather: 0, density: 0.4, scale: 0.6, radius: 2, veg: 1, vegAnim: 0, plants: 0.3, trees: 0, shadows: 0, shadowDark: 0.6, shadowTrees: 0, animals: 0.2, farDist: 0 },
  LOW: { cloud: 0, weather: 0, density: 0.6, scale: 0.75, radius: 3, veg: 2, vegAnim: 0, plants: 0.5, trees: 0, shadows: 0, shadowDark: 0.6, shadowTrees: 0, animals: 0.4, farDist: 0 },
  MEDIUM: { cloud: 1, weather: 1, density: 1, scale: 1.2, radius: 6, veg: 4, vegAnim: 1, plants: 0.8, trees: 1, shadows: 1, shadowDark: 0.6, shadowTrees: 0, animals: 0.7, farDist: 384 },
  HIGH: { cloud: 2, weather: 2, density: 1, scale: 1.25, radius: 6, veg: 5, vegAnim: 1, plants: 1, trees: 2, shadows: 2, shadowDark: 0.6, shadowTrees: 0, animals: 1, farDist: 640 },
  ULTRA: { cloud: 3, weather: 3, density: 1.3, scale: 1.5, radius: 8, veg: 7, vegAnim: 1, plants: 1, trees: 2, shadows: 3, shadowDark: 0.6, shadowTrees: 0, animals: 1.3, farDist: 1024 },
};
const LIMITS = { cloud: [0, 3, 1], weather: [0, 3, 1], density: [0.2, 2, 0], scale: [0.5, 2, 0], radius: [2, 10, 1], veg: [1, 8, 1], vegAnim: [0, 1, 1], plants: [0.1, 1, 0], trees: [0, 2, 1], shadows: [0, 3, 1], shadowDark: [0.1, 1, 0], shadowTrees: [0, 1, 1], animals: [0, 1.5, 0], farDist: [0, 2048, 0] };

function clean(raw) {
  const out = {};
  for (const [key, [lo, hi, whole]] of Object.entries(LIMITS)) {
    const n = Number(raw?.[key]);
    if (Number.isFinite(n)) out[key] = Math.min(hi, Math.max(lo, whole ? Math.round(n) : n));
  }
  if (raw?.preset === 'CUSTOM' || raw?.preset === 'AUTO' || PRESETS[raw?.preset]) out.preset = raw.preset;
  return out;
}

/**
 * Graphics settings with two layers:
 *   base      what the player chose (saved, never changed by automatic optimisation)
 *   modifier  a temporary reduction from the adaptive manager or battery saver:
 *             { scale: multiplier, radius: chunks to subtract, density: multiplier }
 * `values` is base with the modifier applied, so every system just reads quality.values.
 * Profile 'AUTO' means "starting values picked by the device benchmark".
 */
export function createQuality(storage, coarse = false) {
  const key = 'blockverse.quality';
  const first = 'MEDIUM';          // everyone starts on Medium (radius 6, resolution 120%, tree leaves medium)
  let base = { preset: first, ...PRESETS[first] };
  try { base = { ...base, ...clean(JSON.parse(storage.get(key, 'null'))) }; } catch { /* bad saved data: keep defaults */ }
  let mod = { scale: 1, radius: 0, density: 1 };
  let effective = null;
  const listeners = new Set();
  const compute = () => {
    const out = { ...base };
    out.scale = Math.min(LIMITS.scale[1], Math.max(0.4, base.scale * mod.scale));
    out.radius = Math.max(LIMITS.radius[0], Math.min(base.radius, base.radius - mod.radius));
    out.density = Math.max(LIMITS.density[0], base.density * mod.density);
    out.veg = Math.max(1, Math.min(base.veg, out.radius));
    return out;
  };
  const refresh = () => { effective = compute(); };
  const commit = () => { storage.set(key, JSON.stringify(base)); refresh(); listeners.forEach((fn) => fn(effective)); };
  refresh();

  return {
    get values() { return effective; },
    get base() { return base; },
    get modifier() { return mod; },
    set(name, value) {
      if (!(name in LIMITS)) return;
      base = { ...base, ...clean({ [name]: value }), preset: 'CUSTOM' };
      commit();
    },
    /** Picks a profile. For 'AUTO', `from` names the preset whose values it starts with. */
    preset(name, from) {
      if (name === 'AUTO') base = { ...PRESETS[from] ?? PRESETS[first], preset: 'AUTO' };
      else if (PRESETS[name]) base = { preset: name, ...PRESETS[name] };
      else return;
      commit();
    },
    /** Temporary reduction (adaptive optimisation, battery saver). Not saved. */
    setModifier(next) {
      const m = { scale: next.scale ?? 1, radius: next.radius ?? 0, density: next.density ?? 1 };
      if (m.scale === mod.scale && m.radius === mod.radius && m.density === mod.density) return;
      mod = m; refresh(); listeners.forEach((fn) => fn(effective));
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
