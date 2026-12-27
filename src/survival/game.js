/**
 * Survival rules controller: inventory, health/hunger, mining with progress, placing (consumes items), eating,
 * stations (crafting table / furnace / chest with persistent contents) and dropped items.
 * No DOM here (the UI lives in src/ui/survival-ui.js). Creative mode never creates this object.
 */
import { BLOCKS, ID } from '../blocks/registry.js';
import { ITEM, ITEMS, isFood } from './items.js';
import { createInventory, HOTBAR_SIZE } from './inventory.js';
import { createStats } from './stats.js';
import { mineTime, dropsFor, breakable, wearsTool } from './mining.js';
import { createFurnace, createChest } from './furnace.js';
import { createDrops } from './drops.js';
import { target } from '../player/interaction.js';
import { cellsFor } from './placement.js';
import { overlapsBlock } from '../player/physics.js';

const key = (x, y, z) => `${x},${y},${z}`;

export function createSurvival({ scene, voxels, rng = Math.random }) {
  const inv = createInventory(), stats = createStats(), drops = createDrops({ scene });
  const ents = new Map();                                          // "x,y,z" -> { type:'chest'|'furnace', inv|furnace }
  const mining = { key: null, t: 0, need: 0, progress: 0, id: 0 };
  const events = [];                                               // consumed by main.js: {type, ...}
  const count = { rebuilt: 0, collected: 0 };
  drops.onCollected = (id, n) => { count.collected += n; events.push({ type: 'collect', id, n }); };

  const api = {
    inv, stats, drops, ents, mining, events, count,
    get selectedId() { return inv.selectedStack()?.id ?? 0; },
    /** Entity for a station block (created on first use). */
    entityAt(x, y, z) {
      const id = voxels.get(x, y, z), k = key(x, y, z), b = BLOCKS[id];
      let e = ents.get(k);
      if (e && (!b || b.station !== e.type)) { ents.delete(k); e = null; }                        // block was replaced
      if (!e && b?.station === 'furnace') { e = { type: 'furnace', furnace: createFurnace() }; ents.set(k, e); }
      if (!e && b?.station === 'chest') { e = { type: 'chest', inv: createChest() }; ents.set(k, e); }
      return e ?? null;
    },
    /** Hold-to-mine. Returns affected chunk keys (a block broke) or null. `held`: break button held. */
    mine(dt, held, player) {
      const hit = held ? target(player, voxels) : null;
      if (!hit || !breakable(hit.id)) { mining.key = null; mining.progress = 0; return null; }
      const k = key(...hit.block);
      const stack = inv.selectedStack(), time = mineTime(hit.id, stack);
      if (mining.key !== k) { mining.key = k; mining.t = 0; mining.id = hit.id; }
      mining.t += dt; mining.need = time; mining.progress = Math.min(1, mining.t / time);
      if (mining.t < time) return null;
      // ---- the block breaks
      mining.key = null; mining.t = 0; mining.progress = 0;
      const [x, y, z] = hit.block, keys = voxels.set(x, y, z, ID.air);
      if (!keys) return null;
      const bb = BLOCKS[hit.id];
      if (bb.partner) { const py = bb.half === 'low' ? y + 1 : y - 1; if (voxels.get(x, py, z) === bb.partner) for (const q of voxels.set(x, py, z, ID.air) ?? []) if (!keys.includes(q)) keys.push(q); }   // the other door half
      for (const d of dropsFor(hit.id, stack, rng)) drops.spawn(d.id, d.count, x + 0.5, y + 0.5, z + 0.5, (rng() - 0.5) * 1.6, 2.6, (rng() - 0.5) * 1.6);
      const e = ents.get(k);
      if (e) {                                                                                      // contents spill out of broken stations
        const spill = (s) => s && drops.spawn(s.id, s.count, x + 0.5, y + 0.6, z + 0.5, (rng() - 0.5) * 2, 2.4, (rng() - 0.5) * 2, s.dur);
        if (e.type === 'chest') e.inv.slots.forEach(spill); else { spill(e.furnace.input); spill(e.furnace.fuel); spill(e.furnace.output); }
        ents.delete(k);
      }
      if (stack && wearsTool(hit.id, stack)) {
        const r = inv.wear(inv.selected, 1);
        events.push({ type: r === 'broke' ? 'tool_broke' : 'tool_worn', id: stack.id });
      }
      stats.exhaustion += 0.05; count.rebuilt++;
      events.push({ type: 'broke', id: hit.id, block: hit.block });
      return keys;
    },
    /** Right-click / Place button. Returns { keys, spot, id } | { open:'table'|'furnace'|'chest', pos } | { ate:id } | null. */
    useItem(player, { crouching = false } = {}) {
      const hit = target(player, voxels);
      if (hit && !crouching && BLOCKS[hit.id].station) return { open: BLOCKS[hit.id].station, pos: hit.block };
      if (hit && !crouching && BLOCKS[hit.id].family === 'door') {                              // open / close both halves
        const d = BLOCKS[hit.id], [x, y, z] = hit.block, oy = d.half === 'low' ? y + 1 : y - 1;
        const keys = voxels.set(x, y, z, d.toggle); if (!keys) return null;
        if (BLOCKS[voxels.get(x, oy, z)].family === 'door') for (const k of voxels.set(x, oy, z, BLOCKS[BLOCKS[voxels.get(x, oy, z)].id].toggle) ?? []) if (!keys.includes(k)) keys.push(k);
        events.push({ type: 'door', open: !d.open, block: hit.block });
        return { keys, toggled: true };
      }
      const stack = inv.selectedStack(); if (!stack) return null;
      if (isFood(stack.id)) { if (stats.eat(stack.id)) { inv.consumeFrom(inv.selected); events.push({ type: 'ate', id: stack.id }); return { ate: stack.id }; } return null; }
      const item = ITEMS[stack.id];
      if (!item || item.kind !== 'block' || !hit || !hit.normal.some(Boolean)) return null;
      const spot = hit.block.map((c, i) => c + hit.normal[i]), cells = cellsFor(stack.id, player, hit.normal, spot);
      for (const [cx, cy, cz, cid] of cells) {
        const cur = voxels.get(cx, cy, cz);
        if (cur !== ID.air && cur !== ID.water && !BLOCKS[cur].plant) return null;
        if (BLOCKS[cid].solid && overlapsBlock(player.pos, player.height, cx, cy, cz)) return null;
      }
      let keys = null;
      for (const [cx, cy, cz, cid] of cells) { const k = voxels.set(cx, cy, cz, cid); if (!k) { for (const [rx, ry, rz] of cells) if (voxels.get(rx, ry, rz) !== ID.air && (rx !== cx || ry !== cy || rz !== cz)) voxels.set(rx, ry, rz, ID.air); return null; } if (!keys) keys = [...k]; else for (const q of k) if (!keys.includes(q)) keys.push(q); }
      inv.consumeFrom(inv.selected); count.rebuilt++;
      events.push({ type: 'placed', id: stack.id, block: spot });
      return { keys, spot, id: stack.id };
    },
    /** Placement preview: { spot, valid } for the block the crosshair would place into (or null). */
    preview(player) {
      const stack = inv.selectedStack(), hit = target(player, voxels);
      if (!stack || ITEMS[stack.id]?.kind !== 'block' || !hit || !hit.normal.some(Boolean)) return null;
      const spot = hit.block.map((c, i) => c + hit.normal[i]), cells = cellsFor(stack.id, player, hit.normal, spot);
      const valid = cells.every(([x, y, z, id]) => { const cur = voxels.get(x, y, z); return (cur === ID.air || cur === ID.water || BLOCKS[cur].plant) && !(BLOCKS[id].solid && overlapsBlock(player.pos, player.height, x, y, z)); });
      return { spot, valid };
    },
    /** Drop a whole inventory slot in front of the player. */
    dropSlot(i, player) {
      const s = inv.get(i); if (!s) return false;
      const f = [-Math.sin(player.yaw), -Math.cos(player.yaw)];
      if (!drops.spawn(s.id, s.count, player.pos.x + f[0] * 0.8, player.pos.y + 1.2, player.pos.z + f[1] * 0.8, f[0] * 3.5, 2, f[1] * 3.5, s.dur)) return false;
      inv.takeSlot(i); return true;
    },
    /** Per frame: stats, furnaces, drops. `p`: player + flags. Returns true when the player just died. */
    update(dt, player, flags = {}) {
      const wasDead = stats.dead;
      stats.update(dt, { y: player.pos.y, onGround: player.onGround, inWater: flags.inWater, flying: player.flying, moving: Math.hypot(player.vel.x, player.vel.z) > 0.5, sprinting: flags.sprinting, mining: mining.progress > 0 });
      for (const e of ents.values()) if (e.type === 'furnace') e.furnace.tick(dt);
      drops.update(dt, player, voxels, (id, n, dur) => inv.add(id, n, dur));
      return !wasDead && stats.dead;
    },
    respawn() { stats.respawn(); mining.key = null; mining.progress = 0; },
    /** Furnaces that are lit (for particles/glow). */
    litFurnaces() { const out = []; for (const [k, e] of ents) if (e.type === 'furnace' && e.furnace.lit) out.push(k); return out; },
    serialize() {
      const list = [];
      for (const [k, e] of ents) { const [x, y, z] = k.split(',').map(Number); list.push([x, y, z, e.type, e.type === 'chest' ? e.inv.serialize() : e.furnace.serialize()]); }
      return { inv: inv.serialize(), stats: stats.serialize(), ents: list };
    },
    /** Loads validated data; bad pieces are skipped, never thrown. */
    load(d) {
      if (!d || typeof d !== 'object') return false;
      inv.load(d.inv); stats.load(d.stats); ents.clear();
      if (Array.isArray(d.ents)) for (const e of d.ents.slice(0, 512)) {
        if (!Array.isArray(e) || e.length !== 5 || !e.slice(0, 3).every(Number.isInteger)) continue;
        const [x, y, z, type, data] = e;
        if (type === 'chest') { const c = createChest(); c.load(data); ents.set(key(x, y, z), { type, inv: c }); }
        else if (type === 'furnace') ents.set(key(x, y, z), { type, furnace: createFurnace().load(data) });
      }
      return true;
    },
    dispose() { drops.dispose(); },
  };
  void ITEM; void HOTBAR_SIZE;
  return api;
}
