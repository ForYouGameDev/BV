/**
 * Light sources for the chunk shader. The chunk material is unlit (baked vertex shading), so real PointLights would do nothing
 * and cost a lot. Instead the N nearest light blocks (torch, lantern, lamp, campfire) are handed to the shader as uniforms.
 * scan() is throttled by the caller; the world is never scanned per frame.
 */
import { BLOCKS } from '../blocks/registry.js';

export const MAX_LIGHTS = 8;
const LIGHT = new Array(BLOCKS.length).fill(null);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
BLOCKS.forEach((b, i) => { if (b?.light) LIGHT[i] = { rgb: hex(b.light.color), radius: b.light.radius, flicker: b.light.flicker ? 1 : 0 }; });

export function createLightField(voxels, { range = 16, vertical = 10 } = {}) {
  const field = {
    lights: [], scans: 0, candidates: 0,
    /** Finds the nearest light blocks around (px,py,pz). Returns the list (also kept in field.lights). */
    scan(px, py, pz) {
      const found = []; field.scans++;
      const x0 = Math.floor(px) - range, z0 = Math.floor(pz) - range, y0 = Math.max(0, Math.floor(py) - vertical), y1 = Math.floor(py) + vertical;
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z0 + 2 * range; z++) for (let x = x0; x <= x0 + 2 * range; x++) {
        const L = LIGHT[voxels.get(x, y, z)]; if (!L) continue;
        const dx = x + 0.5 - px, dy = y + 0.5 - py, dz = z + 0.5 - pz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > (L.radius + 4) * (L.radius + 4)) continue;
        found.push({ x: x + 0.5, y: y + 0.6, z: z + 0.5, d2, ...L });
      }
      field.candidates = found.length;
      found.sort((a, b) => a.d2 - b.d2);
      field.lights = found.slice(0, MAX_LIGHTS);
      return field.lights;
    },
  };
  return field;
}
