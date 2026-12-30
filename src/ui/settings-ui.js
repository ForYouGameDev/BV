/** Pause-menu settings organised into tabs (Graphics, Performance, Controls, Audio, Gameplay, Access).
 *  Existing controls are MOVED (same ids, same handlers); the only new settings are the ones implemented here:
 *  UI scale, text size, high contrast, reduced motion, simple panels, touch button size/opacity, debug line, crosshair. */
import { el, createTabs } from './kit.js';

export const UI_DEFAULTS = { scale: 1, text: 1, contrast: false, motion: false, flat: false, btn: 1, btnOpacity: 1, debug: true, crosshair: true };
const LIM = { scale: [0.8, 1.4], text: [0.9, 1.5], btn: [0.8, 1.5], btnOpacity: [0.3, 1] };

export function cleanUi(raw) {
  const out = { ...UI_DEFAULTS }; const r = raw && typeof raw === 'object' ? raw : {};
  for (const k of Object.keys(LIM)) if (typeof r[k] === 'number' && Number.isFinite(r[k])) out[k] = Math.max(LIM[k][0], Math.min(LIM[k][1], r[k]));
  for (const k of ['contrast', 'motion', 'flat', 'debug', 'crosshair']) if (typeof r[k] === 'boolean') out[k] = r[k];
  return out;
}
export function applyUi(s, root = document.documentElement) {
  const st = root.style; st.setProperty('--ui', s.scale); st.setProperty('--text', s.text); st.setProperty('--bs', s.btn); st.setProperty('--bo', s.btnOpacity);
  root.classList.toggle('hc', s.contrast); root.classList.toggle('rm', s.motion); root.classList.toggle('flat', s.flat);
  root.classList.toggle('no-debug', !s.debug); root.classList.toggle('no-cross', !s.crosshair);
}
export function loadUi(storage) { try { return cleanUi(JSON.parse(storage.get('bv.ui', '{}'))); } catch { return { ...UI_DEFAULTS }; } }

export function mountSettings({ storage }) {
  const panel = document.querySelector('#paused .panel'); if (!panel) return null;
  let s = loadUi(storage); applyUi(s);
  const save = (patch) => { s = cleanUi({ ...s, ...patch }); storage.set('bv.ui', JSON.stringify(s)); applyUi(s); sync(); };
  const syncs = [];
  const sync = () => syncs.forEach((f) => f());
  const mk = (id) => { const n = el('div', 'tab-pane'); n.dataset.pane = id; return n; };
  const panes = { graphics: mk('graphics'), perf: mk('perf'), controls: mk('controls'), audio: mk('audio'), play: mk('play'), access: mk('access') };
  const take = (pane, ...ids) => { for (const id of ids) { const n = document.getElementById(id); if (!n) continue; const lab = panel.querySelector(`label[for="${id}"]`); if (lab) pane.append(lab); pane.append(n); } };
  const row = (pane, label, node) => { const l = el('label', 'set-row'); l.append(el('span', '', label), node); pane.append(l); };
  const slider = (pane, key, label, min, max, step, fmt = (v) => `${Math.round(v * 100)}%`) => {
    const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; const v = el('b'); const w = el('span', 'set-s'); w.append(i, v);
    i.addEventListener('input', () => save({ [key]: Number(i.value) })); syncs.push(() => { i.value = s[key]; v.textContent = fmt(s[key]); }); row(pane, label, w);
  };
  const toggle = (pane, key, label, hint) => {
    const i = el('input'); i.type = 'checkbox'; i.addEventListener('change', () => save({ [key]: i.checked })); syncs.push(() => { i.checked = Boolean(s[key]); });
    const l = el('label', 'set-check'); l.append(i, el('span', '', label)); pane.append(l); if (hint) pane.append(el('small', '', hint));
  };
  const reset = (pane, keys, label) => { const b = el('button', 'set-reset', label); b.type = 'button'; b.addEventListener('click', () => save(Object.fromEntries(keys.map((k) => [k, UI_DEFAULTS[k]])))); pane.append(b); };

  // ---- Graphics: preset, graphics details, visual filters (mounted by main.js before this runs)
  take(panes.graphics, 'graphics', 'radius', 'gfx-menu', 'visuals-menu');
  // ---- Performance
  take(panes.perf, 'perf-menu');
  // ---- Controls (touch layout options are new and real; dragon controls moved here)
  panes.controls.append(el('small', '', 'Touch buttons (Break, Place, Jump...). Joystick and look area are unchanged.'));
  slider(panes.controls, 'btn', 'Button size', 0.8, 1.5, 0.05); slider(panes.controls, 'btnOpacity', 'Button opacity', 0.3, 1, 0.05);
  reset(panes.controls, ['btn', 'btnOpacity'], 'Reset control options');
  take(panes.controls, 'dragon-menu');
  // ---- Audio (existing sliders; underwater ones are pulled out of the swimming section)
  take(panes.audio, 'volume', 'uw-audio', 'uw-creature');
  panes.audio.append(el('small', '', 'Music and nature sound levels are in the main menu Settings.'));
  // ---- Gameplay
  take(panes.play, 'view', 'p-char', 'autosave', 'open-map');
  panes.play.append(el('div', 'set-h', 'HUD'));
  toggle(panes.play, 'debug', 'Show FPS and position line'); toggle(panes.play, 'crosshair', 'Show crosshair');
  reset(panes.play, ['debug', 'crosshair'], 'Reset HUD options');
  // ---- Accessibility
  slider(panes.access, 'scale', 'Menu and hotbar size', 0.8, 1.4, 0.05); slider(panes.access, 'text', 'Text size', 0.9, 1.5, 0.05);
  toggle(panes.access, 'contrast', 'High contrast', 'Solid dark panels and white borders.');
  toggle(panes.access, 'motion', 'Reduce motion', 'Turns off menu and button animations.');
  toggle(panes.access, 'flat', 'Simple panels (no blur)', 'Faster on weak phones.');
  reset(panes.access, ['scale', 'text', 'contrast', 'motion', 'flat'], 'Reset accessibility');

  const tabs = createTabs([
    { id: 'graphics', label: 'Graphics', node: panes.graphics }, { id: 'perf', label: 'Performance', node: panes.perf }, { id: 'controls', label: 'Controls', node: panes.controls },
    { id: 'audio', label: 'Audio', node: panes.audio }, { id: 'play', label: 'Gameplay', node: panes.play }, { id: 'access', label: 'Access', node: panes.access },
  ], { active: storage.get('bv.settingsTab', 'graphics') in panes ? storage.get('bv.settingsTab', 'graphics') : 'graphics', onChange: (id) => storage.set('bv.settingsTab', id) });
  // what is left in the panel (swimming details with the remaining underwater options) goes under Gameplay
  const swim = panel.querySelector('details:not(#gfx-menu):not(#dragon-menu):not(#perf-menu):not(#visuals-menu)'); if (swim) panes.play.append(swim);
  panel.querySelector('h2')?.after(tabs.el);
  sync();
  return { get settings() { return s; }, save, tabs };
}
