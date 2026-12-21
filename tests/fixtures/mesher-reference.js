// FROZEN COPY of the original per-face mesher, used only as a reference by tests/mesher.test.mjs.
/**
 * Face-culled chunk mesher with baked face shading, ambient occlusion and a
 * simple column sky light. Pure: returns typed arrays, no Three.js.
 */
import { CHUNK, HEIGHT } from '../../src/core/config.js';
import { BLOCKS, ID } from '../../src/blocks/registry.js';
import { COLUMNS, ROWS, TILE, tileIndex } from '../../src/blocks/atlas.js';

const W = CHUNK + 2;
const LAYER = W * W;
const at = (x, y, z) => (x + 1) + (z + 1) * W + (y + 1) * LAYER;

// n: normal, o: origin corner, u/v: edge vectors (u x v = n), tex: registry face slot.
export const FACES = [
  { n: [0, 1, 0], o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1], shade: 1.0, tex: 0 },
  { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 0.5, tex: 2 },
  { n: [1, 0, 0], o: [1, 0, 1], u: [0, 0, -1], v: [0, 1, 0], shade: 0.66, tex: 1 },
  { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], shade: 0.66, tex: 1 },
  { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.82, tex: 1 },
  { n: [0, 0, -1], o: [1, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], shade: 0.82, tex: 1 },
];
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO = [0.48, 0.66, 0.83, 1];

/** Copies a chunk plus a one-block border from its eight neighbours. */
function padded(getChunk) {
  const vol = new Uint8Array(LAYER * (HEIGHT + 2));
  for (let z = -1; z <= CHUNK; z++) {
    for (let x = -1; x <= CHUNK; x++) {
      const dx = Math.floor(x / CHUNK), dz = Math.floor(z / CHUNK);
      const data = getChunk(dx, dz);
      if (!data) continue;
      const column = (x - dx * CHUNK) + (z - dz * CHUNK) * CHUNK;
      for (let y = 0; y < HEIGHT; y++) vol[at(x, y, z)] = data[column + y * CHUNK * CHUNK];
    }
  }
  return vol;
}

const emptyBuffers = () => ({ position: [], uv: [], color: [], index: [] });
const finish = (b) => ({
  position: new Float32Array(b.position),
  uv: new Float32Array(b.uv),
  color: new Float32Array(b.color),
  index: new Uint32Array(b.index),
});

/** getChunk(dx,dz) returns block data for the chunk at that offset (dx,dz in -1..1). */
export function meshChunk(getChunk) {
  const vol = padded(getChunk);
  const solid = emptyBuffers(), water = emptyBuffers();

  const top = new Int16Array(LAYER).fill(-1);
  for (let c = 0; c < LAYER; c++) {
    for (let y = HEIGHT - 1; y >= 0; y--) {
      const id = vol[c + (y + 1) * LAYER];
      if (id !== ID.air && id !== ID.water && id !== ID.glass && !BLOCKS[id].plant) { top[c] = y; break; }
    }
  }
  const skyLight = (x, y, z) => {
    const depth = top[(x + 1) + (z + 1) * W] - y;
    return depth < 0 ? 1 : Math.max(0.28, 0.82 - depth * 0.09);
  };
  const occludes = (x, y, z) => (BLOCKS[vol[at(x, y, z)]].opaque ? 1 : 0);

  for (let y = 0; y < HEIGHT; y++) {
    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const id = vol[at(x, y, z)];
        if (id === ID.air) continue;
        const block = BLOCKS[id];
        if (block.plant) continue;   // crossed-quad plants have their own mesh part
        const out = id === ID.water ? water : solid;
        const lowered = id === ID.water && vol[at(x, y + 1, z)] !== ID.water;

        for (const face of FACES) {
          const [nx, ny, nz] = face.n;
          const ax = x + nx, ay = y + ny, az = z + nz;
          if (ay < 0) continue;
          const other = vol[at(ax, ay, az)];
          if (other === id && !block.opaque) continue;
          if (BLOCKS[other].opaque && !(lowered && ny === 1)) continue;

          const tile = tileIndex(block.tex[face.tex]);
          const col = tile % COLUMNS, row = Math.floor(tile / COLUMNS);
          const light = block.emissive ? 2 : face.shade * skyLight(ax, ay, az);
          const base = out.position.length / 3;
          const ao = [];

          for (const [cu, cv] of CORNERS) {
            const p = [0, 1, 2].map((i) => face.o[i] + face.u[i] * cu + face.v[i] * cv);
            out.position.push(x + p[0], y + (lowered && p[1] === 1 ? 0.875 : p[1]), z + p[2]);
            // Inset by a fraction of a texel to stop bleeding between atlas tiles.
            const e = 0.02 / TILE;
            out.uv.push((col + (cu ? 1 - e : e)) / COLUMNS, (row + (cv ? e : 1 - e)) / ROWS);

            const su = face.u.map((c) => c * (cu ? 1 : -1));
            const sv = face.v.map((c) => c * (cv ? 1 : -1));
            const s1 = occludes(ax + su[0], ay + su[1], az + su[2]);
            const s2 = occludes(ax + sv[0], ay + sv[1], az + sv[2]);
            const sc = occludes(ax + su[0] + sv[0], ay + su[1] + sv[1], az + su[2] + sv[2]);
            const level = id === ID.water || block.emissive ? 3 : s1 && s2 ? 0 : 3 - s1 - s2 - sc;
            ao.push(level);
            const shade = block.emissive ? 2 : light * AO[level];
            out.color.push(shade, shade, shade);
          }
          // Split the quad along the diagonal that interpolates AO evenly.
          const tri = ao[0] + ao[2] >= ao[1] + ao[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
          for (const k of tri) out.index.push(base + k);
        }
      }
    }
  }
  return { solid: finish(solid), water: finish(water) };
}
