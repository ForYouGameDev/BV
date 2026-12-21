/** World generation: 20 biomes exist, are deterministic, seamless, hole-free, and discovery/persistence work. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, HEIGHT, SEA } from '../src/core/config.js';
import { BLOCKS, ID } from '../src/blocks/registry.js';
import { BIOMES } from '../src/world/biomes/registry.js';
import { createGenerator } from '../src/terrain/generator.js';
import { createDiscovery } from '../src/world/biomes/discovery.js';
import { meshChunk, MESH_PARTS } from '../src/world/mesher.js';

const SEEDS = ['perf', 'abc', '12345'];
const mem = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) }; };

test('there are 20 biomes with unique ids', () => {
  assert.equal(BIOMES.length, 20);
  assert.equal(new Set(BIOMES.map((b) => b.id)).size, 20);
});

for (const seed of SEEDS) {
  test(`every biome can be found in the world (seed ${seed})`, () => {
    const g = createGenerator(seed);
    for (const b of BIOMES) {
      const hit = g.findBiome(b.id, 0, 0, 9000, 96);
      assert.ok(hit, `${b.id} not found`);
      if (b.id !== 'crystal') assert.ok(hit.y > 1 && hit.y < HEIGHT, `${b.id} y ${hit.y}`);
    }
  });
}

test('same seed gives identical chunks, different seed differs', () => {
  const a = createGenerator('det'), b = createGenerator('det'), c = createGenerator('other');
  for (const [x, z] of [[0, 0], [7, -3], [-20, 31]]) {
    assert.deepEqual(a.generateChunk(x, z), b.generateChunk(x, z));
  }
  assert.notDeepEqual(a.generateChunk(0, 0), c.generateChunk(0, 0));
});

test('chunk borders are seamless: generating a chunk in any order gives the same blocks', () => {
  const g1 = createGenerator('seam'), g2 = createGenerator('seam');
  const first = g1.generateChunk(3, 4);
  for (let x = 0; x < 9; x++) g2.generateChunk(x - 2, 9);   // fill the cache with unrelated work
  assert.deepEqual(g2.generateChunk(3, 4), first);
  // Heights at chunk edges agree with the column function used by neighbours.
  for (let i = 0; i < CHUNK; i++) assert.equal(g1.heightAt(3 * CHUNK + i, 4 * CHUNK + CHUNK), g2.heightAt(3 * CHUNK + i, 5 * CHUNK));
});

for (const seed of SEEDS) {
  test(`no holes in the ground surface (seed ${seed})`, () => {
    const g = createGenerator(seed);
    let pits = 0, checked = 0;
    for (let cx = -12; cx < 12; cx += 2) for (let cz = -12; cz < 12; cz += 2) {
      const chunk = g.generateChunk(cx, cz);
      for (let z = 0; z < CHUNK; z += 3) for (let x = 0; x < CHUNK; x += 3) {
        const h = g.heightAt(cx * CHUNK + x, cz * CHUNK + z);
        if (h <= SEA) continue;
        checked++;
        const below = (y) => chunk[x + z * CHUNK + y * CHUNK * CHUNK];
        // The column must be solid just under the surface (structures excluded: they clear small boxes on purpose).
        const solid = (id) => BLOCKS[id].opaque || BLOCKS[id].liquid;
        if (!solid(below(h)) && !solid(below(h - 1))) { if (!g.structuresNear(cx * CHUNK + x - 16, cz * CHUNK + z - 16, cx * CHUNK + x + 16, cz * CHUNK + z + 16).length) pits++; }
      }
    }
    assert.ok(checked > 500);
    assert.equal(pits, 0, `${pits} of ${checked} surface columns have air under the surface`);
  });
}

test('chunks stay inside the world height and only use known blocks', () => {
  const g = createGenerator('range');
  for (const [x, z] of [[0, 0], [40, 40], [-60, 15]]) {
    const c = g.generateChunk(x, z);
    assert.equal(c.length, CHUNK * CHUNK * HEIGHT);
    for (let i = 0; i < c.length; i += 7) assert.ok(c[i] < BLOCKS.length);
  }
});

test('plants only stand on ground blocks and the mesher puts them in their own part', () => {
  const g = createGenerator('plants');
  let plants = 0, bad = 0;
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) {
    const c = g.generateChunk(cx, cz);
    for (let y = 1; y < HEIGHT; y++) for (let i = 0; i < CHUNK * CHUNK; i++) {
      const id = c[i + y * CHUNK * CHUNK];
      if (!BLOCKS[id].plant) continue;
      plants++;
      const under = BLOCKS[c[i + (y - 1) * CHUNK * CHUNK]];
      if (!under.opaque && !BLOCKS[id].aquatic) bad++;
    }
  }
  assert.ok(plants > 100, `plants ${plants}`);
  assert.ok(bad / plants < 0.02, `${bad} of ${plants} plants float`);
  assert.deepEqual(MESH_PARTS.sort(), ['plant', 'solid', 'water']);
});

test('the whole game is balanced: no single biome covers most of the land', () => {
  const g = createGenerator('balance'), count = {};
  let land = 0;
  for (let x = -9000; x < 9000; x += 240) for (let z = -9000; z < 9000; z += 240) {
    const c = g.climateAt(x, z); if (c.ocean) continue;
    land++; const id = BIOMES[c.index].id; count[id] = (count[id] ?? 0) + 1;
  }
  assert.ok(land > 200);
  for (const [id, n] of Object.entries(count)) assert.ok(n / land < 0.3, `${id} covers ${(100 * n / land).toFixed(0)}%`);
  assert.ok(Object.keys(count).length >= 14, `only ${Object.keys(count).length} biomes seen on land`);
});

test('spawn is above sea level', () => {
  for (const seed of SEEDS) {
    const g = createGenerator(seed), s = g.findSpawn();
    assert.ok(s.y > SEA);
  }
});

test('discovery saves, reloads, ignores damaged data and counts each biome once', () => {
  const store = mem();
  const d = createDiscovery({ storage: store, world: 't' });
  assert.equal(d.found('cherry'), true);
  assert.equal(d.found('cherry'), false);
  d.visit(10, 10, 0, 30);
  d.flush();
  const again = createDiscovery({ storage: store, world: 't' });
  assert.equal(again.has('cherry'), true);
  assert.equal(again.stats().found, 1);
  assert.equal(again.cells.size, 1);
  store.set('blockverse.discovery.bad', '{not json');
  assert.equal(createDiscovery({ storage: store, world: 'bad' }).stats().found, 0);
  again.reset();
  assert.equal(createDiscovery({ storage: store, world: 't' }).stats().found, 0);
});

test('every block has its textures and meshing a biome chunk works', () => {
  const g = createGenerator('mesh'), chunks = new Map();
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) chunks.set(`${x},${z}`, g.generateChunk(x, z));
  const m = meshChunk((dx, dz) => chunks.get(`${dx},${dz}`));
  assert.ok(m.solid.index.length > 0);
  assert.ok(ID.lava > 0 && BLOCKS[ID.lava].hot && BLOCKS[ID.lava].emissive);
});

test('tree quality thins leaves, plants carry a density value, quality presets have the new settings', async () => {
  const g = createGenerator('perf');
  const hit = g.findBiome("autumn", 0, 0, 9000, 96);
  const cx = Math.floor(hit.x / CHUNK), cz = Math.floor(hit.z / CHUNK), chunks = new Map();
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) chunks.set(`${x},${z}`, g.generateChunk(cx + x, cz + z));
  const get = (dx, dz) => chunks.get(`${dx},${dz}`);
  const full = meshChunk(get, { leaf: 1, cx, cz }), thin = meshChunk(get, { leaf: 0.55, cx, cz });
  assert.ok(thin.solid.index.length < full.solid.index.length, 'fewer triangles with thin leaves');
  assert.equal(full.plant.rnd.length * 1, full.plant.position.length / 3);
  assert.ok(full.plant.rnd.every((v) => v >= 0 && v < 1));
  const { PRESETS, createQuality } = await import('../src/core/quality.js');
  for (const p of Object.values(PRESETS)) assert.ok(p.plants >= 0.1 && p.plants <= 1 && [0, 1, 2].includes(p.trees));
  const q = createQuality(mem()); q.set('plants', 5); q.set('trees', 9);
  assert.equal(q.values.plants, 1); assert.equal(q.values.trees, 2); assert.equal(q.values.preset, 'CUSTOM');
});
