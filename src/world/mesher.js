/**
 * Chunk mesher: face culling, baked face shading, ambient occlusion, column sky light and
 * greedy merging. Pure: returns typed arrays, no Three.js, so it also runs inside a worker.
 *
 * Greedy merging joins neighbouring faces on the same plane when they use the same texture
 * tile and all four of their corners have exactly the same brightness. Faces whose corners
 * differ (ambient occlusion, light gradients) and lowered water tops stay single quads, so the
 * picture is identical to the old one-quad-per-face mesher, just with fewer triangles.
 *
 * Vertex layout: position(3), uv(2, repeats once per block across a merged quad),
 * tile(2, atlas column and row), color(3), index.
 */
import { CHUNK, HEIGHT } from '../core/config.js';
import { BLOCKS, ID } from '../blocks/registry.js';
import { hash2 } from '../core/noise.js';
import { tileIndex, COLUMNS } from '../blocks/atlas.js';
import { rotate, FENCE_ARM } from '../blocks/shapes.js';

const W = CHUNK + 2;
const LAYER = W * W;
const at = (x, y, z) => (x + 1) + (z + 1) * W + (y + 1) * LAYER;
const DIMS = [CHUNK, HEIGHT, CHUNK];

// n: normal, o: origin corner, u/v: edge vectors (u x v = n), tex: registry face slot.
export const FACES = [
  { n: [0, 1, 0], o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1], shade: 1.0, tex: 0 },
  { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 0.5, tex: 2 },
  { n: [1, 0, 0], o: [1, 0, 1], u: [0, 0, -1], v: [0, 1, 0], shade: 0.66, tex: 1 },
  { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], shade: 0.66, tex: 1 },
  { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.82, tex: 1 },
  { n: [0, 0, -1], o: [1, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], shade: 0.82, tex: 1 },
];
const AXIS = (vec) => (vec[0] ? 0 : vec[1] ? 1 : 2);
const FACE_AXES = FACES.map((f) => ({ a: AXIS(f.n), ua: AXIS(f.u), va: AXIS(f.v) }));
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO = [0.48, 0.66, 0.83, 1];
const OPAQUE = new Uint8Array(BLOCKS.length);
const PLANT = new Uint8Array(BLOCKS.length), EMIT = new Uint8Array(BLOCKS.length);
BLOCKS.forEach((b, i) => { OPAQUE[i] = b.opaque ? 1 : 0; PLANT[i] = b.plant ? 1 : 0; EMIT[i] = b.emissive ? 1 : 0; });
const SHAPED = new Uint8Array(BLOCKS.length), FENCE = new Uint8Array(BLOCKS.length);
BLOCKS.forEach((b, i) => { SHAPED[i] = b.shaped ? 1 : 0; FENCE[i] = b.family === 'fence' ? 1 : 0; });
const TREEPART = new Uint8Array(BLOCKS.length);   // leaves, logs, mushroom caps: flagged so shadows can skip them (see streamer.js)
BLOCKS.forEach((b, i) => { TREEPART[i] = /leaves|_log$|^cap_/.test(b.key) ? 1 : 0; });
const LEAF = new Uint8Array(BLOCKS.length);
BLOCKS.forEach((b, i) => { LEAF[i] = b.key.includes('leaves') ? 1 : 0; });
const GLOW = 2; // a vertex colour of 2 tells the shader "light-emitting": it ignores day/night dimming

/**
 * Tree quality: keeps only a fraction of every leaf block (fewer faces to draw). The choice depends on the world
 * position, so neighbouring chunks agree and the same tree always thins the same way.
 */
function thinLeaves(vol, keep, cx, cz) {
  for (let y = 0; y < HEIGHT; y++) for (let z = -1; z <= CHUNK; z++) for (let x = -1; x <= CHUNK; x++) {
    const i = at(x, y, z);
    if (LEAF[vol[i]] && hash2(53, cx * CHUNK + x + y * 7, cz * CHUNK + z) > keep) vol[i] = ID.air;
  }
}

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

