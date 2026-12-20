/**
 * AdaptivePerformanceManager.
 *
 * First launch: runBenchmark() times real world work on this device and recommendPreset() turns
 * that plus device hints into a starting profile.
 *
 * While playing: evaluate() is called about once a second with recent frame times. If frames stay
 * slower than the target for several seconds it goes one level down (lower resolution, then
 * shorter view distance, then fewer particles). After a long calm stretch it tries one level up.
 *
 * Anti-flapping rules:
 *  - hysteresis: slow means > 115% of the frame budget, calm means <= 108%
 *  - cooldown: at least 5 s between lowering, 15 s before raising
 *  - raising needs 30 s of calm; if a raise is followed by a drop within 20 s, that level is
 *    not tried again for 2 minutes
 *  - the resolution change is eased, not jumped
 *
 * It only ever lowers what the player chose (quality.setModifier) and never writes the saved
 * settings. Real battery or temperature sensors are not available to web pages, so "pressure"
 * is inferred from how long the lowest levels have been needed.
 */
export const LEVELS = [
  { scale: 1, radius: 0, density: 1 },
  { scale: 0.9, radius: 0, density: 1 },
  { scale: 0.8, radius: 0, density: 1 },
  { scale: 0.75, radius: 1, density: 1 },
  { scale: 0.65, radius: 1, density: 0.6 },
  { scale: 0.55, radius: 2, density: 0.6 },
  { scale: 0.5, radius: 3, density: 0.4 },
];
const BATTERY = { scale: 0.85, radius: 1, density: 0.6 };

const PRESET_ORDER = ['VERY LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

/** Device hints and the benchmark time (ms for generating 9 chunks and meshing one) to a preset name. */
export function recommendPreset({ cpuMs = 30, cores = 4, memoryGB = 4, coarse = false, pixels = 1e6 } = {}) {
  let s = cpuMs < 8 ? 3 : cpuMs < 16 ? 2.2 : cpuMs < 30 ? 1.4 : cpuMs < 60 ? 0.6 : 0;
  s += cores >= 8 ? 2 : cores >= 6 ? 1.5 : cores >= 4 ? 1 : 0.3;
  s += memoryGB >= 8 ? 1.5 : memoryGB >= 4 ? 0.8 : 0;
  if (coarse) s -= 1;
  if (pixels > 2.5e6) s -= 0.7;
  const i = s <= 1.4 ? 0 : s <= 2.8 ? 1 : s <= 4.6 ? 2 : s <= 6.2 ? 3 : 4;
  return PRESET_ORDER[i];
}

/** Times terrain generation and meshing on this device. Returns milliseconds. */
export function runBenchmark({ generator, meshChunk, now = () => performance.now() }) {
  const t0 = now();
  const chunks = new Map();
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) chunks.set(`${x},${z}`, generator.generateChunk(x, z));
  meshChunk((dx, dz) => chunks.get(`${dx},${dz}`));
  return now() - t0;
}

export function createAdaptive({ perf, quality, maxLevel = LEVELS.length - 1, log = () => {} }) {
  let level = 0, t = 0, lastChange = -999, badFor = 0, goodFor = 0, restoredAt = -999, maxFor = 0;
  const failedUntil = [];
  const current = { scale: 1, radius: 0, density: 1 };
  const history = [];   // { t, level, reason }
  let batteryLow = false;

  const target = () => LEVELS[level];
  function limits() {
    const p = perf.values, tgt = target(), out = { scale: 1, radius: 0, density: 1 };
    if (p.auto) {
      out.scale = p.adaptiveRes ? tgt.scale : 1; out.radius = tgt.radius; out.density = tgt.density;
    }
    if (p.batterySaver || (p.auto && batteryLow)) {
      out.scale *= BATTERY.scale; out.radius = Math.max(out.radius, BATTERY.radius); out.density = Math.min(out.density, BATTERY.density);
    }
    return out;
  }
  /** Moves the applied modifier toward its goal (resolution eases; the rest steps). Returns true if it changed. */
  function apply(dt) {
    const goal = limits();
    const rate = 0.12;   // scale units per second
    const d = goal.scale - current.scale;
    current.scale = Math.abs(d) <= rate * dt ? goal.scale : current.scale + Math.sign(d) * rate * dt;
    current.radius = goal.radius; current.density = goal.density;
    const rounded = { scale: Math.round(current.scale * 50) / 50, radius: current.radius, density: current.density };
    const before = quality.modifier;
    if (before.scale !== rounded.scale || before.radius !== rounded.radius || before.density !== rounded.density) { quality.setModifier(rounded); return true; }
    return false;
  }

  const api = {
    /** Call every frame with the frame time in seconds (cheap): eases the resolution. */
    update(dt) { t += dt; apply(dt); },
    /**
     * Call about once a second with the recent average and 95th percentile frame time (ms).
     * Returns 'down', 'up' or null.
     */
    evaluate(avgMs, p95Ms, periodSeconds = 1) {
      const p = perf.values;
      if (!p.auto) { badFor = goodFor = 0; return null; }
      const budget = 1000 / perf.effectiveFps;
      const bad = avgMs > budget * 1.15 || p95Ms > budget * 2.2;
      const good = avgMs <= budget * 1.08 && p95Ms <= budget * 1.6;
      if (bad) { badFor += periodSeconds; goodFor = 0; }
      else if (good) { goodFor += periodSeconds; badFor = Math.max(0, badFor - periodSeconds); }
      else { goodFor = 0; }
      maxFor = level >= maxLevel ? maxFor + periodSeconds : 0;

      if (badFor >= 3 && t - lastChange >= 5 - 1e-6 && level < maxLevel) {
        if (t - restoredAt < 20) failedUntil[level] = t + 120;   // the level we just went back to did not hold
        level++; lastChange = t; badFor = 0; goodFor = 0;
        history.push({ t, level, reason: `avg ${avgMs.toFixed(1)} ms vs ${budget.toFixed(1)} ms budget` });
        log(`quality level ${level}`);
        return 'down';
      }
      if (goodFor >= 30 && level > 0 && t - lastChange >= 15 - 1e-6 && (failedUntil[level - 1] ?? 0) <= t) {
        level--; lastChange = t; goodFor = 0; restoredAt = t;
        history.push({ t, level, reason: 'calm for 30 s' });
        log(`quality level ${level}`);
        return 'up';
      }
      return null;
    },
    /** Feeds the Battery Status API when the browser has it (many do not). */
    setBattery({ level: charge, charging }) { batteryLow = !charging && charge <= 0.15; },
    reset() { level = 0; badFor = goodFor = 0; lastChange = -999; failedUntil.length = 0; quality.setModifier({}); Object.assign(current, { scale: 1, radius: 0, density: 1 }); },
    get level() { return level; },
    get history() { return history.slice(-8); },
    /** 'normal', 'elevated' or 'high': how long the lowest levels have been needed (inferred, not a sensor). */
    get pressure() { return maxFor > 60 ? 'high' : level >= 4 || maxFor > 0 ? 'elevated' : 'normal'; },
    get batteryLow() { return batteryLow; },
    current,
  };
  return api;
}
