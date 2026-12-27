/**
 * Block registry. IDs are stored in world data, so never renumber them.
 * tex: [top, side, bottom] tile names from atlas.js.
 */
import { SHAPES, rotate, FACINGS } from './shapes.js';
const list = [];
/** Families of oriented / stateful shaped blocks: base id -> { type, ids } (ids in facing order n,e,s,w). */
export const FAMILIES = {};
function def(id, key, name, tex, props = {}) {
  const t = Array.isArray(tex) ? tex : [tex, tex, tex];
  list[id] = Object.freeze({
    id, key, name, tex: t,
    hardness: 1, tool: null, stack: 64,
    solid: true,        // collides with the player
    opaque: true,       // hides the faces of neighbouring blocks
    liquid: false,
    sound: 'stone',
    ...props,
  });
}

def(0, 'air', 'Air', 'stone', { solid: false, opaque: false, stack: 0 });
def(1, 'grass', 'Grass Block', ['grass_top', 'grass_side', 'dirt'], { hardness: 0.6, tool: 'shovel', sound: 'grass' });
def(2, 'dirt', 'Dirt', 'dirt', { hardness: 0.5, tool: 'shovel', sound: 'grass' });
def(3, 'stone', 'Stone', 'stone', { hardness: 1.5, tool: 'pickaxe' });
def(4, 'cobblestone', 'Cobblestone', 'cobblestone', { hardness: 2, tool: 'pickaxe' });
def(5, 'sand', 'Sand', 'sand', { hardness: 0.5, tool: 'shovel', sound: 'sand' });
def(6, 'gravel', 'Gravel', 'gravel', { hardness: 0.6, tool: 'shovel', sound: 'sand' });
def(7, 'clay', 'Clay', 'clay', { hardness: 0.6, tool: 'shovel', sound: 'sand' });
def(8, 'snow', 'Snow', 'snow', { hardness: 0.2, tool: 'shovel', sound: 'sand' });
def(9, 'ice', 'Ice', 'ice', { hardness: 0.5, tool: 'pickaxe', opaque: false });
def(10, 'water', 'Water', 'water', { solid: false, opaque: false, liquid: true, hardness: Infinity, sound: 'water' });
def(11, 'bedrock', 'Bedrock', 'bedrock', { hardness: Infinity });
def(12, 'oak_log', 'Oak Log', ['oak_log_top', 'oak_log', 'oak_log_top'], { hardness: 2, tool: 'axe', sound: 'wood' });
def(13, 'birch_log', 'Birch Log', ['oak_log_top', 'birch_log', 'oak_log_top'], { hardness: 2, tool: 'axe', sound: 'wood' });
def(14, 'pine_log', 'Pine Log', ['oak_log_top', 'pine_log', 'oak_log_top'], { hardness: 2, tool: 'axe', sound: 'wood' });
def(15, 'leaves', 'Leaves', 'leaves', { hardness: 0.2, opaque: false, sound: 'grass' });
def(16, 'oak_planks', 'Oak Planks', 'oak_planks', { hardness: 2, tool: 'axe', sound: 'wood' });
def(17, 'bricks', 'Bricks', 'bricks', { hardness: 2, tool: 'pickaxe' });
def(18, 'glass', 'Glass', 'glass', { hardness: 0.3, opaque: false });

// ---- Biome update: ids 19+ (never renumber) ----------------------------------------------
const wood = { hardness: 2, tool: 'axe', sound: 'wood' };
const leaf = { hardness: 0.2, opaque: false, sound: 'grass' };
const rock = { hardness: 1.5, tool: 'pickaxe' };
const soil = { hardness: 0.6, tool: 'shovel', sound: 'grass' };
const glow = { emissive: true };
const grassBlock = (id, key, name, kind) => def(id, key, name, [`grass_${kind}_top`, `grass_${kind}_side`, 'dirt'], soil);
const plant = (id, key, name, props = {}) => def(id, key, name, key, {
  solid: false, opaque: false, plant: true, hardness: 0.05, sound: 'grass', ...props,
});

