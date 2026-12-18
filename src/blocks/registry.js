/**
 * Block registry. IDs are stored in world data, so never renumber them.
 * tex: [top, side, bottom] tile names from atlas.js.
 */
const list = [];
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

export const BLOCKS = Object.freeze(list);
export const ID = Object.freeze(Object.fromEntries(list.map((b) => [b.key, b.id])));
