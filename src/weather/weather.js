/**
 * WeatherManager: a state machine that glides between presets instead of switching.
 * Pure logic (no rendering), so it can be unit tested and saved.
 */
import { hashSeed } from '../core/noise.js';
import { KEYS, ORDER, WEATHER, scaled } from './presets.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (t) => t * t * (3 - 2 * t);
const lerpAngle = (a, b, t) => a + (((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI) * t;
// Rain, snow, lightning and tornadoes start late and stop early, like real weather.
const LAGGING = new Set(['rain', 'snow', 'lightning', 'tornado']);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash1 = (n, seed) => { const v = Math.sin((n + seed) * 127.1) * 43758.5453; return v - Math.floor(v); };
const smoothNoise = (x, seed) => { // 1D value noise in -1..1
  const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
  return lerp(hash1(i, seed), hash1(i + 1, seed), t) * 2 - 1;
};

// What can follow what in automatic weather (weights).
const NEXT = {
  clear: { partly: 5, clear: 1, overcast: 1, fog: 0.4, snow: 0.2 },
  partly: { clear: 3, overcast: 3, lightRain: 1.2, partly: 0.5 },
  overcast: { lightRain: 3, partly: 2, clear: 1, fog: 1, snow: 1 },
  lightRain: { overcast: 2, heavyRain: 2, partly: 2, clear: 1 },
  heavyRain: { lightRain: 3, thunderstorm: 2, overcast: 2 },
  thunderstorm: { heavyRain: 3, lightRain: 2, overcast: 1 },
  fog: { clear: 3, partly: 2, overcast: 1 },
  mist: { clear: 4, partly: 2, fog: 0.5 },
  snow: { overcast: 2, blizzard: 1.5, partly: 2, clear: 1 },
  blizzard: { snow: 3, overcast: 1 },
  tornado: { thunderstorm: 3, heavyRain: 1 },
};

export function createWeather({ seed = 'blockverse', auto = true, autoTornado = false } = {}) {
  const rng = mulberry32(hashSeed(String(seed)));
  let type = 'clear', target = 'clear', intensity = 1, duration = 25, progress = 1;
  let from = scaled('clear'), to = scaled('clear'), raw = { ...to };
  let windDir = rng() * TAU, windFrom = windDir, windTo = windDir, time = 0;
  let autoOn = auto, autoTimer = 240 + rng() * 240, lightningTimer = 8;
  const overrides = {};
  let bias = null;           // optional (name) => weight multiplier, set by the biome system
  const events = [];
  let values = { ...raw, windDir };

  function begin(name, nextIntensity, seconds) {
    from = { ...raw };
    to = scaled(name, nextIntensity);
    target = name;
    intensity = nextIntensity;
    duration = Math.max(0.05, seconds);
    progress = 0;
    windFrom = windDir;
    windTo = windDir + (rng() - 0.5) * 1.6; // the wind turns as the weather changes
  }

  function pickNext(hours) {
    const table = { ...(NEXT[type] ?? NEXT.clear) };
    if (hours >= 4.5 && hours <= 8.5 && type !== 'mist') table.mist = 2;
    if (autoTornado && type === 'thunderstorm') table.tornado = 1.2;
    const entries = Object.entries(table).filter(([k]) => k !== 'tornado' || autoTornado).map(([k, w]) => [k, w * (bias ? Math.max(0.02, bias(k)) : 1)]);
    let roll = rng() * entries.reduce((s, [, w]) => s + w, 0);
    for (const [name, w] of entries) { roll -= w; if (roll <= 0) return name; }
    return entries[0][0];
  }

  const api = {
    get values() { return values; },
    get type() { return type; },
    get target() { return target; },
    get intensity() { return intensity; },
    get duration() { return duration; },
    get progress() { return progress; },
    get auto() { return autoOn; },
    get windDir() { return values.windDir; },
    get overrides() { return { ...overrides }; },

    /** Start gliding to a preset. Clears manual overrides. */
    set(name, { intensity: amount = 1, duration: seconds = 25, instant = false } = {}) {
      if (!WEATHER[name]) throw new Error(`Unknown weather: ${name}`);
      for (const k of Object.keys(overrides)) delete overrides[k];
      begin(name, clamp01(amount), instant ? 0.05 : seconds);
      if (instant) api.update(0.1);
    },
    setIntensity(amount) { begin(target, clamp01(amount), Math.min(duration, 3)); },
    setDuration(seconds) { duration = Math.max(0.05, seconds); },
    setAuto(on) { autoOn = Boolean(on); },
    /** fn(name) multiplies how likely each preset is in automatic weather (null removes it). */
    setBias(fn) { bias = typeof fn === 'function' ? fn : null; },
    setAutoTornado(on) { autoTornado = Boolean(on); },
    override(key, value) {
      if (value === null || value === undefined) delete overrides[key];
      else overrides[key] = value;
    },
    clearOverrides() { for (const k of Object.keys(overrides)) delete overrides[k]; },

    /** Queue a lightning strike: { distance (m), azimuth (rad) } or { x, z } in the world. */
    strike(opts = {}) { events.push({ type: 'lightning', distance: 250, azimuth: rng() * TAU, ...opts }); },
    drainEvents() { return events.splice(0); },

    update(dt, { hours = 12 } = {}) {
      time += dt;
      progress = Math.min(1, progress + dt / duration);
      const e = ease(progress);
      for (const k of KEYS) {
        const rising = to[k] >= from[k];
        const t = LAGGING.has(k) ? (rising ? e * e : 1 - (1 - e) * (1 - e)) : e;
        raw[k] = lerp(from[k], to[k], t);
      }
      if (progress >= 0.5) type = target;
      windDir = lerpAngle(windFrom, windTo, e);

      values = { ...raw };
      const gust = 0.25 * smoothNoise(time * 0.17, 3) + 0.12 * smoothNoise(time * 0.9, 9);
      values.wind = Math.max(0, raw.wind * (1 + gust));
      values.windDir = windDir + 0.12 * smoothNoise(time * 0.11, 5);
      for (const [k, v] of Object.entries(overrides)) values[k] = v;

      if (autoOn && progress >= 1 && values.tornado < 0.05) {
        autoTimer -= dt;
        if (autoTimer <= 0) {
          autoTimer = 240 + rng() * 240;
          begin(pickNext(hours), 0.5 + rng() * 0.5, 40 + rng() * 40);
        }
      }
      if (values.lightning > 0.02) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          lightningTimer = lerp(40, 6, values.lightning) * (0.5 + rng());
          events.push({ type: 'lightning', distance: 150 + rng() * rng() * 1500, azimuth: rng() * TAU });
        }
      }
    },

    serialize() {
      return { v: 1, type, target, intensity, duration, progress, from, to, windDir, windFrom, windTo, time, auto: autoOn, autoTimer, autoTornado };
    },
    restore(data) {
      if (!data || typeof data !== 'object') return;
      const num = (v, d) => (Number.isFinite(v) ? v : d);
      const safe = (obj, fallback) => Object.fromEntries(KEYS.map((k) => [k, num(obj?.[k], fallback[k])]));
      target = WEATHER[data.target] ? data.target : 'clear';
      type = WEATHER[data.type] ? data.type : target;
      intensity = clamp01(num(data.intensity, 1));
      duration = Math.max(0.05, num(data.duration, 25));
      progress = clamp01(num(data.progress, 1));
      to = safe(data.to, scaled(target, intensity));
      from = safe(data.from, to);
      raw = { ...to };
      windDir = windFrom = windTo = num(data.windDir, windDir);
      windFrom = num(data.windFrom, windDir);
      windTo = num(data.windTo, windDir);
      time = num(data.time, 0);
      autoOn = data.auto ?? autoOn;
      autoTimer = num(data.autoTimer, autoTimer);
      autoTornado = Boolean(data.autoTornado);
      api.update(0);
    },
  };
  api.update(0);
  return api;
}

export { ORDER };
