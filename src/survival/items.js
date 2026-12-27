/**
 * Item registry. Block items use the block id (< 256, same ids as the world); other items start at 256.
 * Tools: stack 1 with durability. Add new items here; recipes/drops refer to them by key.
 */
import { BLOCKS } from '../blocks/registry.js';

export const ITEMS = [];            // id -> def (sparse)
export const ITEM = {};             // key -> id
const reg = (def) => { ITEMS[def.id] = Object.freeze({ stack: 64, kind: 'material', desc: '', ...def }); ITEM[def.key] = def.id; };

for (const b of BLOCKS) {
  if (!b || b.id === 0 || b.stack === 0 || b.id === 10 || b.id === 11 || b.id === 46) continue;
  if (b.base !== undefined && b.base !== b.id) continue;                       // orientation / state variants are not separate items   // air, water, bedrock, lava are not items
  reg({ id: b.id, key: b.family === 'door' ? 'oak_door' : b.key, name: b.name, kind: 'block', desc: b.plant ? 'Decoration. Place it anywhere.' : 'A building block.' });
}

let next = 256;
const mat = (key, name, desc, extra = {}) => reg({ id: next++, key, name, desc, ...extra });
mat('stick', 'Stick', 'Used to make tools and torches.');
mat('coal', 'Coal', 'Fuel for furnaces, makes torches.', { fuel: 80 });
mat('iron_ingot', 'Iron Ingot', 'Smelted from iron ore.');
mat('gold_ingot', 'Gold Ingot', 'Smelted from gold ore.');
mat('copper_ingot', 'Copper Ingot', 'Smelted from copper ore.');
mat('diamond', 'Diamond', 'The hardest tool material.');
mat('brick', 'Brick', 'Baked clay.');
mat('seeds', 'Seeds', 'Collected from tall grass.');
mat('apple', 'Apple', 'Restores 4 hunger.', { kind: 'food', food: { hunger: 4, sat: 2.4 } });
mat('berries', 'Berries', 'Restores 2 hunger.', { kind: 'food', food: { hunger: 2, sat: 1.2 } });
mat('mushroom_food', 'Mushroom', 'Restores 2 hunger.', { kind: 'food', food: { hunger: 2, sat: 1.2 } });
mat('raw_fish', 'Raw Fish', 'Cook it in a furnace.', { kind: 'food', food: { hunger: 1, sat: 0.4 } });
mat('cooked_fish', 'Cooked Fish', 'Restores 6 hunger.', { kind: 'food', food: { hunger: 6, sat: 7 } });
mat('raw_meat', 'Raw Meat', 'Cook it in a furnace.', { kind: 'food', food: { hunger: 2, sat: 0.8 } });
mat('cooked_meat', 'Cooked Meat', 'Restores 8 hunger.', { kind: 'food', food: { hunger: 8, sat: 12.8 } });
mat('baked_potato', 'Baked Root', 'Restores 5 hunger.', { kind: 'food', food: { hunger: 5, sat: 6 } });

export const TIERS = {
  wood: { tier: 1, speed: 2, dur: 59, dmg: 0, name: 'Wooden', mat: 'oak_planks' },
  stone: { tier: 2, speed: 4, dur: 131, dmg: 1, name: 'Stone', mat: 'cobblestone' },
  iron: { tier: 3, speed: 6, dur: 250, dmg: 2, name: 'Iron', mat: 'iron_ingot' },
  gold: { tier: 1, speed: 12, dur: 32, dmg: 0, name: 'Golden', mat: 'gold_ingot' },
  diamond: { tier: 4, speed: 8, dur: 1561, dmg: 3, name: 'Diamond', mat: 'diamond' },
};
export const TOOL_TYPES = { pickaxe: { dmg: 2 }, axe: { dmg: 3 }, shovel: { dmg: 1 }, sword: { dmg: 4 } };
for (const [tk, t] of Object.entries(TIERS)) for (const [type, ty] of Object.entries(TOOL_TYPES)) {
  reg({ id: next++, key: `${tk}_${type}`, name: `${t.name} ${type[0].toUpperCase()}${type.slice(1)}`, kind: 'tool', stack: 1, desc: `${type === 'sword' ? 'A weapon.' : `Mines ${type === 'pickaxe' ? 'stone and ores' : type === 'axe' ? 'wood' : 'soil'} faster.`} Durability ${t.dur}.`, tool: { type, tier: t.tier, speed: t.speed, dur: t.dur, dmg: ty.dmg + t.dmg } });
}

export const itemOf = (id) => ITEMS[id] ?? null;
export const stackLimit = (id) => ITEMS[id]?.stack ?? 0;
export const isTool = (id) => Boolean(ITEMS[id]?.tool);
export const isFood = (id) => Boolean(ITEMS[id]?.food);
export const isBlockItem = (id) => ITEMS[id]?.kind === 'block';
