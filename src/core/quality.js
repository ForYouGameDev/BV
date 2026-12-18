/**
 * Graphics settings. A preset sets every value; each value can then be changed on its own,
 * which marks the preset as CUSTOM. Saved in localStorage.
 *   cloud   0-3  cloud layers and detail        weather  0-3  rain/snow/wind particle budget
 *   density 0.2-2 extra particle multiplier     scale    0.5-2 render resolution multiplier
 *   radius  2-10  view distance in chunks
 */
export const PRESETS = {
  LOW: { cloud: 0, weather: 0, density: 0.6, scale: 0.75, radius: 3 },
  MEDIUM: { cloud: 1, weather: 1, density: 1, scale: 1, radius: 4 },
  HIGH: { cloud: 2, weather: 2, density: 1, scale: 1.25, radius: 6 },
  ULTRA: { cloud: 3, weather: 3, density: 1.3, scale: 1.5, radius: 8 },
};
const LIMITS = { cloud: [0, 3, 1], weather: [0, 3, 1], density: [0.2, 2, 0], scale: [0.5, 2, 0], radius: [2, 10, 1] };

function clean(raw) {
  const out = {};
  for (const [key, [lo, hi, whole]] of Object.entries(LIMITS)) {
    const n = Number(raw?.[key]);
    if (Number.isFinite(n)) out[key] = Math.min(hi, Math.max(lo, whole ? Math.round(n) : n));
  }
  if (raw?.preset === 'CUSTOM' || PRESETS[raw?.preset]) out.preset = raw.preset;
  return out;
}

export function createQuality(storage, coarse = false) {
  const key = 'blockverse.quality';
  const first = coarse ? 'LOW' : 'MEDIUM';
  let values = { preset: first, ...PRESETS[first] };
  try { values = { ...values, ...clean(JSON.parse(storage.get(key, 'null'))) }; } catch { /* bad saved data: keep defaults */ }
  const listeners = new Set();
  const commit = () => { storage.set(key, JSON.stringify(values)); listeners.forEach((fn) => fn(values)); };

  return {
    get values() { return values; },
    set(name, value) {
      if (!(name in LIMITS)) return;
      values = { ...values, ...clean({ [name]: value }), preset: 'CUSTOM' };
      commit();
    },
    preset(name) {
      if (!PRESETS[name]) return;
      values = { preset: name, ...PRESETS[name] };
      commit();
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
