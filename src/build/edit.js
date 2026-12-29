/**
 * Batched world edits with undo / redo. All edits go through voxels.set (so they are saved like normal blocks) and the dirty
 * chunk keys are collected and handed over once, so only the touched chunks are rebuilt.
 * Survival: every placed block costs one item (oriented variants cost their base item, door upper halves are free); the
 * whole operation is refused when something is missing. Creative: free.
 */
import { BLOCKS, ID } from '../blocks/registry.js';

export const MAX_UNDO = 40;
const replaceable = (id) => id === ID.air || id === ID.water || Boolean(BLOCKS[id].plant);
export const itemOfBlock = (id) => { const b = BLOCKS[id]; return b.half === 'up' ? null : (b.base ?? id); };

export function createEditor({ voxels, markDirty = () => {}, inv = null, reach = 64 }) {
  const undo = [], redo = [];
  const keysOf = (acc, k) => { if (k) for (const q of k) if (!acc.includes(q)) acc.push(q); };

  /** Checks a cell list without changing anything. */
  function plan(cells, { replace = false, player = null } = {}) {
    const ok = [], skipped = { loaded: 0, blocked: 0, range: 0, same: 0 }, need = new Map();
    for (const c of cells) {
      const [x, y, z, id] = c;
      if (y < 0 || y >= 96 || !voxels.isLoaded(x, z)) { skipped.loaded++; continue; }
      if (player && Math.hypot(x + 0.5 - player.pos.x, y - player.pos.y, z + 0.5 - player.pos.z) > reach) { skipped.range++; continue; }
      const cur = voxels.get(x, y, z);
      if (cur === id) { skipped.same++; continue; }
      if (cur === ID.bedrock || (!replace && id !== ID.air && !replaceable(cur))) { skipped.blocked++; continue; }
      if (id === ID.air && (cur === ID.water || cur === ID.air)) { skipped.same++; continue; }
      ok.push(c);
      if (inv) { const item = id === ID.air ? null : itemOfBlock(id); if (item !== null) need.set(item, (need.get(item) ?? 0) + 1); }
    }
    const missing = [];
    if (inv) for (const [item, n] of need) { const have = inv.count(item); if (have < n) missing.push({ item, need: n, have }); }
    return { cells: ok, skipped, need, missing, blocks: ok.length, affordable: missing.length === 0 };
  }

  function run(list) {                        // list: [x,y,z,id]; returns { keys, before }
    const keys = [], before = [];
    for (const [x, y, z, id] of list) { before.push(voxels.get(x, y, z)); keysOf(keys, voxels.set(x, y, z, id)); }
    if (keys.length) markDirty(keys);
    return { keys, before };
  }

  return {
    plan,
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0,
    /** Applies a cell list. Returns { ok, placed, reason?, missing? }. */
    apply(cells, opts = {}) {
      const p = plan(cells, opts);
      if (!p.affordable) return { ok: false, reason: 'missing', missing: p.missing, placed: 0 };
      if (!p.blocks) return { ok: false, reason: 'nothing', placed: 0, skipped: p.skipped };
      if (inv) for (const [item, n] of p.need) inv.remove(item, n);
      const { before } = run(p.cells);
      undo.push({ cells: p.cells, before, need: p.need }); if (undo.length > MAX_UNDO) undo.shift(); redo.length = 0;
      return { ok: true, placed: p.blocks, skipped: p.skipped };
    },
    undo() {
      const e = undo.pop(); if (!e) return { ok: false, reason: 'empty' };
      if (inv) for (const [item, n] of e.need) if (!inv.canAdd(item, n)) { undo.push(e); return { ok: false, reason: 'inventory full' }; }
      run(e.cells.map((c, i) => [c[0], c[1], c[2], e.before[i]]).reverse());
      if (inv) for (const [item, n] of e.need) inv.add(item, n);
      redo.push(e); return { ok: true, count: e.cells.length };
    },
    redo() {
      const e = redo.pop(); if (!e) return { ok: false, reason: 'empty' };
      if (inv) for (const [item, n] of e.need) if (inv.count(item) < n) { redo.push(e); return { ok: false, reason: 'missing' }; }
      if (inv) for (const [item, n] of e.need) inv.remove(item, n);
      const { before } = run(e.cells); e.before = before; undo.push(e); return { ok: true, count: e.cells.length };
    },
    clearHistory() { undo.length = 0; redo.length = 0; },
    historySize: () => undo.length + redo.length,
  };
}
