/** Terrain generation off the main thread. */
import { createGenerator } from './generator.js';

let generator = null;

self.onmessage = ({ data: msg }) => {
  if (msg.type === 'init') {
    generator = createGenerator(msg.seed);
    self.postMessage({ type: 'ready', spawn: generator.findSpawn() });
  } else if (msg.type === 'generate') {
    const data = generator.generateChunk(msg.cx, msg.cz);
    self.postMessage({ type: 'chunk', cx: msg.cx, cz: msg.cz, data }, [data.buffer]);
  }
};