def(19, 'cherry_log', 'Cherry Log', ['cherry_log_top', 'cherry_log', 'cherry_log_top'], wood);
def(20, 'cherry_leaves', 'Cherry Blossom Leaves', 'cherry_leaves', leaf);
def(21, 'blossom_leaves', 'White Blossom Leaves', 'blossom_leaves', leaf);
def(22, 'leaves_orange', 'Orange Leaves', 'leaves_orange', leaf);
def(23, 'leaves_red', 'Red Leaves', 'leaves_red', leaf);
def(24, 'leaves_gold', 'Golden Leaves', 'leaves_gold', leaf);
grassBlock(25, 'grass_cherry', 'Blossom Grass', 'cherry');
grassBlock(26, 'grass_alpine', 'Alpine Grass', 'alpine');
grassBlock(27, 'grass_autumn', 'Autumn Grass', 'autumn');
grassBlock(28, 'grass_savanna', 'Savanna Grass', 'savanna');
grassBlock(29, 'grass_jungle', 'Jungle Grass', 'jungle');
grassBlock(30, 'grass_mystic', 'Mystic Grass', 'mystic');
grassBlock(31, 'grass_mushroom', 'Mycelium Grass', 'mushroom');
grassBlock(32, 'grass_swamp', 'Swamp Grass', 'swamp');
grassBlock(33, 'grass_persian', 'Garden Grass', 'persian');
grassBlock(34, 'grass_dragon', 'Dragon Moss Grass', 'dragon');
grassBlock(35, 'grass_meadow', 'Meadow Grass', 'meadow');
def(36, 'sandstone', 'Sandstone', 'sandstone', rock);
def(37, 'red_sand', 'Red Sand', 'red_sand', { hardness: 0.5, tool: 'shovel', sound: 'sand' });
def(38, 'red_sandstone', 'Red Sandstone', 'red_sandstone', rock);
def(39, 'canyon_a', 'Banded Rock (orange)', 'canyon_a', rock);
def(40, 'canyon_b', 'Banded Rock (tan)', 'canyon_b', rock);
def(41, 'canyon_c', 'Banded Rock (umber)', 'canyon_c', rock);
def(42, 'basalt', 'Basalt', 'basalt', { ...rock, hardness: 2 });
def(43, 'ash', 'Volcanic Ash', 'ash', { hardness: 0.5, tool: 'shovel', sound: 'sand' });
def(44, 'obsidian', 'Obsidian', 'obsidian', { ...rock, hardness: 6 });
def(45, 'magma_rock', 'Magma Rock', 'magma_rock', { ...rock, hardness: 2, ...glow });
// Lava is a liquid. Touching it sends the player back to the last safe spot (there is no health system yet).
def(46, 'lava', 'Lava', 'lava', { solid: false, opaque: true, liquid: true, hardness: Infinity, sound: 'stone', emissive: true, hot: true });
def(47, 'blue_ice', 'Blue Ice', 'blue_ice', { hardness: 1, tool: 'pickaxe', slippery: true });
def(48, 'glacier_ice', 'Glacier Ice', 'glacier_ice', { hardness: 1, tool: 'pickaxe', slippery: true });
def(49, 'crystal_blue', 'Blue Crystal', 'crystal_blue', { ...rock, opaque: false, ...glow });
def(50, 'crystal_purple', 'Purple Crystal', 'crystal_purple', { ...rock, opaque: false, ...glow });
def(51, 'crystal_teal', 'Turquoise Crystal', 'crystal_teal', { ...rock, opaque: false, ...glow });
def(52, 'mushroom_stem', 'Mushroom Stem', 'mushroom_stem', { hardness: 0.6, tool: 'axe', sound: 'wood' });
def(53, 'cap_purple', 'Glowing Purple Cap', 'cap_purple', { hardness: 0.6, tool: 'axe', sound: 'grass', ...glow });
def(54, 'cap_blue', 'Glowing Blue Cap', 'cap_blue', { hardness: 0.6, tool: 'axe', sound: 'grass', ...glow });
def(55, 'cap_red', 'Red Cap', 'cap_red', { hardness: 0.6, tool: 'axe', sound: 'grass' });
def(56, 'moss', 'Moss', 'moss', soil);
def(57, 'mud', 'Mud', 'mud', soil);
def(58, 'marble', 'Marble', 'marble', rock);
def(59, 'tile_turquoise', 'Turquoise Tile', 'tile_turquoise', rock);
def(60, 'tile_blue', 'Blue Mosaic Tile', 'tile_blue', rock);
def(61, 'palm_log', 'Palm Log', ['oak_log_top', 'palm_log', 'oak_log_top'], wood);
def(62, 'palm_leaves', 'Palm Fronds', 'palm_leaves', leaf);
def(63, 'acacia_log', 'Acacia Log', ['oak_log_top', 'acacia_log', 'oak_log_top'], wood);
def(64, 'acacia_leaves', 'Acacia Leaves', 'acacia_leaves', leaf);
def(65, 'jungle_log', 'Jungle Log', ['oak_log_top', 'jungle_log', 'oak_log_top'], wood);
def(66, 'jungle_leaves', 'Jungle Leaves', 'jungle_leaves', leaf);
def(67, 'swamp_leaves', 'Swamp Leaves', 'swamp_leaves', leaf);
def(68, 'blue_leaves', 'Blue Leaves', 'blue_leaves', leaf);
def(69, 'glow_leaves', 'Glowing Leaves', 'glow_leaves', { ...leaf, ...glow });
def(70, 'cypress_leaves', 'Cypress Needles', 'cypress_leaves', leaf);
def(71, 'snow_pine_leaves', 'Snowy Pine Needles', 'snow_pine_leaves', leaf);
def(72, 'white_sand', 'White Sand', 'white_sand', { hardness: 0.5, tool: 'shovel', sound: 'sand' });
def(73, 'coral_pink', 'Pink Coral', 'coral_pink', rock);
def(74, 'coral_orange', 'Orange Coral', 'coral_orange', rock);
def(75, 'coral_purple', 'Purple Coral', 'coral_purple', rock);
def(76, 'dragon_stone', 'Dragon Stone', 'dragon_stone', rock);
def(77, 'hay', 'Nest Straw', 'hay', { hardness: 0.4, sound: 'grass' });
def(78, 'dragon_egg', 'Dragon Egg (rare)', 'dragon_egg', { hardness: 3, tool: 'pickaxe', emissive: true });
def(79, 'cactus', 'Cactus', ['cactus_top', 'cactus_side', 'cactus_top'], { hardness: 0.4, sound: 'grass' });
// Plants are drawn as two crossed quads, have no collision and break instantly.
plant(80, 'tall_grass', 'Tall Grass'); plant(81, 'dry_grass', 'Dry Grass'); plant(82, 'grass_glow', 'Glow Grass', glow);
plant(83, 'snow_grass', 'Frosted Grass'); plant(84, 'fern', 'Fern');
plant(85, 'poppy', 'Poppy'); plant(86, 'daisy', 'Daisy'); plant(87, 'tulip', 'Tulip'); plant(88, 'lavender', 'Lavender');
plant(89, 'bluebell', 'Bluebell'); plant(90, 'cornflower', 'Cornflower'); plant(91, 'sunflower', 'Sunflower');
plant(92, 'lily', 'Lily'); plant(93, 'rose', 'Rose'); plant(94, 'cherry_flower', 'Cherry Petals Flower');
plant(95, 'alpine_flower', 'Alpine Flower'); plant(96, 'tropical_flower', 'Tropical Flower');
plant(97, 'glow_flower', 'Glow Flower', glow); plant(98, 'fire_flower', 'Fire Flower', glow);
plant(99, 'mushroom_red', 'Red Mushroom'); plant(100, 'mushroom_glow', 'Glow Mushroom', glow);
plant(101, 'dead_bush', 'Dead Bush'); plant(102, 'reed', 'Reeds'); plant(103, 'vine', 'Vine');
plant(104, 'crystal_sprout', 'Crystal Sprout', glow); plant(105, 'bush', 'Bush');

