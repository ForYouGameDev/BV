/** Procedural 16x16 item icons (original pixel art) and item colours for drops. Block items reuse the atlas tile. */
import { BLOCKS } from '../blocks/registry.js';
import { COLUMNS, TILE, tileIndex, tileAverage } from '../blocks/atlas.js';
import { ITEMS } from './items.js';

const TIER_COLOR = { wood: '#b8894a', stone: '#8d9096', iron: '#dfe3ea', gold: '#f5c542', diamond: '#58e6e6' };
const COLORS = { stick: '#9a6b35', coal: '#26262c', iron_ingot: '#dfe3ea', gold_ingot: '#f5c542', copper_ingot: '#d9803f', diamond: '#58e6e6', brick: '#b5503c', seeds: '#8ec04a', apple: '#d8312f', berries: '#7a2a8a', mushroom_food: '#c9a27a', raw_fish: '#7fa6c4', cooked_fish: '#c98a4a', raw_meat: '#d97a7a', cooked_meat: '#8a4a2a', baked_potato: '#d8a95a' };
export function itemColor(id) {
  const it = ITEMS[id]; if (!it) return '#ff00ff';
  if (it.kind === 'block') { const [r, g, b] = tileAverage(BLOCKS[id].tex[1]); return `#${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`; }
  if (it.tool) return TIER_COLOR[it.key.split('_')[0]] ?? '#aaaaaa';
  return COLORS[it.key] ?? '#cccccc';
}

const cache = new Map();
const px = (g, c, pts) => { g.fillStyle = c; for (const [x, y, w = 1, h = 1] of pts) g.fillRect(x, y, w, h); };
function paint(it, g) {
  const c = itemColor(it.id), dark = '#00000055';
  if (it.tool) {
    const wood = '#8a5a2b', t = it.tool.type;
    for (let i = 0; i < 9; i++) px(g, wood, [[3 + i, 12 - i]]);                          // handle, diagonal
    if (t === 'pickaxe') { px(g, c, [[4, 3, 8, 2], [3, 4, 2, 2], [11, 4, 2, 2]]); px(g, dark, [[4, 5, 8, 1]]); }
    else if (t === 'axe') { px(g, c, [[7, 2, 5, 2], [8, 4, 4, 3], [11, 4, 2, 4]]); px(g, dark, [[8, 7, 4, 1]]); }
    else if (t === 'shovel') { px(g, c, [[10, 2, 3, 4], [11, 1, 1, 1]]); px(g, dark, [[10, 5, 3, 1]]); }
    else { for (let i = 0; i < 9; i++) px(g, c, [[5 + i, 10 - i], [6 + i, 10 - i]]); px(g, wood, [[3, 12, 3, 1], [3, 13, 1, 1]]); px(g, '#6a4420', [[4, 10, 3, 1], [5, 9, 1, 3]]); }
    return;
  }
  switch (it.key) {
    case 'stick': for (let i = 0; i < 10; i++) px(g, c, [[3 + i, 12 - i]]); break;
    case 'coal': px(g, c, [[4, 5, 8, 7], [5, 4, 6, 1], [5, 12, 6, 1]]); px(g, '#5a5a66', [[6, 6, 2, 1], [9, 8, 1, 2]]); break;
    case 'iron_ingot': case 'gold_ingot': case 'copper_ingot': px(g, c, [[3, 6, 10, 5]]); px(g, '#ffffff66', [[3, 6, 10, 1]]); px(g, dark, [[3, 10, 10, 1]]); break;
    case 'diamond': px(g, c, [[5, 3, 6, 2], [3, 5, 10, 3], [5, 8, 6, 2], [7, 10, 2, 2]]); px(g, '#ffffffaa', [[6, 4, 2, 1], [4, 6, 2, 1]]); break;
    case 'brick': px(g, c, [[3, 5, 10, 6]]); px(g, '#d8c8b0', [[3, 8, 10, 1], [8, 5, 1, 3]]); break;
    case 'seeds': px(g, c, [[4, 5], [8, 4], [11, 6], [6, 9], [10, 10], [5, 12], [9, 8]]); break;
    case 'apple': px(g, c, [[4, 5, 8, 7], [5, 4, 6, 1], [5, 12, 6, 1]]); px(g, '#4a8a2a', [[8, 2, 2, 2]]); px(g, '#ffffff66', [[5, 6, 1, 2]]); break;
    case 'berries': px(g, c, [[4, 7, 4, 4], [8, 5, 4, 4], [6, 10, 4, 3]]); px(g, '#3a8a3a', [[7, 3, 2, 2]]); break;
    case 'mushroom_food': px(g, '#c05a3a', [[3, 4, 10, 4], [5, 3, 6, 1]]); px(g, '#e8dcc8', [[6, 8, 4, 5]]); break;
    case 'raw_fish': case 'cooked_fish': px(g, c, [[3, 6, 8, 5], [11, 5, 3, 7]]); px(g, '#101010', [[5, 7]]); px(g, '#ffffff55', [[4, 6, 6, 1]]); break;
    case 'raw_meat': case 'cooked_meat': px(g, c, [[3, 4, 9, 8]]); px(g, '#f4eadc', [[10, 8, 3, 3], [12, 10, 2, 2]]); px(g, dark, [[3, 11, 9, 1]]); break;
    case 'baked_potato': px(g, c, [[3, 5, 10, 7]]); px(g, '#8a6a2a', [[5, 7, 1, 1], [9, 9, 1, 1]]); break;
    default: px(g, c, [[4, 4, 8, 8]]);
  }
}

/** A fresh canvas icon for an item id. Block items copy their atlas tile (plants: the sprite). */
export function itemIcon(id, atlasCanvas) {
  let base = cache.get(id);
  if (!base) {
    base = document.createElement('canvas'); base.width = base.height = TILE; const g = base.getContext('2d'); const it = ITEMS[id];
    if (!it) { g.fillStyle = '#f0f'; g.fillRect(0, 0, 16, 16); }
    else if (it.kind === 'block') { const i = tileIndex(BLOCKS[id].tex[1]); g.drawImage(atlasCanvas, (i % COLUMNS) * TILE, Math.floor(i / COLUMNS) * TILE, TILE, TILE, 0, 0, TILE, TILE); }
    else paint(it, g);
    cache.set(id, base);
  }
  const c = document.createElement('canvas'); c.width = c.height = TILE; c.getContext('2d').drawImage(base, 0, 0); return c;
}