export const MESH_PARTS = ['solid', 'water', 'plant'];
const emptyBuffers = (extra = false) => ({ position: [], uv: [], tile: [], color: [], index: [], ...(extra ? { rnd: [] } : {}) });
const finish = (b) => ({
  position: new Float32Array(b.position),
  uv: new Float32Array(b.uv),
  tile: new Float32Array(b.tile),
  color: new Float32Array(b.color),
  index: new Uint32Array(b.index),
  ...(b.rnd ? { rnd: new Float32Array(b.rnd) } : {}),
});

// Scratch memory reused between calls (one mesher runs at a time per thread).
const MASK = CHUNK * HEIGHT;
const mTile = new Int16Array(MASK), mKind = new Uint8Array(MASK), mFlat = new Uint8Array(MASK);
const mShade = new Float32Array(MASK * 4), mAo = new Uint8Array(MASK * 4), mUsed = new Uint8Array(MASK);

/**
 * getChunk(dx,dz) returns block data for the chunk at that offset (dx,dz in -1..1).
 * options.greedy (default true) turns merging off when false.
 */
export function meshChunk(getChunk, { greedy = true, leaf = 1, cx = 0, cz = 0 } = {}) {
  const vol = padded(getChunk);
  if (leaf < 1) thinLeaves(vol, leaf, cx, cz);
  const solid = emptyBuffers(), water = emptyBuffers(), plant = emptyBuffers(true);

  const top = new Int16Array(LAYER).fill(-1);
  for (let c = 0; c < LAYER; c++) {
    for (let y = HEIGHT - 1; y >= 0; y--) {
      const id = vol[c + (y + 1) * LAYER];
      if (id !== ID.air && id !== ID.water && id !== ID.glass && !PLANT[id]) { top[c] = y; break; }
    }
  }
  const skyLight = (x, y, z) => {
    const depth = top[(x + 1) + (z + 1) * W] - y;
    return depth < 0 ? 1 : Math.max(0.28, 0.82 - depth * 0.09);
  };
  const occludes = (x, y, z) => OPAQUE[vol[at(x, y, z)]];

  function emit(out, face, x0, y0, z0, w, h, tile, shades, ao, lowered) {
    const base = out.position.length / 3;
    const flag = tile >= 1024 ? 0.5 : 0;      // +0.5 on the tile column marks tree blocks; the shader floors it
    tile %= 1024;
    const col = (tile % COLUMNS) + flag, row = Math.floor(tile / COLUMNS);
    const { ua, va } = FACE_AXES[FACES.indexOf(face)];
    const start = [x0, y0, z0];
    if (face.u[ua] < 0) start[ua] += w - 1;
    if (face.v[va] < 0) start[va] += h - 1;
    for (let k = 0; k < 4; k++) {
      const [cu, cv] = CORNERS[k];
      const px = start[0] + face.o[0] + face.u[0] * cu * w + face.v[0] * cv * h;
      const py = start[1] + face.o[1] + face.u[1] * cu * w + face.v[1] * cv * h;
      const pz = start[2] + face.o[2] + face.u[2] * cu * w + face.v[2] * cv * h;
      const isTop = face.o[1] + face.u[1] * cu + face.v[1] * cv === 1;
      out.position.push(px, lowered && isTop ? y0 + 0.875 : py, pz);
      out.uv.push(cu * w, cv * h);
      out.tile.push(col, row);
      out.color.push(shades[k], shades[k], shades[k]);
    }
    const tri = ao[0] + ao[2] >= ao[1] + ao[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
    for (const k of tri) out.index.push(base + k);
  }

  const cell = [0, 0, 0];
  for (let fi = 0; fi < 6; fi++) {
    const face = FACES[fi], { a, ua, va } = FACE_AXES[fi];
    const [nx, ny, nz] = face.n;
    const nU = DIMS[ua], nV = DIMS[va];
    for (let s = 0; s < DIMS[a]; s++) {
      let any = false;
      for (let j = 0; j < nV; j++) {
        for (let i = 0; i < nU; i++) {
          const m = i + j * nU;
          mTile[m] = -1; mUsed[m] = 0;
          cell[a] = s; cell[ua] = i; cell[va] = j;
          const x = cell[0], y = cell[1], z = cell[2];
          const id = vol[at(x, y, z)];
          if (id === ID.air || PLANT[id] || SHAPED[id]) continue;
          const em = EMIT[id];
          const ax = x + nx, ay = y + ny, az = z + nz;
          if (ay < 0) continue;
          const other = vol[at(ax, ay, az)];
          const isWater = id === ID.water;
          const lowered = isWater && vol[at(x, y + 1, z)] !== ID.water;
          if (other === id && !OPAQUE[id]) continue;
          if (OPAQUE[other] && !(lowered && ny === 1)) continue;

          const light = em ? GLOW : face.shade * skyLight(ax, ay, az);
          let flat = 1;
          for (let k = 0; k < 4; k++) {
            const cu = CORNERS[k][0], cv = CORNERS[k][1];
            const su0 = face.u[0] * (cu ? 1 : -1), su1 = face.u[1] * (cu ? 1 : -1), su2 = face.u[2] * (cu ? 1 : -1);
            const sv0 = face.v[0] * (cv ? 1 : -1), sv1 = face.v[1] * (cv ? 1 : -1), sv2 = face.v[2] * (cv ? 1 : -1);
            const s1 = occludes(ax + su0, ay + su1, az + su2);
            const s2 = occludes(ax + sv0, ay + sv1, az + sv2);
            const sc = occludes(ax + su0 + sv0, ay + su1 + sv1, az + su2 + sv2);
            const level = isWater || em ? 3 : s1 && s2 ? 0 : 3 - s1 - s2 - sc;
            mAo[m * 4 + k] = level;
            mShade[m * 4 + k] = em ? GLOW : light * AO[level];
            if (k && mShade[m * 4 + k] !== mShade[m * 4]) flat = 0;
          }
          mTile[m] = tileIndex(BLOCKS[id].tex[face.tex]) + (TREEPART[id] ? 1024 : 0);
          mKind[m] = isWater ? 1 : 0;
          mFlat[m] = greedy && flat && !lowered ? 1 : 0;
          if (lowered) mKind[m] |= 2;
          any = true;
        }
      }
      if (!any) continue;

      for (let j = 0; j < nV; j++) {
        for (let i = 0; i < nU; i++) {
          const m = i + j * nU;
          if (mTile[m] < 0 || mUsed[m]) continue;
          let w = 1, h = 1;
          if (mFlat[m]) {
            const same = (q) => mTile[q] === mTile[m] && mKind[q] === mKind[m] && mFlat[q] && !mUsed[q] && mShade[q * 4] === mShade[m * 4];
            while (i + w < nU && same(m + w)) w++;
            grow: while (j + h < nV) {
              for (let k = 0; k < w; k++) if (!same(m + k + h * nU)) break grow;
              h++;
            }
          }
          for (let dj = 0; dj < h; dj++) for (let di = 0; di < w; di++) mUsed[m + di + dj * nU] = 1;
          cell[a] = s; cell[ua] = i; cell[va] = j;
          emit(mKind[m] & 1 ? water : solid, face, cell[0], cell[1], cell[2], w, h, mTile[m],
            mShade.subarray(m * 4, m * 4 + 4), mAo.subarray(m * 4, m * 4 + 4), Boolean(mKind[m] & 2));
        }
      }
    }
  }


  /** Partial blocks: every box is drawn as 6 cropped quads (faces lying on the cell border next to an opaque block are skipped). */
  function emitBoxes(x, y, z, id) {
    const bl = BLOCKS[id], sky = Math.min(1, skyLight(x, y, z)), em = EMIT[id];
    const boxes = bl.boxes.slice();
    if (FENCE[id]) {
      const dirs = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];          // arm rotations 0..3 = e, s, w, n
      for (let k = 0; k < 4; k++) { const nid = vol[at(x + dirs[k][0], y, z + dirs[k][2])]; if (FENCE[nid] || (OPAQUE[nid] && !SHAPED[nid])) for (const a of FENCE_ARM) boxes.push(rotate(a, k)); }
    }
    for (const bx of boxes) {
      const lo = [bx[0], bx[1], bx[2]], hi = [bx[3], bx[4], bx[5]];
      for (let fi = 0; fi < 6; fi++) {
        const face = FACES[fi], { a, ua, va } = FACE_AXES[fi];
        const plane = face.n[a] > 0 ? hi[a] : lo[a];
        if ((plane === 0 || plane === 1) && OPAQUE[vol[at(x + face.n[0], y + face.n[1], z + face.n[2])]]) continue;
        const base = solid.position.length / 3, col = tileIndex(bl.tex[face.tex]) % COLUMNS, row = Math.floor(tileIndex(bl.tex[face.tex]) / COLUMNS);
        const shade = em ? GLOW : face.shade * sky;
        for (let k = 0; k < 4; k++) {
          const [cu, cv] = CORNERS[k], p = [0, 0, 0];
          p[a] = plane;
          const cuC = face.u[ua] > 0 ? (cu ? hi[ua] : lo[ua]) : (cu ? lo[ua] : hi[ua]);
          const cvC = face.v[va] > 0 ? (cv ? hi[va] : lo[va]) : (cv ? lo[va] : hi[va]);
          p[ua] = cuC; p[va] = cvC;
          solid.position.push(x + p[0], y + p[1], z + p[2]);
          solid.uv.push(face.u[ua] > 0 ? cuC : 1 - cuC, face.v[va] > 0 ? cvC : 1 - cvC);
          solid.tile.push(col, row); solid.color.push(shade, shade, shade);
        }
        solid.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }

  // Plants: two crossed quads per block, slightly jittered so fields do not look like a grid.
  for (let z = 0; z < CHUNK; z++) {
    for (let x = 0; x < CHUNK; x++) {
      for (let y = HEIGHT - 1; y >= 0; y--) {
        const id = vol[at(x, y, z)];
        if (SHAPED[id]) { emitBoxes(x, y, z, id); continue; }
        if (!PLANT[id]) continue;
        const r1 = hash2(11, x * 31 + y, z), r2 = hash2(23, x, z * 17 + y), r3 = hash2(37, x + y * 5, z);
        const rd = hash2(71, x * 13 + y, z * 29), ox = (r1 - 0.5) * 0.3, oz = (r2 - 0.5) * 0.3;
        const tall = BLOCKS[id].key === 'tall_grass' || BLOCKS[id].key === 'dry_grass' || BLOCKS[id].key === 'grass_glow' ? 0.7 + r3 * 0.3 : 1;
        const tile = tileIndex(BLOCKS[id].tex[1]), col = tile % COLUMNS, row = Math.floor(tile / COLUMNS);
        const c = EMIT[id] ? GLOW : Math.min(1, skyLight(x, y, z)) * 1.05;
        for (const diag of [0, 1]) {
          const base = plant.position.length / 3;
          const [ax, az, bx, bz] = diag ? [0.88, 0.12, 0.12, 0.88] : [0.12, 0.12, 0.88, 0.88];
          const corners = [[ax, 0, az, 0, 0], [bx, 0, bz, 1, 0], [bx, tall, bz, 1, 1], [ax, tall, az, 0, 1]];
          for (const [px, py, pz, u, v] of corners) {
            plant.position.push(x + px + ox, y + py, z + pz + oz);
            plant.uv.push(u, v); plant.tile.push(col, row); plant.color.push(c, c, c); plant.rnd.push(rd);
          }
          plant.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }
  return { solid: finish(solid), water: finish(water), plant: finish(plant) };
}
