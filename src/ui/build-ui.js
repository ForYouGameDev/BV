/**
 * Building Mode panel: mass-placement tools with a pooled instanced preview, block count, Survival cost, undo / redo,
 * region selection with copy / cut / paste / rotate / mirror, and a blueprint library (localStorage + export / import text).
 * All rules live in src/build/*; this file only collects input and draws.
 */
import * as THREE from 'three';
import { BLOCKS, ID } from '../blocks/registry.js';
import { TOOLS, generate, vecs } from '../build/shapes.js';
import { regionOf, regionSize, copy, rotateClip, mirrorClip, pasteCells, clipCount, serializeClip, deserializeClip, exportText, importText } from '../build/clipboard.js';
import { target } from '../player/interaction.js';
import { facingOf } from '../blocks/shapes.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const LIB_KEY = 'blockverse.blueprints', MAX_PREVIEW = 4096, BIG = 400;

export function createBuildUi({ scene, voxels, getPlayer, getMaterial, getEditor, mode, message, onChange }) {
  const st = { tool: 'wall', W: 8, H: 4, L: 8, hollow: false, solid: false, overhang: 0, replace: false, anchor: null, lockFacing: null, b: null, selA: null, selB: null, clip: null, open: false };
  const btn = el('button', 'bd-btn', 'Build'); btn.type = 'button';
  const panel = el('div', 'bd-panel'); panel.hidden = true;
  document.getElementById('hud').append(btn); document.body.append(panel);

  // ---- pooled preview: one InstancedMesh (blocks to place) + one selection box
  const cube = new THREE.BoxGeometry(1.01, 1.01, 1.01);
  const pmat = new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: 0.32, depthWrite: false });
  const prev = new THREE.InstancedMesh(cube, pmat, MAX_PREVIEW); prev.count = 0; prev.frustumCulled = false; prev.renderOrder = 9; scene.add(prev);
  const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x55ccff, depthTest: false, transparent: true })); selBox.visible = false; selBox.renderOrder = 10; scene.add(selBox);
  const m4 = new THREE.Matrix4();

  let plan = null, planKey = '', lastInfo = '', dirty = true;
  const currentFacing = () => st.lockFacing ?? facingOf(-Math.sin(getPlayer().yaw), -Math.cos(getPlayer().yaw));
  function liveSpot() { const p = getPlayer(), h = target(p, voxels); return h && h.normal.some(Boolean) ? h.block.map((c, i) => c + h.normal[i]) : null; }

  /** The cell list for the active tool: [x,y,z,id]. */
  function cells() {
    const id = getMaterial(); if (id == null) return { list: [], why: 'Select a block in the hotbar' };
    const a = st.anchor ?? liveSpot(); if (!a) return { list: [], why: 'Aim at a block' };
    const f = currentFacing();
    if (st.tool === 'paste') return st.clip ? { list: pasteCells(st.clip, a), a } : { list: [], why: 'Nothing copied' };
    const raw = generate(st.tool, { anchor: a, b: st.b, facing: f, W: st.W, H: st.H, L: st.L, hollow: st.hollow, solid: st.solid, overhang: st.overhang });
    return { list: raw.map(([x, y, z]) => [x, y, z, id]), a };
  }
  function refreshPlan() {
    const c = cells(); const ed = getEditor();
    plan = c.why ? null : ed.plan(c.list, { replace: st.replace && mode() === 'creative', player: getPlayer() });
    if (plan) plan.all = c.list;
    const show = plan ? plan.cells : [];
    const n = Math.min(show.length, MAX_PREVIEW);
    for (let i = 0; i < n; i++) { m4.makeTranslation(show[i][0] + 0.5, show[i][1] + 0.5, show[i][2] + 0.5); prev.setMatrixAt(i, m4); }
    prev.count = n; prev.instanceMatrix.needsUpdate = true;
    const ok = plan && plan.blocks > 0 && plan.affordable; pmat.color.set(ok ? 0x66ff66 : 0xff5555);
    let info = c.why ?? `${plan.blocks} blocks` + (plan.skipped.blocked ? ` (${plan.skipped.blocked} occupied)` : '') + (plan.skipped.range ? ` (${plan.skipped.range} out of range)` : '');
    if (plan && mode() === 'survival' && plan.missing.length) info += ` - need ${plan.missing.map((m) => `${m.need - m.have} more ${BLOCKS[m.item].name}`).join(', ')}`;
    if (plan && plan.blocks > MAX_PREVIEW) info += ' (preview shows the first ' + MAX_PREVIEW + ')';
    lastInfo = info; if (infoEl) infoEl.textContent = info; if (buildBtn) buildBtn.disabled = !ok;
  }

  // ---- panel
  let infoEl = null, buildBtn = null, libEl = null, ioEl = null;
  const num = (key, label) => { const w = el('label', 'bd-num', label); const i = el('input'); i.type = 'number'; i.min = 1; i.max = 128; i.value = st[key]; i.addEventListener('input', () => { st[key] = Math.max(1, Math.min(128, Number(i.value) || 1)); dirty = true; }); w.append(i); return w; };
  const b = (t, fn, cls = '') => { const x = el('button', cls, t); x.type = 'button'; x.addEventListener('click', fn); return x; };
  const toggle = (key, label) => { const w = el('label', 'bd-chk'); const i = el('input'); i.type = 'checkbox'; i.checked = st[key]; i.addEventListener('change', () => { st[key] = i.checked; dirty = true; }); w.append(i, document.createTextNode(label)); return w; };

  function build() {
    panel.replaceChildren();
    const head = el('div', 'bd-head'); head.append(el('b', '', 'Building Mode'), b('x', close, 'bd-x')); panel.append(head);
    const row1 = el('div', 'bd-row'); const sel = el('select');
    for (const [k, t] of Object.entries(TOOLS)) { const o = el('option', '', t.name); o.value = k; sel.append(o); }
    const po = el('option', '', 'Paste'); po.value = 'paste'; sel.append(po); sel.value = st.tool;
    sel.addEventListener('change', () => { st.tool = sel.value; dirty = true; build(); });
    row1.append(sel); panel.append(row1);
    const dims = el('div', 'bd-row'); const t = TOOLS[st.tool];
    if (t?.dims) for (const d of t.dims) dims.append(num(d, d === 'W' ? 'Width' : d === 'H' ? 'Height' : 'Length'));
    if (st.tool === 'cylinder') dims.append(toggle('hollow', 'Hollow'));
    if (st.tool === 'stairs') dims.append(toggle('solid', 'Solid'));
    if (st.tool === 'gable') dims.append(num('overhang', 'Overhang'));
    if (mode() === 'creative') dims.append(toggle('replace', 'Replace'));
    panel.append(dims);
    const row2 = el('div', 'bd-row');
    row2.append(
      b(st.anchor ? 'Unlock anchor' : 'Lock anchor', () => { if (st.anchor) { st.anchor = null; st.lockFacing = null; st.b = null; } else { st.anchor = liveSpot(); st.lockFacing = st.anchor ? currentFacing() : null; if (!st.anchor) message('Aim at a block first'); } dirty = true; build(); }),
      b('Turn', () => { const f = ['n', 'e', 's', 'w']; st.lockFacing = f[(f.indexOf(currentFacing()) + 1) % 4]; dirty = true; }),
      t?.two ? b('Set B', () => { const s = liveSpot(); if (s) { st.b = s; dirty = true; } }) : el('span'));
    panel.append(row2);
    infoEl = el('div', 'bd-info', lastInfo); panel.append(infoEl);
    const row3 = el('div', 'bd-row');
    buildBtn = b('Build', doBuild, 'primary'); row3.append(buildBtn, b('Undo', () => report(getEditor().undo(), 'Undone')), b('Redo', () => report(getEditor().redo(), 'Redone')));
    panel.append(row3);
    // selection / clipboard
    const sh = el('div', 'bd-sub', 'Selection'); panel.append(sh);
    const row4 = el('div', 'bd-row');
    row4.append(b('Sel A', () => { const s = pickBlock(); if (s) { st.selA = s; dirty = true; } }), b('Sel B', () => { const s = pickBlock(); if (s) { st.selB = s; dirty = true; } }), b('Clear', () => { st.selA = st.selB = null; dirty = true; }));
    panel.append(row4);
    const row5 = el('div', 'bd-row');
    row5.append(b('Copy', doCopy), mode() === 'creative' ? b('Delete', doDelete) : el('span'), b('Rot', () => { if (st.clip) { st.clip = rotateClip(st.clip, 1); st.tool = 'paste'; dirty = true; build(); } else message('Copy first'); }),
      b('Mirror X', () => { if (st.clip) { st.clip = mirrorClip(st.clip, 'x'); dirty = true; } }), b('Mirror Z', () => { if (st.clip) { st.clip = mirrorClip(st.clip, 'z'); dirty = true; } }), b('Paste', () => { st.tool = 'paste'; dirty = true; build(); }));
    panel.append(row5);
    // blueprints
    panel.append(el('div', 'bd-sub', 'Blueprints'));
    const row6 = el('div', 'bd-row'); row6.append(b('Save', doSaveBp), b('Export', doExport), b('Import', doImport)); panel.append(row6);
    ioEl = el('textarea', 'bd-io'); ioEl.placeholder = 'Export text appears here / paste a blueprint to Import'; ioEl.rows = 2; panel.append(ioEl);
    libEl = el('div', 'bd-lib'); panel.append(libEl); renderLib();
  }
  const pickBlock = () => { const h = target(getPlayer(), voxels); if (!h) { message('Aim at a block'); return null; } return h.block; };
  const report = (r, okText) => { message(r.ok ? `${okText} (${r.count ?? r.placed} blocks)` : `Cannot: ${r.reason}`); dirty = true; if (r.ok) onChange(); };
  function doBuild() {
    if (!plan || !plan.blocks) return;
    const r = getEditor().apply(plan.all, { replace: st.replace && mode() === 'creative', player: getPlayer() });
    if (r.ok) message(`Built ${r.placed} blocks`); else message(r.reason === 'missing' ? 'Not enough materials' : 'Nothing to build'); dirty = true; if (r.ok) onChange();
  }
  const region = () => (st.selA && st.selB ? regionOf(st.selA, st.selB) : null);
  function doCopy() { const r = region(); if (!r) { message('Mark Sel A and Sel B first'); return; } const c = copy(voxels, r); if (!c) { message('Selection too large'); return; } st.clip = c; message(`Copied ${clipCount(c)} blocks`); }
  function doDelete() {
    const r = region(); if (!r) { message('Mark Sel A and Sel B first'); return; }
    const [w, h, d] = regionSize(r), n = w * h * d;
    if (n > BIG && !confirm(`Delete up to ${n} blocks? You can Undo.`)) return;
    const list = []; for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++) list.push([x, y, z, ID.air]);
    report(getEditor().apply(list, { replace: true, player: getPlayer() }), 'Deleted');
  }
  const lib = () => { try { return JSON.parse(localStorage.getItem(LIB_KEY)) ?? []; } catch { return []; } };
  const saveLib = (l) => { try { localStorage.setItem(LIB_KEY, JSON.stringify(l.slice(0, 30))); return true; } catch { message('Storage full: export instead'); return false; } };
  function doSaveBp() { if (!st.clip) { message('Copy a selection first'); return; } const name = (prompt('Blueprint name', `Build ${lib().length + 1}`) ?? '').trim(); if (!name) return; if (saveLib([{ name, bp: serializeClip(st.clip, name) }, ...lib().filter((x) => x.name !== name)])) { message('Blueprint saved'); renderLib(); } }
  function doExport() { if (!st.clip) { message('Copy a selection first'); return; } ioEl.value = exportText(st.clip, 'Blueprint'); ioEl.select?.(); }
  function doImport() { const c = importText(ioEl.value); if (!c) { message('Invalid blueprint text'); return; } st.clip = c; st.tool = 'paste'; message(`Imported ${clipCount(c)} blocks`); dirty = true; build(); }
  function renderLib() {
    libEl.replaceChildren();
    for (const [i, it] of lib().entries()) {
      const r = el('div', 'bd-lrow'); r.append(el('span', '', it.name));
      r.append(b('Load', () => { const c = deserializeClip(it.bp); if (c) { st.clip = c; st.tool = 'paste'; message(`Loaded ${it.name}`); dirty = true; build(); } else message('Corrupt blueprint') }), b('x', () => { const l = lib(); l.splice(i, 1); saveLib(l); renderLib(); }));
      libEl.append(r);
    }
  }
  function open() { if (st.open) return; st.open = true; panel.hidden = false; dirty = true; build(); }
  function close() { st.open = false; panel.hidden = true; prev.count = 0; selBox.visible = false; }
  btn.addEventListener('click', () => (st.open ? close() : open()));
  addEventListener('keydown', (e) => {
    if (!st.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    if (e.code === 'Enter') { doBuild(); e.preventDefault(); } else if (e.code === 'KeyU') report(getEditor().undo(), 'Undone'); else if (e.code === 'KeyI') report(getEditor().redo(), 'Redone');
  });

  return {
    open, close, isOpen: () => st.open, state: st, doBuild, doCopy,
    /** Per frame: recompute the plan only when something changed or the live aim moved. */
    frame() {
      if (!st.open) return;
      const key = `${st.anchor ?? liveSpot()}|${currentFacing()}|${getMaterial()}|${st.tool}|${st.W}${st.H}${st.L}|${st.b}|${getEditor().historySize()}`;
      if (dirty || key !== planKey) { planKey = key; dirty = false; refreshPlan(); }
      const r = region(); selBox.visible = Boolean(r);
      if (r) { const [w, h, d] = regionSize(r); selBox.scale.set(w + 0.02, h + 0.02, d + 0.02); selBox.position.set(r.min[0] + w / 2, r.min[1] + h / 2, r.min[2] + d / 2); }
    },
    show(on) { btn.style.display = on ? '' : 'none'; if (!on) close(); },
    dispose() { scene.remove(prev); scene.remove(selBox); prev.dispose?.(); cube.dispose(); pmat.dispose(); btn.remove(); panel.remove(); },
  };
}
