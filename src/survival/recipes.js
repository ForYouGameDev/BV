/**
 * Crafting recipe registry. A recipe: { key, out:{id,count}, in:[{id,count} | {any:[ids],count}], station: null|'table', unlock? }.
 * Add recipes with registerRecipe(); the crafting UI and craft() never need to change.
 */
import { ITEM, TIERS, TOOL_TYPES } from './items.js';

export const RECIPES = [];
const keys = new Set();
export function registerRecipe(r) {
  if (!r || keys.has(r.key) || !r.out || !r.in?.length) throw new Error(`bad recipe ${r?.key}`);
  keys.add(r.key); RECIPES.push(Object.freeze({ station: null, ...r }));
}
const I = (key, count = 1) => ({ id: ITEM[key], count });
const LOGS = ['oak_log', 'birch_log', 'pine_log', 'cherry_log', 'palm_log', 'acacia_log', 'jungle_log', 'mushroom_stem'].map((k) => ITEM[k]);
const PLANKS = ['oak_planks', 'birch_planks', 'pine_planks'].map((k) => ITEM[k]);

registerRecipe({ key: 'oak_planks', out: I('oak_planks', 4), in: [{ any: LOGS.filter((id) => ![ITEM.birch_log, ITEM.pine_log].includes(id)), count: 1 }] });
registerRecipe({ key: 'birch_planks', out: I('birch_planks', 4), in: [I('birch_log')] });
registerRecipe({ key: 'pine_planks', out: I('pine_planks', 4), in: [I('pine_log')] });
registerRecipe({ key: 'sticks', out: I('stick', 4), in: [{ any: PLANKS, count: 2 }] });
registerRecipe({ key: 'crafting_table', out: I('crafting_table'), in: [{ any: PLANKS, count: 4 }] });
registerRecipe({ key: 'torch', out: I('torch', 4), in: [I('coal'), I('stick')] });
registerRecipe({ key: 'chest', out: I('chest'), in: [{ any: PLANKS, count: 8 }], station: 'table' });
registerRecipe({ key: 'furnace', out: I('furnace'), in: [I('cobblestone', 8)], station: 'table' });
registerRecipe({ key: 'lamp', out: I('lamp'), in: [I('glass'), I('torch', 2), I('gold_ingot')], station: 'table' });
registerRecipe({ key: 'stone_bricks', out: I('stone_bricks', 4), in: [I('stone', 4)], station: 'table' });
registerRecipe({ key: 'bricks', out: I('bricks'), in: [I('brick', 4)], station: 'table' });
registerRecipe({ key: 'sandstone', out: I('sandstone', 2), in: [I('sand', 4)], station: 'table' });
registerRecipe({ key: 'glass_pane_block', out: I('glass', 2), in: [I('sand', 2), I('coal')], station: 'table' });
registerRecipe({ key: 'hay', out: I('hay'), in: [I('seeds', 6)], station: 'table' });
registerRecipe({ key: 'oak_stairs', out: I('oak_stairs', 4), in: [{ any: PLANKS, count: 6 }], station: 'table' });
registerRecipe({ key: 'cobblestone_stairs', out: I('cobblestone_stairs', 4), in: [I('cobblestone', 6)], station: 'table' });
registerRecipe({ key: 'oak_slab', out: I('oak_slab', 6), in: [{ any: PLANKS, count: 3 }], station: 'table' });
registerRecipe({ key: 'cobblestone_slab', out: I('cobblestone_slab', 6), in: [I('cobblestone', 3)], station: 'table' });
registerRecipe({ key: 'oak_fence', out: I('oak_fence', 3), in: [{ any: PLANKS, count: 4 }, I('stick', 2)], station: 'table' });
registerRecipe({ key: 'oak_door', out: I('oak_door'), in: [{ any: PLANKS, count: 6 }], station: 'table' });
registerRecipe({ key: 'lantern', out: I('lantern'), in: [I('torch'), I('iron_ingot')], station: 'table' });
registerRecipe({ key: 'campfire', out: I('campfire'), in: [I('stick', 3), I('coal'), { any: PLANKS, count: 2 }], station: 'table' });
for (const [tk, t] of Object.entries(TIERS)) {
  const m = ITEM[t.mat], handle = I('stick', 2);
  const wood = tk === 'wood' ? { any: PLANKS, count: 0 } : null;
  const mats = (n) => (wood ? [{ any: PLANKS, count: n }] : [{ id: m, count: n }]);
  registerRecipe({ key: `${tk}_pickaxe`, out: I(`${tk}_pickaxe`), in: [...mats(3), handle], station: 'table' });
  registerRecipe({ key: `${tk}_axe`, out: I(`${tk}_axe`), in: [...mats(3), handle], station: 'table' });
  registerRecipe({ key: `${tk}_shovel`, out: I(`${tk}_shovel`), in: [...mats(1), handle], station: 'table' });
  registerRecipe({ key: `${tk}_sword`, out: I(`${tk}_sword`), in: [...mats(2), I('stick')], station: 'table' });
}
void TOOL_TYPES;

const need = (inv, ing) => (ing.any ? inv.countAny(ing.any) : inv.count(ing.id));
export const unlocked = (r, ctx = {}) => !r.unlock || r.unlock(ctx);
/** [{ing, have, need}] for every ingredient the player lacks (empty = craftable ingredients-wise). */
export function missing(inv, r) { const out = []; for (const ing of r.in) { const have = need(inv, ing); if (have < ing.count) out.push({ ing, have, need: ing.count }); } return out; }
export const canCraft = (inv, r, station = null) => (!r.station || r.station === station) && missing(inv, r).length === 0 && inv.canAdd(r.out.id, r.out.count);
/** Crafts `times` times (stops early on missing items / full inventory). Returns how many were made. */
export function craft(inv, r, station = null, times = 1) {
  let made = 0;
  while (made < times && Number.isInteger(times) && canCraft(inv, r, station)) {
    for (const ing of r.in) { if (ing.any) inv.removeAny(ing.any, ing.count); else inv.remove(ing.id, ing.count); }
    const left = inv.add(r.out.id, r.out.count); if (left) throw new Error('craft overflow');
    made++;
  }
  return made;
}
