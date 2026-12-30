/** Small reusable UI pieces shared by every screen: confirm dialog, tab strip. No dependencies, nothing runs per frame. */
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export { el };

let openDialog = null;
/** Modal confirmation. Resolves true (confirm) or false (cancel / Esc / tap outside). Only one dialog at a time. */
export function confirmDialog({ title, message = '', confirmText = 'OK', cancelText = 'Cancel', danger = false } = {}) {
  openDialog?.(false);
  return new Promise((resolve) => {
    const back = el('div', 'dlg-back'), box = el('div', 'dlg'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
    const h = el('h3', '', title), p = el('p', '', message), row = el('div', 'dlg-row');
    const no = el('button', 'dlg-btn', cancelText), yes = el('button', `dlg-btn ${danger ? 'danger' : 'primary'}`, confirmText); no.type = yes.type = 'button';
    row.append(no, yes); box.append(h, p, row); back.append(box); document.body.append(back);
    const done = (v) => { document.removeEventListener('keydown', key, true); back.remove(); openDialog = null; resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(false); } };
    document.addEventListener('keydown', key, true);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) done(false); });
    no.addEventListener('click', () => done(false)); yes.addEventListener('click', () => done(true));
    openDialog = done; requestAnimationFrame(() => (danger ? no : yes).focus());
  });
}

/** Tab strip: panes = [{ id, label, node }]. Only the active pane is displayed. Returns { el, select(id) }. */
export function createTabs(panes, { active = panes[0]?.id, onChange = () => {} } = {}) {
  const bar = el('div', 'tabs'); bar.setAttribute('role', 'tablist'); const wrap = el('div', 'tab-wrap'); wrap.append(bar);
  const btns = new Map();
  const select = (id) => {
    for (const p of panes) { const on = p.id === id; p.node.hidden = !on; btns.get(p.id).setAttribute('aria-selected', String(on)); btns.get(p.id).classList.toggle('on', on); }
    onChange(id);
  };
  for (const p of panes) { const b = el('button', 'tab', p.label); b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', () => select(p.id)); btns.set(p.id, b); bar.append(b); wrap.append(p.node); }
  select(active);
  return { el: wrap, select, bar };
}
