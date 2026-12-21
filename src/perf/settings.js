/**
 * PerformanceSettings: the player's performance options, saved in localStorage.
 *
 *   auto          adaptive optimisation (lowers and restores quality by itself while playing)
 *   adaptiveRes   the adaptive manager may lower the render resolution
 *   batterySaver  30 FPS cap, slightly lower resolution, view distance and particles
 *   fpsTarget     30 | 45 | 60 | 90 | 120 frame cap (the screen may limit it further)
 *   entityDistance  dragons farther than this (blocks) are not drawn and are simulated less often
 *   backgroundSim 0 low | 1 normal | 2 high: how often distant or minor jobs run
 *   chunkBudget   ms per frame the game may spend turning finished chunks into geometry
 *   workers       0 = automatic, 1-4 = fixed (used the next time a world starts)
 *   overlay/graph developer performance overlay and its frame-time graph
 */
export const DEFAULTS = {
  auto: true, adaptiveRes: true, batterySaver: false, fpsTarget: 60,
  entityDistance: 300, backgroundSim: 1, chunkBudget: 4, workers: 0,
  overlay: false, graph: true, firstRunDone: false,
};
export const LIMITS = {
  fpsTarget: [30, 120, 1], entityDistance: [64, 600, 1], backgroundSim: [0, 2, 1], chunkBudget: [1, 12, 1], workers: [0, 4, 1],
};
const BOOLS = ['auto', 'adaptiveRes', 'batterySaver', 'overlay', 'graph', 'firstRunDone'];
const FPS_STEPS = [30, 45, 60, 90, 120];

export function cleanSettings(raw) {
  const out = {};
  for (const k of BOOLS) if (typeof raw?.[k] === 'boolean') out[k] = raw[k];
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    const n = Number(raw?.[k]);
    if (Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, Math.round(n)));
  }
  if (out.fpsTarget !== undefined) out.fpsTarget = FPS_STEPS.reduce((a, b) => (Math.abs(b - out.fpsTarget) < Math.abs(a - out.fpsTarget) ? b : a));
  return out;
}

export function createPerfSettings(storage) {
  const key = 'blockverse.perf';
  let values = { ...DEFAULTS };
  try { values = { ...values, ...cleanSettings(JSON.parse(storage.get(key, 'null'))) }; } catch { /* bad saved data */ }
  const listeners = new Set();
  const commit = () => { storage.set(key, JSON.stringify(values)); listeners.forEach((fn) => fn(values)); };
  return {
    get values() { return values; },
    /** The frame rate cap actually used (battery saver caps it at 30). */
    get effectiveFps() { return values.batterySaver ? Math.min(30, values.fpsTarget) : values.fpsTarget; },
    set(name, value) {
      if (!(name in DEFAULTS)) return;
      const next = { ...values, ...cleanSettings({ [name]: value }) };
      if (next[name] === values[name]) return;
      values = next; commit();
    },
    /** Back to the recommended defaults (keeps the "first run done" flag). */
    restore() { values = { ...DEFAULTS, firstRunDone: true }; commit(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
