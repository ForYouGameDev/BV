/** The greedy mesher must draw exactly what the old one-quad-per-face mesher drew. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenerator } from '../src/terrain/generator.js';
import { meshChunk } from '../src/world/mesher.js';
import { meshChunk as reference } from './fixtures/mesher-reference.js';
import { COLUMNS, ROWS } from '../src/blocks/atlas.js';
import { CHUNK, HEIGHT } from '../src/core/config.js';
import { ID } from '../src/blocks/registry.js';

const r4 = (n) => Math.round(n * 1e4) / 1e4;

/** Splits every quad into unit quads and returns sorted text records. */
export function records(part, merged) {
  const out = [];
  const pos = part.position;
  for (let q = 0; q < pos.length / 12; q++) {
    const v = (k) => [pos[(q * 4 + k) * 3], pos[(q * 4 + k) * 3 + 1], pos[(q * 4 + k) * 3 + 2]];
    const shade = (k) => r4(part.color[(q * 4 + k) * 3]);
    let tile, w = 1, h = 1;
    if (merged) {
      tile = part.tile[q * 8 + 1] * COLUMNS + Math.floor(part.tile[q * 8]);
      w = part.uv[q * 8 + 4] - part.uv[q * 8]; h = part.uv[q * 8 + 7] - part.uv[q * 8 + 1];
    } else {
      const col = Math.floor(part.uv[q * 8] * COLUMNS), row = Math.floor(part.uv[q * 8 + 1] * ROWS);
      tile = row * COLUMNS + col;
    }
    const diag = part.index[q * 6 + 1] === q * 4 + 1 && part.index[q * 6 + 2] === q * 4 + 2 && part.index[q * 6 + 4] === q * 4 + 2 ? 'A' : 'B';
    const p = (a, b) => v(0).map((c, i) => c + (v(1)[i] - c) * (a / w) + (v(3)[i] - c) * (b / h));
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const corners = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)].map((c) => c.map(r4).join(','));
        out.push(`${tile}|${corners.join(';')}|${shade(0)},${shade(1)},${shade(2)},${shade(3)}|${diag}`);
      }
    }
  }
  return out.sort();
}

function world(seed, R = 2) {
  const gen = createGenerator(seed), chunks = new Map();
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) chunks.set(`${x},${z}`, gen.generateChunk(x, z));
  return chunks;
}
const edit = (chunks, n) => {
  let s = 12345;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const c = chunks.get('0,0');
  for (let k = 0; k < n; k++) {
    const x = Math.floor(rnd() * CHUNK), z = Math.floor(rnd() * CHUNK), y = 20 + Math.floor(rnd() * 40);
    c[x + z * CHUNK + y * CHUNK * CHUNK] = [ID.air, ID.glass, ID.water, ID.leaves, ID.oak_planks, ID.stone][Math.floor(rnd() * 6)];
  }
};

for (const seed of ['alpha', 'beta', '12345']) {
  test(`greedy draws the same faces as the reference (seed ${seed})`, () => {
    const chunks = world(seed);
    edit(chunks, 400);
    for (const [cx, cz] of [[0, 0], [1, 0], [0, -1]]) {
      const get = (dx, dz) => chunks.get(`${cx + dx},${cz + dz}`);
      const ref = reference(get), greedy = meshChunk(get), plain = meshChunk(get, { greedy: false });
      for (const name of ['solid', 'water']) {
        assert.deepEqual(records(greedy[name], true), records(ref[name], false), `${name} greedy ${cx},${cz}`);
        assert.deepEqual(records(plain[name], true), records(ref[name], false), `${name} unmerged ${cx},${cz}`);
      }
    }
  });
}

test('greedy merging really removes triangles', () => {
  const chunks = world('alpha');
  const get = (dx, dz) => chunks.get(`${dx},${dz}`);
  const a = meshChunk(get), b = meshChunk(get, { greedy: false });
  const tris = (m) => (m.solid.index.length + m.water.index.length) / 3;
  assert.ok(tris(a) < tris(b) * 0.97, `${tris(a)} vs ${tris(b)}`);
});

test('missing neighbour chunks do not crash and an empty chunk is empty', () => {
  const m = meshChunk(() => null);
  assert.equal(m.solid.index.length + m.water.index.length, 0);
  const only = new Uint8Array(CHUNK * CHUNK * HEIGHT).fill(ID.stone);
  const r = meshChunk((dx, dz) => (dx === 0 && dz === 0 ? only : null));
  assert.ok(r.solid.index.length > 0);
});
