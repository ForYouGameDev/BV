/**
 * CPU benchmark for the world pipeline (no GPU): how long chunk generation and meshing take
 * and how many vertices/triangles come out. Run: node scripts/bench.mjs [--reference | --simple]
 * (--reference = the original mesher from before the performance update)
 * Numbers depend on the machine, so compare runs made on the same computer.
 */
import { createGenerator } from '../src/terrain/generator.js';
import { meshChunk as greedyMesher } from '../src/world/mesher.js';
import { meshChunk as referenceMesher } from '../tests/fixtures/mesher-reference.js';

const reference = process.argv.includes('--reference');   // the original per-face mesher, for before/after
const simple = process.argv.includes('--simple');
const meshChunk = reference ? referenceMesher : greedyMesher;
const R = 4, seed = 'bench';
const gen = createGenerator(seed);
const chunks = new Map();
const t0 = performance.now();
for (let z = -R - 1; z <= R + 1; z++) for (let x = -R - 1; x <= R + 1; x++) chunks.set(`${x},${z}`, gen.generateChunk(x, z));
const genMs = performance.now() - t0;
const n = (2 * R + 3) ** 2;

let tris = 0, verts = 0, count = 0, worst = 0;
const t1 = performance.now();
for (let z = -R; z <= R; z++) {
  for (let x = -R; x <= R; x++) {
    const s = performance.now();
    const r = meshChunk((dx, dz) => chunks.get(`${x + dx},${z + dz}`), { greedy: !simple });
    worst = Math.max(worst, performance.now() - s);
    for (const part of [r.solid, r.water]) { tris += part.index.length / 3; verts += part.position.length / 3; }
    count++;
  }
}
const meshMs = performance.now() - t1;
console.log(JSON.stringify({
  mode: reference ? 'original mesher' : simple ? 'new mesher, merging off' : 'new mesher, greedy', chunks: count,
  generateMsPerChunk: +(genMs / n).toFixed(2), meshMsPerChunk: +(meshMs / count).toFixed(2), worstMeshMs: +worst.toFixed(1),
  trianglesPerChunk: Math.round(tris / count), verticesPerChunk: Math.round(verts / count),
  geometryKBPerChunk: +((verts * (12 + 8 + 12) + tris * 3 * 4) / count / 1024).toFixed(1),
}));
