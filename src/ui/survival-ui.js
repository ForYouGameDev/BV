/**
 * Survival UI: hotbar (icons, counts, durability), health/hunger bars, mining bar, placement preview box,
 * inventory + crafting + furnace + chest panels (tap-tap or drag and drop), death screen.
 * Pure view code: all rules live in src/survival/*.
 */
import * as THREE from 'three';
import { ITEMS, stackLimit } from '../survival/items.js';
import { itemIcon } from '../survival/icons.js';
import { RECIPES, missing, canCraft, craft } from '../survival/recipes.js';
import { SMELT, FUEL, SMELT_TIME } from '../survival/furnace.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createSurvivalUi({ scene, hotbar, atlasCanvas, survival, getPlayer, onOpen, onClose, onChange, message, respawn }) {
  const S = () => survival();
  const bars = el('div', 'sv-bars'); const hp = el('div', 'sv-bar hp'), hg = el('div', 'sv-bar hg');
  const hpF = el('i'), hgF = el('i'); hp.append(hpF, el('b', '', '♥')); hg.append(hgF, el('b', '', '🍗')); bars.append(hp, hg);
  const mineBar = el('div', 'sv-mine'), mineF = el('i'); mineBar.append(mineF);
  const invBtn = el('button', 'sv-invbtn', 'Bag'); invBtn.type = 'button';
  const death = el('div', 'sv-death'); death.innerHTML = '<h2>You died</h2><p></p>'; const rb = el('button', 'primary', 'Respawn'); rb.type = 'button'; death.append(rb);
  const panel = el('div', 'sv-panel'); panel.hidden = true;
  document.getElementById('hud').append(bars, mineBar, invBtn);
  document.body.append(panel, death);

  // placement preview: one wireframe box (green = valid, red = blocked), moved each frame
  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)), new THREE.LineBasicMaterial({ color: 0x66ff66, depthTest: false, transparent: true }));
  box.visible = false; box.renderOrder = 10; scene.add(box);

  let open = false, held = null, station = null, stationPos = null;

  function slotEl(cell, opts = {}) {
    const s = cell.get(); const b = el('button', 'slot' + (opts.active ? ' active' : '') + (held && held.cell.id === cell.id ? ' held' : '')); b.type = 'button';
    if (s) {
      b.append(itemIcon(s.id, atlasCanvas)); b.title = `${ITEMS[s.id].name}${ITEMS[s.id].desc ? ' - ' + ITEMS[s.id].desc : ''}`;
      b.setAttribute('aria-label', ITEMS[s.id].name);
      if (s.count > 1) b.append(el('span', 'cnt', String(s.count)));
      if (s.dur !== undefined) { const t = ITEMS[s.id].tool.dur, d = el('span', 'dur'); const f = el('i'); f.style.width = `${Math.max(4, 100 * s.dur / t)}%`; f.style.background = s.dur / t < 0.25 ? '#e44' : '#6d6'; d.append(f); b.append(d); b.title += ` (${s.dur}/${t})`; }
    }
    return b;
  }
  const invCell = (i) => ({ id: `i${i}`, get: () => S().inv.slots[i], set: (v) => { S().inv.slots[i] = v; }, accepts: () => true });
  function renderHotbar() {
    if (!S()) return;
    hotbar.replaceChildren(...Array.from({ length: 9 }, (_, i) => {
      const b = slotEl(invCell(i), { active: i === S().inv.selected });
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (open) return; select(i); });
      return b;
    }));
  }
  function select(i) { const inv = S().inv; inv.selected = (i + 9) % 9; renderHotbar(); const s = inv.selectedStack(); message(s ? ITEMS[s.id].name : 'Empty hand'); onChange(); }

  function move(a, b) {
    const s = a.get(), d = b.get(); if (!s || a.id === b.id) return;
    if (!b.accepts(s)) return;
    if (d && d.id === s.id && stackLimit(s.id) > 1) { const n = Math.min(stackLimit(s.id) - d.count, s.count); d.count += n; s.count -= n; if (s.count <= 0) a.set(null); return; }
    if (d && !a.accepts(d)) return;
    a.set(d); b.set(s);
  }
  function slotDown(cell, e) {
    e.preventDefault();
    if (held && held.cell.id !== cell.id) { move(held.cell, cell); held = null; refresh(); onChange(); return; }
    held = held && held.cell.id === cell.id ? null : { cell, from: cell.id }; refresh();
  }
  addEventListener('pointerup', (e) => {
    if (!open || !held) return;
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-cell]');
    if (t && t.dataset.cell !== held.from && t._cell) { move(held.cell, t._cell); held = null; refresh(); onChange(); }
  });
  const cellSlot = (cell) => { const b = slotEl(cell); b._cell = cell; b.dataset.cell = cell.id; b.addEventListener('pointerdown', (e) => slotDown(cell, e)); return b; };

  function inventoryGrid() {
    const g = el('div', 'sv-grid');
    for (let i = 9; i < 36; i++) g.append(cellSlot(invCell(i)));
    const h = el('div', 'sv-grid'); for (let i = 0; i < 9; i++) h.append(cellSlot(invCell(i)));
    const w = el('div', 'sv-inv'); w.append(el('h3', '', 'Inventory'), g, el('h3', '', 'Hotbar'), h);
    const row = el('div', 'sv-row');
    const mk = (t, fn) => { const b = el('button', '', t); b.type = 'button'; b.addEventListener('click', fn); return b; };
    const heldInv = () => (held && /^i\d/.test(held.from) ? Number(held.from.slice(1)) : -1);
    row.append(
      mk('Sort', () => { S().inv.sort(); refresh(); onChange(); }),
      mk('Split', () => { const i = heldInv(); if (i >= 0) { S().inv.split(i); held = null; refresh(); onChange(); } else message('Tap a stack, then Split'); }),
      mk('Drop', () => { const i = heldInv(); if (i >= 0) { const ok = S().dropSlot(i, getPlayer()); held = null; refresh(); onChange(); if (!ok) message('Cannot drop here'); } else message('Tap a stack, then Drop'); }));
    w.append(row); return w;
  }
  function craftingList() {
    const w = el('div', 'sv-craft'); w.append(el('h3', '', station === 'table' ? 'Crafting (table)' : 'Crafting (hand)'));
    for (const r of RECIPES) {
      const ok = canCraft(S().inv, r, station), miss = missing(S().inv, r), needTable = r.station && r.station !== station;
      const row = el('div', 'sv-rec' + (ok ? ' ok' : ''));
      row.append(itemIcon(r.out.id, atlasCanvas), el('span', 'nm', `${ITEMS[r.out.id].name}${r.out.count > 1 ? ' x' + r.out.count : ''}`));
      row.append(el('small', '', r.in.map((i) => `${i.count} ${i.any ? 'wood/planks' : ITEMS[i.id].name}`).join(', ')));
      if (needTable) row.append(el('em', '', 'needs crafting table'));
      else if (miss.length) row.append(el('em', '', 'missing: ' + miss.map((m) => `${m.need - m.have} ${m.ing.any ? 'material' : ITEMS[m.ing.id].name}`).join(', ')));
      const b = el('button', '', 'Craft'); b.type = 'button'; b.disabled = !ok;
      b.addEventListener('click', () => { if (craft(S().inv, r, station)) { message(`Crafted ${ITEMS[r.out.id].name}`); refresh(); onChange(); } });
      row.append(b); w.append(row);
    }
    return w;
  }
  function stationPanel() {
    const e = stationPos && S().entityAt(...stationPos); if (!e) return null;
    const w = el('div', 'sv-station');
    if (e.type === 'chest') {
      w.append(el('h3', '', 'Chest')); const g = el('div', 'sv-grid');
      for (let i = 0; i < 27; i++) g.append(cellSlot({ id: `c${i}`, get: () => e.inv.slots[i], set: (v) => { e.inv.slots[i] = v; }, accepts: () => true }));
      w.append(g);
    } else {
      const f = e.furnace; w.append(el('h3', '', 'Furnace'));
      const cells = [
        { id: 'f-in', get: () => f.input, set: (v) => { f.input = v; }, accepts: (s) => SMELT.has(s.id) },
        { id: 'f-fuel', get: () => f.fuel, set: (v) => { f.fuel = v; }, accepts: (s) => FUEL.has(s.id) },
        { id: 'f-out', get: () => f.output, set: (v) => { f.output = v; }, accepts: () => false }];
      const r = el('div', 'sv-row'); r.append(cellSlot(cells[0]), cellSlot(cells[1]), cellSlot(cells[2]));
      const p = el('div', 'sv-prog'); const pf = el('i'); pf.style.width = `${Math.min(100, 100 * f.progress / SMELT_TIME)}%`; p.append(pf);
      w.append(r, p, el('small', '', f.lit ? 'Burning...' : 'Ore/food in the first slot, fuel (coal, wood) in the second; take the result from the third.'));
    }
    return w;
  }
  function refresh() {
    if (!open) return; panel.replaceChildren();
    const head = el('div', 'sv-head'); head.append(el('b', '', station === 'chest' ? 'Chest' : station === 'furnace' ? 'Furnace' : station === 'table' ? 'Crafting Table' : 'Bag'));
    const x = el('button', '', 'Close'); x.type = 'button'; x.addEventListener('click', close); head.append(x); panel.append(head);
    const body = el('div', 'sv-body');
    if (station === 'chest' || station === 'furnace') { const st = stationPanel(); if (st) body.append(st); } else body.append(craftingList());
    body.append(inventoryGrid()); panel.append(body); renderHotbar();
  }
  function openPanel(kind = null, pos = null) {
    if (open) return; open = true; station = kind; stationPos = pos; held = null; panel.hidden = false; onOpen(); refresh();
  }
  function close() { if (!open) return; open = false; held = null; panel.hidden = true; renderHotbar(); onClose(); onChange(); }
  invBtn.addEventListener('click', () => (open ? close() : openPanel()));
  rb.addEventListener('click', () => { death.classList.remove('on'); respawn(); });
  let tick = 0;

  return {
    renderHotbar, select, cycle: (n) => select(S().inv.selected + n),
    openPanel, close, isOpen: () => open, toggle: () => (open ? close() : openPanel()),
    showDeath(cause) { death.querySelector('p').textContent = cause || ''; death.classList.add('on'); },
    /** Per frame: bars, mining progress, placement preview, live furnace progress. */
    frame(player) {
      const s = S(); if (!s) return;
      hpF.style.width = `${100 * s.stats.health / 20}%`; hgF.style.width = `${100 * s.stats.hunger / 20}%`;
      hp.classList.toggle('flash', s.stats.hurtFlash > 0);
      mineBar.classList.toggle('on', s.mining.progress > 0); mineF.style.width = `${100 * s.mining.progress}%`;
      const pv = open ? null : s.preview(player);
      box.visible = Boolean(pv);
      if (pv) { box.position.set(pv.spot[0] + 0.5, pv.spot[1] + 0.5, pv.spot[2] + 0.5); box.material.color.set(pv.valid ? 0x66ff66 : 0xff5555); }
      if (open && station === 'furnace' && ++tick % 15 === 0 && !held) refresh();
    },
    dispose() { scene.remove(box); box.geometry.dispose(); box.material.dispose(); bars.remove(); mineBar.remove(); invBtn.remove(); panel.remove(); death.remove(); },
  };
}
