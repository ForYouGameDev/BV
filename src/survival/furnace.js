/** Furnace (smelting + cooking) and chest storage. Pure data; ticked by the game for furnaces that exist in the world. */
import { ITEM, stackLimit } from './items.js';
import { createInventory } from './inventory.js';

export const SMELT = new Map(), SMELT_TIME = 10;
const s = (a, b) => SMELT.set(ITEM[a], ITEM[b]);
s('iron_ore', 'iron_ingot'); s('gold_ore', 'gold_ingot'); s('copper_ore', 'copper_ingot'); s('sand', 'glass'); s('white_sand', 'glass'); s('red_sand', 'glass');
s('clay', 'brick'); s('cobblestone', 'stone'); s('raw_fish', 'cooked_fish'); s('raw_meat', 'cooked_meat'); s('oak_log', 'coal'); s('birch_log', 'coal'); s('pine_log', 'coal');
s('mushroom_red', 'mushroom_food'); s('seeds', 'baked_potato');
export const FUEL = new Map([[ITEM.coal, 80], [ITEM.oak_log, 15], [ITEM.birch_log, 15], [ITEM.pine_log, 15], [ITEM.oak_planks, 15], [ITEM.birch_planks, 15], [ITEM.pine_planks, 15], [ITEM.stick, 5], [ITEM.crafting_table, 15]]);

export function createFurnace() {
  const f = {
    input: null, fuel: null, output: null, burn: 0, burnMax: 0, progress: 0,
    get lit() { return f.burn > 0; },
    /** Adds to a slot ('input'|'fuel') from {id,count}; returns leftover count. Output is take-only. */
    put(slot, id, count) {
      if (slot === 'fuel' && !FUEL.has(id)) return count;
      if (slot === 'input' && !SMELT.has(id)) return count;
      const cur = f[slot]; if (cur && cur.id !== id) return count;
      const room = stackLimit(id) - (cur?.count ?? 0), n = Math.min(room, count);
      if (n > 0) f[slot] = { id, count: (cur?.count ?? 0) + n };
      return count - Math.max(0, n);
    },
    takeOutput() { const o = f.output; f.output = null; return o; },
    tick(dt) {
      let working = false;
      const canSmelt = () => f.input && SMELT.has(f.input.id) && (!f.output || (f.output.id === SMELT.get(f.input.id) && f.output.count < stackLimit(f.output.id)));
      let left = dt;
      while (left > 1e-9) {
        if (f.burn <= 0 && canSmelt() && f.fuel) {                                     // light a new fuel item
          f.burnMax = f.burn = FUEL.get(f.fuel.id); f.fuel.count--; if (!f.fuel.count) f.fuel = null;
        }
        if (f.burn <= 0) { f.progress = Math.max(0, f.progress - left * 2); break; }    // cools down
        const step = Math.min(left, f.burn); f.burn -= step; left -= step; working = true;
        if (canSmelt()) {
          f.progress += step;
          while (f.progress >= SMELT_TIME && canSmelt()) {
            f.progress -= SMELT_TIME; const outId = SMELT.get(f.input.id);
            f.output = f.output ? { id: outId, count: f.output.count + 1 } : { id: outId, count: 1 };
            f.input.count--; if (!f.input.count) f.input = null;
          }
        } else f.progress = 0;
      }
      return working;
    },
    serialize() { const e = (x) => (x ? [x.id, x.count] : 0); return { i: e(f.input), f: e(f.fuel), o: e(f.output), b: f.burn, m: f.burnMax, p: f.progress }; },
    load(d) {
      const e = (x) => (Array.isArray(x) && Number.isInteger(x[0]) && Number.isInteger(x[1]) && x[1] > 0 ? { id: x[0], count: Math.min(x[1], stackLimit(x[0]) || 1) } : null);
      f.input = e(d?.i); f.fuel = e(d?.f); f.output = e(d?.o);
      f.burn = Number.isFinite(d?.b) ? Math.max(0, d.b) : 0; f.burnMax = Number.isFinite(d?.m) ? d.m : 0; f.progress = Number.isFinite(d?.p) ? Math.max(0, d.p) : 0;
      return f;
    },
  };
  return f;
}
export const createChest = () => createInventory(27);
