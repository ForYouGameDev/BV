/**
 * Biome discovery: which biomes the player has found, which 32 m map cells were visited, and exploration
 * statistics. Saved per world in localStorage (small: biome ids plus a capped list of cell coordinates).
 */
import { BIOMES, OCEAN } from './registry.js';

export const MAP_CELL = 32;
const MAX_CELLS = 6000;

export function createDiscovery({ storage, world }) {
  const key = `blockverse.discovery.${world}`;
  let biomes = {}, cells = new Map(), dirty = false, saveTimer = 0, distance = 0, last = null;
  try {
    const raw = JSON.parse(storage.get(key, 'null'));
    if (raw && typeof raw === 'object') {
      for (const [id, t] of Object.entries(raw.biomes ?? {})) if (BIOMES.some((b) => b.id === id) || id === 'ocean') biomes[id] = Number(t) || 0;
      for (const c of raw.cells ?? []) if (Array.isArray(c) && c.length === 3) cells.set(`${c[0]},${c[1]}`, c[2]);
      distance = Number(raw.distance) || 0;
    }
  } catch { /* damaged data: start a fresh log */ }

  const total = BIOMES.length;
  const list = () => BIOMES.map((b) => ({ id: b.id, name: b.name, color: b.color, found: b.id in biomes }));

  function save() {
    if (!dirty) return;
    dirty = false;
    try {
      storage.set(key, JSON.stringify({ v: 1, biomes, distance: Math.round(distance), cells: [...cells].map(([k, i]) => [...k.split(',').map(Number), i]) }));
    } catch { /* storage full: discovery just will not persist */ }
  }

  return {
    /** Records a biome. Returns true the first time it is found. */
    found(id) {
      if (id in biomes) return false;
      biomes[id] = Date.now(); dirty = true; save();
      return true;
    },
    /** Marks the map cell under the player; index is a BIOMES index or -1 for the ocean. */
    visit(x, z, index, dt = 0) {
      if (last) distance += Math.hypot(x - last.x, z - last.z); last = { x, z };
      const cx = Math.floor(x / MAP_CELL), cz = Math.floor(z / MAP_CELL), k = `${cx},${cz}`;
      if (!cells.has(k) && cells.size < MAX_CELLS) { cells.set(k, index); dirty = true; }
      saveTimer += dt;
      if (saveTimer > 20) { saveTimer = 0; save(); }
    },
    has: (id) => id in biomes,
    get cells() { return cells; },
    list,
    flush: save,
    reset() { biomes = {}; cells = new Map(); distance = 0; dirty = true; save(); },
    stats: () => ({ found: Object.keys(biomes).filter((id) => id !== 'ocean').length, total, cells: cells.size, kmWalked: distance / 1000 }),
    nameOf: (id) => (id === 'ocean' ? OCEAN.name : BIOMES.find((b) => b.id === id)?.name ?? id),
  };
}
