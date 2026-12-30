/** "Visual filters and effects" section inside the settings menu. Every change applies live (live preview) and is saved. */
import { FILTERS, FILTER_KEYS } from '../post/presets.js';
import { DEFAULTS, TIERS } from '../post/settings.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function mountVisualsUi({ after, get, set, stats, quality }) {
  const d = el('details'); d.id = 'visuals-menu'; d.append(el('summary', '', 'Visual filters and effects'));
  const refs = [];
  const row = (label, build) => { const l = el('label', 'vz-row'); l.append(el('span', '', label)); const c = build(); l.append(c.input ?? c); refs.push(c); d.append(l); return c; };
  const slider = (key, label, min, max, step) => row(label, () => { const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; const v = el('b'); const w = el('span', 'vz-s'); w.append(i, v);
    const sync = () => { i.value = get()[key]; v.textContent = Number(get()[key]).toFixed(2); }; i.addEventListener('input', () => { set({ [key]: Number(i.value), tier: key.startsWith('bloom') || ['vignette', 'grain', 'sharpen', 'chroma'].includes(key) ? 'CUSTOM' : get().tier }); sync(); }); sync(); w.input = w; w.sync = sync; return w; });
  const check = (key, label) => row(label, () => { const i = el('input'); i.type = 'checkbox'; i.addEventListener('change', () => set({ [key]: i.checked, tier: ['bloom', 'aa'].includes(key) ? 'CUSTOM' : get().tier })); i.sync = () => { i.checked = Boolean(get()[key]); }; i.sync(); return i; });
  const select = (key, label, options) => row(label, () => { const s = el('select'); for (const [v, t] of options) { const o = el('option', '', t); o.value = v; s.append(o); } s.addEventListener('change', () => set({ [key]: s.value })); s.sync = () => { s.value = get()[key]; }; s.sync(); return s; });

  d.append(el('div', 'vz-h', 'Resolution and upscaling'));
  if (quality) row('Render resolution', () => { const s = el('select'); for (const [v, t] of [[1, 'Native (100%)'], [0.9, 'Quality (90%)'], [0.77, 'Balanced (77%)'], [0.6, 'Performance (60%)']]) { const o = el('option', '', t); o.value = v; s.append(o); }
    s.addEventListener('change', () => quality.set('scale', Number(s.value))); s.sync = () => { const cur = quality.values.scale; let best = 0, bd = 9; [...s.options].forEach((o, i) => { const dd = Math.abs(Number(o.value) - cur); if (dd < bd) { bd = dd; best = i; } }); s.selectedIndex = best; }; s.sync(); return s; });
  select('upscale', 'Upscaler', [['off', 'Off (browser scaling)'], ['spatial', 'Spatial upscaler + sharpening']]);
  slider('upsharp', 'Upscale sharpening', 0, 1, 0.05);
  d.append(el('small', '', 'Spatial upscaling draws the world at the chosen resolution and enlarges it with edge-aware sharpening. It is not DLSS, FSR or temporal upscaling, which this game cannot use.'));
  d.append(el('div', 'vz-h', 'Colour filters'));
  select('filter', 'Filter', FILTER_KEYS.map((k) => [k, FILTERS[k].name]));
  slider('intensity', 'Filter strength', 0, 1, 0.05); slider('saturation', 'Saturation', 0, 2, 0.05); slider('contrast', 'Contrast', 0.5, 1.6, 0.05); slider('temperature', 'Temperature (cool - warm)', -0.5, 0.5, 0.05);
  d.append(el('div', 'vz-h', 'Effects'));
  select('tier', 'Effects level', [['OFF', 'Off (original look)'], ['AUTO', 'Auto (follows Graphics)'], ...Object.keys(TIERS).map((k) => [k, k]), ['CUSTOM', 'Custom']]);
  check('bloom', 'Bloom (glow of torches, lamps, lava, crystals)'); slider('bloomThreshold', 'Bloom threshold', 0.4, 2, 0.05); slider('bloomIntensity', 'Bloom intensity', 0, 2, 0.05); slider('bloomRadius', 'Bloom radius', 0.5, 2.5, 0.1);
  select('bloomQuality', 'Bloom quality', [[0, 'Low (quarter-res)'], [1, 'Medium'], [2, 'High']]);
  slider('vignette', 'Vignette', 0, 1, 0.05); slider('grain', 'Film grain', 0, 0.2, 0.01); slider('sharpen', 'Sharpening', 0, 1, 0.05); slider('chroma', 'Chromatic aberration', 0, 1, 0.05); check('aa', 'Anti-aliasing (FXAA-lite)');
  check('adaptive', 'Lower effects automatically when the game is slow');
  const info = el('small', 'vz-info'); d.append(info);
  const bar = el('div', 'vz-bar');
  const btn = (t, fn) => { const b = el('button', '', t); b.type = 'button'; b.addEventListener('click', fn); return b; };
  bar.append(btn('Original', () => { set({ filter: 'original', intensity: 1, saturation: 1, contrast: 1, temperature: 0 }); refresh(); }), btn('Reset all', () => { set({ ...DEFAULTS }); refresh(); }));
  d.append(bar, el('small', '', 'Changes apply live and are saved automatically. Not available yet: ambient occlusion, depth of field, reflections, motion blur, light shafts.'));
  function refresh() {
    for (const r of refs) { (r.sync ?? r.input?.sync)?.(); if (r.sync) continue; }
    for (const r of refs) r.sync?.();
    const s = stats(); info.textContent = s.active ? `Post pipeline: ${s.passes} passes, ${s.halfFloat ? 'HDR (half float)' : 'LDR'} buffers${s.level ? `, auto-reduced (level ${s.level})` : ''}` : 'Post pipeline off: original rendering path';
  }
  d.addEventListener('toggle', refresh);
  after.after(d);
  return { refresh, el: d };
}
