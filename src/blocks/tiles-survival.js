/** Original 16x16 textures for the survival blocks (ores, stations, torch, lamp, planks, stone bricks). */
import { hash2 } from '../core/noise.js';

export const SURVIVAL_TILES = ['coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore', 'crafting_table_top', 'crafting_table_side', 'furnace_front', 'furnace_top', 'chest_top', 'chest_side', 'torch', 'lamp', 'birch_planks', 'pine_planks', 'stone_bricks', 'door_low', 'door_up', 'lantern', 'campfire'];
const NONE = [0, 0, 0, 0];
const clamp = (v) => Math.max(0, Math.min(255, v));
const vary = (rgb, n, amount = 24, a = 255) => [...rgb.map((c) => clamp(c + (n - 0.5) * amount)), a];
const stone = (x, y, n) => vary([128, 131, 136], n, (x + y * 3) % 11 < 3 ? 46 : 18);
const ORE = { coal_ore: [[30, 30, 34], 41], iron_ore: [[214, 164, 128], 42], copper_ore: [[216, 120, 72], 43], gold_ore: [[250, 214, 64], 44], diamond_ore: [[96, 232, 232], 45] };
const planks = (base, dark, x, y, n) => (y % 4 === 3 || x === ((y >> 2) * 5 + 3) % 16 ? vary(dark, n) : vary(base, n, 18));

export function survivalTexel(name, x, y, n) {
  if (ORE[name]) {                                           // stone with clustered speckles
    const [c, seed] = ORE[name], blob = hash2(seed, x >> 1, y >> 1) < 0.34 && hash2(seed + 9, x, y) < 0.8;
    return blob ? vary(c, n, 40) : stone(x, y, n);
  }
  switch (name) {
    case 'crafting_table_top': return x === 0 || y === 0 || x === 15 || y === 15 ? vary([96, 66, 36], n) : (x % 5 === 2 || y % 5 === 2 ? vary([112, 80, 46], n) : vary([176, 136, 82], n, 18));
    case 'crafting_table_side': return y < 4 ? vary([92, 62, 34], n) : x > 2 && x < 7 && y > 6 && y < 12 ? vary([70, 80, 96], n) : planks([176, 136, 82], [108, 80, 46], x, y, n);
    case 'furnace_front': return x < 2 || x > 13 || y < 2 || y > 13 ? stone(x, y, n) : (y > 8 && y < 13 && x > 3 && x < 12 ? vary([30, 20, 18], n) : y > 3 && y < 7 && x > 5 && x < 10 ? vary(y > 4 ? [255, 160, 40] : [200, 60, 20], n, 30) : vary([108, 110, 116], n, 18));
    case 'furnace_top': return x < 2 || x > 13 || y < 2 || y > 13 ? stone(x, y, n) : vary([60, 62, 68], n, 16);
    case 'chest_top': return x === 0 || y === 0 || x === 15 || y === 15 ? vary([70, 46, 24], n) : vary([150, 104, 52], n, 18);
    case 'chest_side': return y === 6 || y === 7 ? vary([66, 66, 72], n) : (x === 7 || x === 8) && y > 4 && y < 10 ? vary([230, 200, 80], n, 14) : x === 0 || x === 15 || y === 0 || y === 15 ? vary([70, 46, 24], n) : vary([150, 104, 52], n, 18);
    case 'torch': return x >= 7 && x <= 8 && y >= 5 ? vary([122, 84, 40], n, 18) : x >= 6 && x <= 9 && y >= 1 && y <= 4 ? vary(y < 3 ? [255, 224, 96] : [255, 150, 30], n, 20) : NONE;
    case 'lamp': { const edge = x < 2 || y < 2 || x > 13 || y > 13 || x === 7 || x === 8 || y === 7 || y === 8; return edge ? vary([150, 110, 60], n, 16) : vary([255, 232, 150], n, 22); }
    case 'birch_planks': return planks([226, 214, 170], [170, 158, 118], x, y, n);
    case 'pine_planks': return planks([132, 96, 62], [84, 58, 36], x, y, n);
    case 'stone_bricks': return y % 8 === 7 || (x + ((y >> 3) % 2) * 8) % 16 === 0 ? vary([84, 86, 92], n, 14) : vary([136, 138, 144], n, 20);
    case 'door_low': return x < 1 || x > 14 || y < 1 ? vary([84, 58, 32], n) : (x === 7 || x === 8) ? vary([96, 66, 36], n) : x > 11 && y > 6 && y < 10 ? vary([230, 200, 80], n, 14) : planks([164, 120, 70], [112, 80, 44], x, y, n);
    case 'door_up': return x < 1 || x > 14 || y > 14 ? vary([84, 58, 32], n) : (x === 7 || x === 8) ? vary([96, 66, 36], n) : x > 2 && x < 13 && y > 3 && y < 8 ? vary([150, 200, 230], n, 14, 200) : planks([164, 120, 70], [112, 80, 44], x, y, n);
    case 'lantern': { const frame = x < 4 || x > 11 || y < 3 || y > 12 || x === 7 || x === 8; return frame ? vary([60, 58, 62], n, 14) : vary([255, 214, 110], n, 22); }
    case 'campfire': { const log = (y + x) % 5 < 2; const fire = x > 4 && x < 11 && y > 4 && y < 11 && hash2(61, x, y) < 0.8; return fire ? vary(y > 7 ? [255, 190, 50] : [240, 90, 20], n, 30) : log ? vary([100, 70, 40], n, 20) : vary([58, 52, 48], n, 16); }
    default: return null;
  }
}
