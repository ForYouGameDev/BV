/**
 * Colour filter presets. Pure data + maths (no Three.js), so it can be unit tested.
 * Every preset is a set of grading parameters; the original materials and textures are never touched, the grade is applied
 * to the finished frame only. NEUTRAL = identity.
 *   exposure  EV stops   brightness  additive   contrast  around 0.5   saturation  0 grey .. 2 vivid   gamma  >1 brighter mids
 *   temperature -1 cool .. 1 warm   tint -1 green .. 1 magenta   highlights / shadows  -1 .. 1   wb  [r,g,b] white-balance gain
 */
export const NEUTRAL = { exposure: 0, brightness: 0, contrast: 1, saturation: 1, gamma: 1, temperature: 0, tint: 0, highlights: 0, shadows: 0, wb: [1, 1, 1] };
const P = (o) => ({ ...NEUTRAL, ...o });
export const FILTERS = {
  original: { name: 'Original', ...NEUTRAL },
  vibrant: { name: 'Vibrant Colour', ...P({ saturation: 1.3, contrast: 1.08, brightness: 0.01, highlights: -0.05 }) },
  cinematic: { name: 'Cinematic', ...P({ contrast: 1.15, saturation: 0.9, temperature: 0.1, tint: -0.05, shadows: -0.15, highlights: -0.1, gamma: 0.97, wb: [1.02, 1, 0.96] }) },
  pastel: { name: 'Dreamy Pastel', ...P({ saturation: 0.75, contrast: 0.88, brightness: 0.06, gamma: 1.1, tint: 0.08, temperature: 0.03, shadows: 0.2 }) },
  fantasy: { name: 'Fantasy Magical', ...P({ saturation: 1.25, contrast: 1.05, temperature: -0.08, tint: 0.14, brightness: 0.02, wb: [1.03, 0.97, 1.06], highlights: 0.08 }) },
  mystical: { name: 'Mystical Blue', ...P({ saturation: 1.05, contrast: 1.08, temperature: -0.35, tint: 0.04, gamma: 1.02, wb: [0.93, 0.99, 1.1] }) },
  sunset: { name: 'Golden Sunset', ...P({ saturation: 1.15, contrast: 1.06, temperature: 0.4, tint: 0.03, exposure: 0.05, wb: [1.08, 1.0, 0.88] }) },
  tealorange: { name: 'Teal and Orange', ...P({ saturation: 1.12, contrast: 1.14, temperature: 0.18, tint: -0.14, shadows: -0.1, wb: [1.05, 1.0, 0.95] }) },
  natural: { name: 'Natural Realistic', ...P({ saturation: 0.95, contrast: 1.05, gamma: 1.0, temperature: 0.02, highlights: -0.08, shadows: 0.05 }) },
  autumn: { name: 'Autumn Warm', ...P({ saturation: 1.1, contrast: 1.04, temperature: 0.3, tint: 0.05, wb: [1.06, 1.0, 0.9], gamma: 0.98 }) },
  winter: { name: 'Cold Winter', ...P({ saturation: 0.85, contrast: 1.06, temperature: -0.3, brightness: 0.02, wb: [0.95, 1.0, 1.08], highlights: 0.05 }) },
  retro: { name: 'Retro Vintage', ...P({ saturation: 0.7, contrast: 0.92, temperature: 0.22, tint: 0.1, brightness: 0.04, gamma: 1.05, shadows: 0.25, wb: [1.05, 0.99, 0.9] }) },
  mono: { name: 'Black and White', ...P({ saturation: 0, contrast: 1.12, gamma: 1.0 }) },
  softbright: { name: 'Soft Bright', ...P({ saturation: 1.05, contrast: 0.94, exposure: 0.18, brightness: 0.02, shadows: 0.2, highlights: -0.15, gamma: 1.06 }) },
  deep: { name: 'Deep Contrast', ...P({ saturation: 1.1, contrast: 1.3, shadows: -0.25, highlights: 0.05, gamma: 0.95 }) },
};
export const FILTER_KEYS = Object.keys(FILTERS);

const lerp = (a, b, t) => a + (b - a) * t;
/**
 * Final grade = preset blended towards neutral by `intensity` (0..1), then the player's own saturation / contrast /
 * temperature sliders (multiplier / multiplier / offset) on top. Result is clamped to sane ranges.
 */
export function resolveGrade(filter, intensity = 1, user = {}) {
  const f = FILTERS[filter] ?? FILTERS.original, t = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
  const g = {};
  for (const k of Object.keys(NEUTRAL)) {
    if (k === 'wb') g.wb = [0, 1, 2].map((i) => lerp(1, f.wb[i], t));
    else g[k] = lerp(NEUTRAL[k], f[k], t);
  }
  g.saturation *= Number.isFinite(user.saturation) ? user.saturation : 1;
  g.contrast *= Number.isFinite(user.contrast) ? user.contrast : 1;
  g.temperature += Number.isFinite(user.temperature) ? user.temperature : 0;
  const c = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  g.exposure = c(g.exposure, -2, 2); g.brightness = c(g.brightness, -0.3, 0.3); g.contrast = c(g.contrast, 0.5, 1.8); g.saturation = c(g.saturation, 0, 2.2);
  g.gamma = c(g.gamma, 0.6, 1.6); g.temperature = c(g.temperature, -1, 1); g.tint = c(g.tint, -1, 1); g.highlights = c(g.highlights, -1, 1); g.shadows = c(g.shadows, -1, 1);
  g.wb = g.wb.map((v) => c(v, 0.5, 1.5));
  return g;
}
/** CPU reference of the shader grade (same formulas), used by tests. rgb 0..1 in, rgb out. */
export function applyGrade(rgb, g) {
  let [r, gg, b] = rgb.map((v) => v * 2 ** g.exposure);
  const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b, sm = (a, e, x) => { const t = Math.max(0, Math.min(1, (x - a) / (e - a))); return t * t * (3 - 2 * t); };
  const k = 1 + g.shadows * 0.5 * (1 - sm(0, 0.5, l)) + g.highlights * 0.5 * sm(0.5, 1, l);
  [r, gg, b] = [r * k + g.brightness, gg * k + g.brightness, b * k + g.brightness].map((v) => (v - 0.5) * g.contrast + 0.5);
  const grey = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
  [r, gg, b] = [grey + (r - grey) * g.saturation, grey + (gg - grey) * g.saturation, grey + (b - grey) * g.saturation];
  r *= g.wb[0]; gg *= g.wb[1]; b *= g.wb[2];
  r += g.temperature * 0.08 - g.tint * 0.025; b += -g.temperature * 0.08 - g.tint * 0.025; gg += g.tint * 0.05;
  return [r, gg, b].map((v) => Math.max(0, v) ** (1 / g.gamma));
}
