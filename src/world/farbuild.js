/**
 * Far terrain tile builder (pure, runs in the world worker). A tile is a 8x8-quad heightmap sampled from the SAME
 * procedural world as the voxel chunks (generator.farSample), coloured from the same block textures (tile average),
 * with a skirt around the edge so neighbouring tiles of different detail never show cracks.
 * Layout: 81 grid vertices (row-major, i along +x, j along +z) then 4 x 9 skirt vertices (north, south, west, east).
 */
import { SEA } from '../core/config.js';
import { BLOCKS } from '../blocks/registry.js';
import { TILE_NAMES, tileAverage } from '../blocks/atlas.js';

export const GRID = 8;
export const VERTS = (GRID + 1) * (GRID + 1) + 4 * (GRID + 1);

const LEAF = [['cherry', 'cherry_leaves'], ['autumn', 'leaves_orange'], ['snow_pine', 'snow_pine_leaves'], ['jungle', 'jungle_leaves'], ['fantasy', 'blue_leaves'], ['mystic', 'blue_leaves'], ['willow', 'swamp_leaves'], ['dragon', 'leaves']];
const leafTile = (kind) => { for (const [k, t] of LEAF) if (kind?.includes(k) && TILE_NAMES.includes(t)) return t; return 'leaves'; };

const blockColour = new Map();
const topColour = (id) => { let c = blockColour.get(id); if (!c) { c = tileAverage(BLOCKS[id]?.tex?.[0] ?? 'stone'); blockColour.set(id, c); } return c; };
const WATER = tileAverage('water'), SAND = tileAverage('sand');

/** Index buffer shared by every tile. */
export function farIndices() {
  const idx = [], row = GRID + 1;
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const base = row * row;
  // skirt strips: edge vertex k of side s links to its dropped copy; the winding faces outward
  const side = (s, edge) => { // edge(k) -> grid index, dropped index = base + s*row + k
    for (let k = 0; k < GRID; k++) {
      const e0 = edge(k), e1 = edge(k + 1), d0 = base + s * row + k, d1 = d0 + 1;
      idx.push(e0, d0, e1, e1, d0, d1, e0, e1, d0, e1, d1, d0);   // two-sided so it can be seen from either side
    }
  };
  side(0, (k) => k);                       // z = z0
  side(1, (k) => GRID * row + k);          // z = z0 + size
  side(2, (k) => k * row);                 // x = x0
  side(3, (k) => k * row + GRID);          // x = x0 + size
  return new Uint16Array(idx);
}

export function buildFarTile(gen, x0, z0, size) {
  const step = size / GRID, row = GRID + 1;
  const hy = new Float32Array(row * row), rgb = new Float32Array(row * row * 3), samples = new Array(row * row);
  for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) {
    const s = gen.farSample(Math.round(x0 + i * step), Math.round(z0 + j * step));
    samples[j * row + i] = s;
    hy[j * row + i] = Math.max(s.h, SEA) + 1;                 // top face of the highest block / water surface
  }
  const pos = new Float32Array(VERTS * 3), col = new Float32Array(VERTS * 3);
  const L = [0.35, 0.85, 0.4];
  let minY = 1e9, maxY = -1e9;
  const drop = Math.max(6, step * 1.6);
  for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) {
    const k = j * row + i, s = samples[k];
    const hl = hy[j * row + Math.max(0, i - 1)], hr = hy[j * row + Math.min(GRID, i + 1)], hd = hy[Math.max(0, j - 1) * row + i], hu = hy[Math.min(GRID, j + 1) * row + i];
    const nx = (hl - hr) / (2 * step), nz = (hd - hu) / (2 * step), inv = 1 / Math.hypot(nx, 1, nz);
    const dot = Math.max(0, (nx * L[0] + L[1] + nz * L[2]) * inv);
    let c;
    if (s.h < SEA) {                                           // water: lighter in the shallows
      const depth = Math.min(1, (SEA - s.h) / 20), sh = topColour(s.top);
      const mix = Math.max(0, 1 - depth * 1.6) * 0.45;
      c = [WATER[0] + (sh[0] - WATER[0]) * mix, WATER[1] + (sh[1] - WATER[1]) * mix, WATER[2] + (sh[2] - WATER[2]) * mix];
      const d = 1 - 0.35 * depth; c = [c[0] * d, c[1] * d, c[2] * d];
    } else {
      c = topColour(s.top).slice();
      if (s.cover > 0.08 && BLOCKS[s.top]?.tex?.[0]?.startsWith('grass')) {   // forest: tint toward the biome's leaf colour
        const lf = tileAverage(leafTile(s.trees)), k = Math.min(0.62, s.cover * 0.8);
        c = [c[0] + (lf[0] * 0.9 - c[0]) * k, c[1] + (lf[1] * 0.9 - c[1]) * k, c[2] + (lf[2] * 0.9 - c[2]) * k];
      }
      const shade = 0.94 * (0.55 + 0.45 * dot / 0.85);
      c = [c[0] * shade, c[1] * shade, c[2] * shade];
    }
    const y = hy[k];
    pos[k * 3] = i * step; pos[k * 3 + 1] = y; pos[k * 3 + 2] = j * step;
    col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const base = row * row;
  const edge = [(k) => k, (k) => GRID * row + k, (k) => k * row, (k) => k * row + GRID];
  for (let s = 0; s < 4; s++) for (let k = 0; k < row; k++) {
    const e = edge[s](k), v = base + s * row + k;
    pos[v * 3] = pos[e * 3]; pos[v * 3 + 1] = pos[e * 3 + 1] - drop; pos[v * 3 + 2] = pos[e * 3 + 2];
    col[v * 3] = col[e * 3]; col[v * 3 + 1] = col[e * 3 + 1]; col[v * 3 + 2] = col[e * 3 + 2];
  }
  return { pos, col, minY: minY - drop, maxY };
}
