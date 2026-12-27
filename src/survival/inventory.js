/**
 * Inventory: 36 slots (0..8 = hotbar). A slot is null or { id, count, dur? }. Pure data, no DOM.
 * add() never loses items: it returns what did not fit. Tools stack to 1 and carry durability.
 */
import { ITEMS, stackLimit } from './items.js';

export const HOTBAR_SIZE = 9, SIZE = 36;

export function createInventory(size = SIZE) {
  const slots = Array(size).fill(null);
  const inv = {
    slots, size, selected: 0,
    get(i) { return slots[i] ?? null; },
    /** Adds items; returns the leftover count (0 = everything fit). Hotbar fills first, existing stacks first. */
    add(id, count = 1, dur = undefined) {
      if (!ITEMS[id] || !Number.isInteger(count) || count <= 0) return Math.max(0, count | 0);
      const lim = stackLimit(id);
      if (lim > 1) for (let i = 0; i < size && count > 0; i++) { const s = slots[i]; if (s && s.id === id && s.count < lim) { const n = Math.min(lim - s.count, count); s.count += n; count -= n; } }
      for (let i = 0; i < size && count > 0; i++) if (!slots[i]) { const n = Math.min(lim, count); slots[i] = { id, count: n }; if (ITEMS[id].tool) slots[i].dur = dur ?? ITEMS[id].tool.dur; count -= n; }
      return count;
    },
    canAdd(id, count = 1) { const lim = stackLimit(id); let room = 0; for (const s of slots) { if (!s) room += lim; else if (s.id === id) room += lim - s.count; } return room >= count; },
    count(id) { let n = 0; for (const s of slots) if (s && s.id === id) n += s.count; return n; },
    countAny(ids) { let n = 0; for (const s of slots) if (s && ids.includes(s.id)) n += s.count; return n; },
    /** Removes exactly `count` (all or nothing). */
    remove(id, count = 1) {
      if (!Number.isInteger(count) || count <= 0 || inv.count(id) < count) return false;
      for (let i = size - 1; i >= 0 && count > 0; i--) { const s = slots[i]; if (s && s.id === id) { const n = Math.min(s.count, count); s.count -= n; count -= n; if (!s.count) slots[i] = null; } }
      return true;
    },
    removeAny(ids, count) {
      if (inv.countAny(ids) < count) return false;
      for (const id of ids) { const n = Math.min(inv.count(id), count); if (n) { inv.remove(id, n); count -= n; } if (!count) break; }
      return true;
    },
    /** Take one item out of a slot (placing a block, eating). Returns the id or 0. */
    consumeFrom(i) { const s = slots[i]; if (!s) return 0; const id = s.id; s.count--; if (s.count <= 0) slots[i] = null; return id; },
    /** Move/merge/swap slot a -> b (drag and drop, tap-tap). */
    move(a, b) {
      if (a === b || a < 0 || b < 0 || a >= size || b >= size || !slots[a]) return false;
      const A = slots[a], B = slots[b];
      if (B && B.id === A.id && stackLimit(A.id) > 1) { const n = Math.min(stackLimit(A.id) - B.count, A.count); B.count += n; A.count -= n; if (!A.count) slots[a] = null; return n > 0; }
      slots[a] = B; slots[b] = A; return true;
    },
    /** Split half of a stack into the first free slot (or `into`). */
    split(i, into = -1) {
      const s = slots[i]; if (!s || s.count < 2 || stackLimit(s.id) < 2) return false;
      const t = into >= 0 && !slots[into] ? into : slots.findIndex((x) => !x); if (t < 0) return false;
      const half = Math.floor(s.count / 2); s.count -= half; slots[t] = { id: s.id, count: half }; return true;
    },
    /** Remove the whole slot content for dropping into the world. */
    takeSlot(i) { const s = slots[i]; slots[i] = null; return s; },
    /** Merge stacks and sort the main inventory (hotbar stays as it is). */
    sort() {
      const items = []; for (let i = HOTBAR_SIZE; i < size; i++) if (slots[i]) { items.push(slots[i]); slots[i] = null; }
      const merged = [];
      for (const it of items) { const lim = stackLimit(it.id); let left = it.count; if (lim > 1) for (const m of merged) if (m.id === it.id && m.count < lim && left) { const n = Math.min(lim - m.count, left); m.count += n; left -= n; } if (left) merged.push({ ...it, count: left }); }
      merged.sort((p, q) => p.id - q.id);
      merged.forEach((m, k) => { slots[HOTBAR_SIZE + k] = m; });
    },
    totalItems() { let n = 0; for (const s of slots) if (s) n += s.count; return n; },
    /** Wears the tool in slot i by `amount`; returns 'broke' when it breaks. */
    wear(i, amount = 1) { const s = slots[i]; if (!s || s.dur === undefined) return null; s.dur -= amount; if (s.dur <= 0) { slots[i] = null; return 'broke'; } return 'ok'; },
    selectedStack() { return slots[inv.selected] ?? null; },
    serialize() { return { selected: inv.selected, slots: slots.map((s) => (s ? [s.id, s.count, s.dur ?? 0] : 0)) }; },
    /** Validates and loads; returns false (and leaves the inventory empty) on bad data. */
    load(data) {
      slots.fill(null);
      if (!data || !Array.isArray(data.slots) || data.slots.length !== size) return false;
      for (let i = 0; i < size; i++) {
        const e = data.slots[i]; if (!e) continue;
        if (!Array.isArray(e) || !Number.isInteger(e[0]) || !ITEMS[e[0]] || !Number.isInteger(e[1]) || e[1] < 1 || e[1] > stackLimit(e[0])) continue;
        slots[i] = { id: e[0], count: e[1] }; if (ITEMS[e[0]].tool) slots[i].dur = Number.isFinite(e[2]) && e[2] > 0 ? Math.min(e[2], ITEMS[e[0]].tool.dur) : ITEMS[e[0]].tool.dur;
      }
      inv.selected = Number.isInteger(data.selected) ? Math.max(0, Math.min(HOTBAR_SIZE - 1, data.selected)) : 0;
      return true;
    },
  };
  return inv;
}
