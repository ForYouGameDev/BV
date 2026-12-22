/** World worker: terrain generation and chunk meshing, off the main thread. */
import { createGenerator } from './generator.js';
import { meshChunk } from '../world/mesher.js';
import { buildFarTile } from '../world/farbuild.js';

let generator = null;

/** Handles one message and returns [reply, transferList]. Shared with the main-thread fallback. */
export function handle(msg) {
  if (msg.type === 'init') {
    generator = createGenerator(msg.seed);
    return [{ type: 'init-done', spawn: generator.findSpawn() }, []];
  }
  if (msg.type === 'generate') {
    const t = performance.now();
    const data = generator.generateChunk(msg.cx, msg.cz);
    return [{ type: 'chunk', id: msg.id, cx: msg.cx, cz: msg.cz, data, ms: performance.now() - t }, [data.buffer]];
  }
  if (msg.type === 'mesh') {
    const t = performance.now();
    const c = msg.chunks;
    const result = meshChunk((dx, dz) => c[(dz + 1) * 3 + dx + 1], { greedy: msg.greedy, leaf: msg.leaf ?? 1, cx: msg.cx, cz: msg.cz });
    const transfer = [];
    for (const part of [result.solid, result.water, result.plant]) for (const a of Object.values(part)) transfer.push(a.buffer);
    return [{ type: 'mesh', id: msg.id, cx: msg.cx, cz: msg.cz, result, ms: performance.now() - t }, transfer];
  }
  if (msg.type === 'far') {
    const t = performance.now();
    const tile = buildFarTile(generator, msg.x0, msg.z0, msg.size);
    return [{ type: 'far', id: msg.id, key: msg.key, ...tile, ms: performance.now() - t }, [tile.pos.buffer, tile.col.buffer]];
  }
  return [{ type: 'failed', id: msg.id }, []];
}

if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    const [reply, transfer] = handle(data);
    self.postMessage(reply, transfer);
  };
}