// ---- Survival update: ids 106+ (never renumber) ------------------------------------------
def(106, 'coal_ore', 'Coal Ore', 'coal_ore', rock);
def(107, 'iron_ore', 'Iron Ore', 'iron_ore', rock);
def(108, 'copper_ore', 'Copper Ore', 'copper_ore', rock);
def(109, 'gold_ore', 'Gold Ore', 'gold_ore', { ...rock, hardness: 3 });
def(110, 'diamond_ore', 'Diamond Ore', 'diamond_ore', { ...rock, hardness: 3 });
def(111, 'crafting_table', 'Crafting Table', ['crafting_table_top', 'crafting_table_side', 'oak_planks'], { ...wood, station: 'table' });
def(112, 'furnace', 'Furnace', ['furnace_top', 'furnace_front', 'furnace_top'], { ...rock, station: 'furnace' });
def(113, 'chest', 'Chest', ['chest_top', 'chest_side', 'chest_top'], { ...wood, station: 'chest' });
plant(114, 'torch', 'Torch', { emissive: true, light: { color: '#ffb347', radius: 9, flicker: true } });
def(115, 'lamp', 'Lamp', 'lamp', { hardness: 0.5, sound: 'wood', emissive: true, light: { color: '#ffe9a0', radius: 12, flicker: false } });
def(116, 'birch_planks', 'Birch Planks', 'birch_planks', wood);
def(117, 'pine_planks', 'Pine Planks', 'pine_planks', wood);
def(118, 'stone_bricks', 'Stone Bricks', 'stone_bricks', rock);

