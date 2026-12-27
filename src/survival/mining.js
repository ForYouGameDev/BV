/** Mining rules: tool tiers, mining time and drops. Uses the real block registry (hardness / tool) plus the tier table below. */
import { BLOCKS } from '../blocks/registry.js';
import { ITEM, ITEMS } from './items.js';

/** Minimum pickaxe tier needed to get a drop (blocks whose registry tool is 'pickaxe' default to 1). */
const MIN_TIER = { coal_ore: 1, copper_ore: 2, iron_ore: 2, gold_ore: 3, diamond_ore: 3, obsidian: 4, crystal_blue: 3, crystal_purple: 3, crystal_teal: 3, dragon_egg: 3, dragon_stone: 2, blue_ice: 1, glacier_ice: 1 };
export const minTier = (b) => (b.tool === 'pickaxe' ? (MIN_TIER[b.key] ?? 1) : 0);

export const toolOf = (stack) => (stack ? ITEMS[stack.id]?.tool ?? null : null);
export const breakable = (id) => { const b = BLOCKS[id]; return Boolean(b) && id !== 0 && Number.isFinite(b.hardness); };

/** Can this tool harvest (get the drop of) the block? */
export function canHarvest(id, stack) {
  const b = BLOCKS[id], need = minTier(b);
  if (!need) return true;
  const t = toolOf(stack);
  return Boolean(t && t.type === 'pickaxe' && t.tier >= need);
}
/** Seconds to break the block with this tool (0.08 minimum so plants are instant but not zero). */
export function mineTime(id, stack) {
  const b = BLOCKS[id];
  if (!breakable(id)) return Infinity;
  const t = toolOf(stack), right = t && b.tool && t.type === b.tool;
  const wrongNeeded = minTier(b) > 0 && !canHarvest(id, stack);
  const base = b.hardness * (wrongNeeded ? 5 : 1.5);
  const speed = right && !wrongNeeded ? t.speed : (t && t.type === 'sword' && b.plant ? 4 : 1);
  return Math.max(0.08, base / speed);
}
/** Does using the tool on this block wear it down? (swords/other tools only when they were the right tool) */
export const wearsTool = (id, stack) => { const t = toolOf(stack), b = BLOCKS[id]; return Boolean(t) && (b.hardness > 0.1) && (t.type === b.tool || t.type === 'pickaxe' && b.tool === 'pickaxe' || t.type === 'sword'); };

const GRASSY = new Set(['grass', 'grass_cherry', 'grass_alpine', 'grass_autumn', 'grass_savanna', 'grass_jungle', 'grass_mystic', 'grass_mushroom', 'grass_swamp', 'grass_persian', 'grass_dragon', 'grass_meadow', 'moss']);
const ONE = (key, n = 1) => [{ id: ITEM[key], count: n }];

/** Drops of a block as [{id,count}]; `r` = random() in [0,1). Empty when unsuitable tool / no drop. */
export function dropsFor(id, stack, r = Math.random) {
  const b = BLOCKS[id];
  if (!breakable(id) || !canHarvest(id, stack)) return [];
  const k = b.key;
  if (GRASSY.has(k)) return ONE('dirt');
  switch (k) {
    case 'stone': return ONE('cobblestone');
    case 'coal_ore': return ONE('coal');
    case 'diamond_ore': return ONE('diamond');
    case 'ice': case 'blue_ice': case 'glacier_ice': return [];
    case 'tall_grass': case 'dry_grass': case 'grass_glow': case 'snow_grass': case 'fern': return r() < 0.3 ? ONE('seeds') : [];
    case 'bush': return r() < 0.7 ? ONE('berries', 1 + Math.floor(r() * 2)) : ONE('stick');
    case 'mushroom_red': case 'mushroom_glow': return ONE(k);
    case 'reed': case 'vine': case 'dead_bush': return r() < 0.6 ? ONE('stick') : [];
    default: break;
  }
  if (k.endsWith('leaves')) { const x = r(); return x < 0.08 && k === 'leaves' ? ONE('apple') : x < 0.28 ? ONE('stick') : x < 0.5 ? ONE(k) : []; }
  if (b.base !== undefined) return ITEMS[b.base] ? [{ id: b.base, count: 1 }] : [];   // oriented variants drop their base item
  return ITEMS[id] ? ONE(k) : [];
}
