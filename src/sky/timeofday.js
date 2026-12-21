/** Sun, moon and sky colours for a 24 hour clock. Pure maths, no rendering. */
const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mixV = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };

/** Sun rises in the east (+x) at 06:00, is highest at 12:00, sets in the west at 18:00. */
export function sunDirection(hours) {
  const a = (hours - 6) / 24 * TAU;
  return norm([Math.cos(a), Math.sin(a), 0.28]);
}

/** The moon follows its own path: roughly opposite the sun but drifting from night to night. */
export function moonDirection(hours, dayCount = 0) {
  const a = (hours - 6) / 24 * TAU + Math.PI + 0.55 * Math.sin(dayCount * 0.9 + 1);
  return norm([Math.cos(a), Math.sin(a), -0.3]);
}

/** 0 = new moon, 0.5 = full moon, repeating every 8 days. */
export const moonPhase = (dayCount) => (((dayCount % 8) + 8) % 8) / 8;
export const moonFullness = (phase) => (1 - Math.cos(phase * TAU)) / 2;

// Sky colours by sun elevation (sine of the angle above the horizon).
const KEYS = [
  { s: -0.30, zen: [0.012, 0.018, 0.060], hor: [0.030, 0.045, 0.110] },
  { s: -0.14, zen: [0.030, 0.040, 0.130], hor: [0.090, 0.090, 0.210] },
  { s: -0.06, zen: [0.110, 0.110, 0.320], hor: [0.480, 0.280, 0.480] },  // pink and purple twilight
  { s: 0.00, zen: [0.180, 0.250, 0.560], hor: [0.980, 0.520, 0.280] },   // orange sunrise / sunset
  { s: 0.10, zen: [0.200, 0.380, 0.760], hor: [1.000, 0.740, 0.470] },   // golden hour
  { s: 0.30, zen: [0.120, 0.340, 0.800], hor: [0.700, 0.820, 0.960] },
  { s: 0.80, zen: [0.070, 0.250, 0.720], hor: [0.600, 0.780, 0.950] },
];

function sampleKeys(s) {
  if (s <= KEYS[0].s) return { zen: KEYS[0].zen, hor: KEYS[0].hor };
  for (let i = 1; i < KEYS.length; i++) {
    if (s <= KEYS[i].s) {
      const t = (s - KEYS[i - 1].s) / (KEYS[i].s - KEYS[i - 1].s);
      return { zen: mixV(KEYS[i - 1].zen, KEYS[i].zen, t), hor: mixV(KEYS[i - 1].hor, KEYS[i].hor, t) };
    }
  }
  const last = KEYS[KEYS.length - 1];
  return { zen: last.zen, hor: last.hor };
}

/**
 * Everything the renderer needs for one moment.
 * opts: { moonBrightness: 0..2 }
 */
export function skyState(hours, dayCount = 0, opts = {}) {
  const moonBrightness = opts.moonBrightness ?? 1;
  const sunDir = sunDirection(hours), moonDir = moonDirection(hours, dayCount);
  const s = sunDir[1];
  const phase = moonPhase(dayCount), fullness = moonFullness(phase);

  const keys = sampleKeys(s);
  const twilight = Math.exp(-(((s + 0.02) / 0.10) ** 2));
  // Sunrise leans pink, sunset leans deep orange.
  const morning = hours < 12;
  const horizon = mixV(keys.hor, morning ? [1.0, 0.62, 0.66] : [1.0, 0.46, 0.20], twilight * 0.28);

  const sunI = smooth(-0.04, 0.3, s);                  // how strong the sun is
  const day = smooth(-0.12, 0.25, s);                   // 0 at night, 1 in full day
  const night = 1 - smooth(-0.20, -0.02, s);
  const moonUp = smooth(-0.05, 0.25, moonDir[1]);
  const moonLight = moonUp * moonBrightness * (0.35 + 0.65 * fullness);

  const sunColor = mixV([1.0, 0.56, 0.26], [1.0, 0.96, 0.88], smooth(0.0, 0.4, s));
  const tintDay = mixV([1.0, 0.72, 0.5], [1, 1, 1], smooth(0.0, 0.35, s));
  const tintNight = [0.22, 0.29, 0.48].map((c) => c * (0.85 + 0.6 * moonLight));
  const tint = mixV(tintNight, tintDay.map((c) => c * (0.8 + 0.2 * sunI)), day);

  return {
    hours, sunDir, moonDir, sunElevation: s, phase, fullness,
    zenith: keys.zen, horizon, sunColor, tint,
    sunIntensity: sunI, day, night, twilight, moonLight,
    moonVisible: smooth(-0.03, 0.04, moonDir[1]),
    starAlpha: Math.pow(night, 1.5),
  };
}