// ---- Shaped blocks: ids 119+ (never renumber). Orientation and open/closed state are separate ids. ----
const shaped = { opaque: false, shaped: true, sound: 'wood', hardness: 2, tool: 'axe' };
function family(start, type, key, name, tex, boxes, props = {}) {
  const ids = FACINGS.map((f, k) => start + k);
  ids.forEach((id, k) => def(id, k ? `${key}_${FACINGS[k]}` : key, name, tex, { ...shaped, boxes: boxes.map((b) => rotate(b, k)), family: type, base: ids[0], ...props }));
  FAMILIES[ids[0]] = { type, ids };
  return ids;
}
family(119, 'stairs', 'oak_stairs', 'Oak Stairs', 'oak_planks', SHAPES.stairs);
family(123, 'stairs', 'cobblestone_stairs', 'Cobblestone Stairs', 'cobblestone', SHAPES.stairs, { hardness: 2, tool: 'pickaxe', sound: 'stone' });
def(127, 'oak_slab', 'Oak Slab', 'oak_planks', { ...shaped, boxes: SHAPES.slab_b, family: 'slab', base: 127 });
def(128, 'oak_slab_top', 'Oak Slab', 'oak_planks', { ...shaped, boxes: SHAPES.slab_t, family: 'slab', base: 127 });
def(129, 'cobblestone_slab', 'Cobblestone Slab', 'cobblestone', { ...shaped, hardness: 2, tool: 'pickaxe', sound: 'stone', boxes: SHAPES.slab_b, family: 'slab', base: 129 });
def(130, 'cobblestone_slab_top', 'Cobblestone Slab', 'cobblestone', { ...shaped, hardness: 2, tool: 'pickaxe', sound: 'stone', boxes: SHAPES.slab_t, family: 'slab', base: 129 });
FAMILIES[127] = { type: 'slab', ids: [127, 128] }; FAMILIES[129] = { type: 'slab', ids: [129, 130] };
def(131, 'oak_fence', 'Oak Fence', 'oak_planks', { ...shaped, boxes: SHAPES.post, family: 'fence', base: 131 });
// Door: 2 blocks high. lower closed 132-135, lower open 136-139, upper closed 140-143, upper open 144-147 (n,e,s,w).
{
  const DOOR = 'Oak Door', tex = (half) => ['oak_planks', half, 'oak_planks'];
  const mk = (start, half, open, other) => FACINGS.forEach((f, k) => def(start + k, `oak_door_${half}_${open ? 'open' : 'closed'}_${f}`, DOOR,
    tex(half === 'low' ? 'door_low' : 'door_up'), { ...shaped, boxes: SHAPES.door.map((b) => rotate(b, open ? k + 3 : k)), family: 'door', base: 132, half, open, toggle: start + (open ? -4 : 4) + k - 0, partner: 0 }));
  mk(132, 'low', false); mk(136, 'low', true); mk(140, 'up', false); mk(144, 'up', true);
  // partner = same state/facing, other half; toggle = same half/facing, other state (overwrites the placeholders above)
  for (let k = 0; k < 4; k++) for (const [id, partner, toggle] of [[132 + k, 140 + k, 136 + k], [136 + k, 144 + k, 132 + k], [140 + k, 132 + k, 144 + k], [144 + k, 136 + k, 140 + k]]) list[id] = Object.freeze({ ...list[id], partner, toggle });
  FAMILIES[132] = { type: 'door', ids: [132, 133, 134, 135] };
}
def(148, 'lantern', 'Lantern', 'lantern', { ...shaped, hardness: 0.5, tool: null, emissive: true, boxes: SHAPES.lantern, family: 'lantern', base: 148, light: { color: '#ffd27a', radius: 11, flicker: false } });
def(149, 'campfire', 'Campfire', 'campfire', { ...shaped, hardness: 1, emissive: true, boxes: SHAPES.campfire, family: 'campfire', base: 149, light: { color: '#ff9a3c', radius: 10, flicker: true } });

export const BLOCKS = Object.freeze(list);
export const ID = Object.freeze(Object.fromEntries(list.map((b) => [b.key, b.id])));
