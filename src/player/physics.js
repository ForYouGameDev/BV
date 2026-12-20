/** Axis-separated AABB collision against the voxel grid. Position is at the feet. */
import { BLOCKS } from '../blocks/registry.js';

export const HALF_WIDTH = 0.3;
const EPS = 1e-4;
const AXES = ['x', 'y', 'z'];

const bounds = (p, height) => ({
  x: [p.x - HALF_WIDTH, p.x + HALF_WIDTH],
  y: [p.y, p.y + height],
  z: [p.z - HALF_WIDTH, p.z + HALF_WIDTH],
});

export function collides(voxels, p, height) {
  const b = bounds(p, height);
  for (let x = Math.floor(b.x[0]); x <= Math.floor(b.x[1] - EPS); x++) {
    for (let y = Math.floor(b.y[0]); y <= Math.floor(b.y[1] - EPS); y++) {
      for (let z = Math.floor(b.z[0]); z <= Math.floor(b.z[1] - EPS); z++) {
        if (BLOCKS[voxels.get(x, y, z)].solid) return true;
      }
    }
  }
  return false;
}

/** Would a block placed at (x,y,z) overlap the player? */
export function overlapsBlock(p, height, x, y, z) {
  const b = bounds(p, height);
  return [x, y, z].every((c, i) => b[AXES[i]][0] < c + 1 && b[AXES[i]][1] > c);
}

/**
 * Moves p by delta, stopping at solid blocks. With `sneak`, horizontal steps
 * that would leave the player unsupported are refused.
 */
export function moveAndCollide(voxels, p, delta, height, sneak = false) {
  const hit = { x: false, y: false, z: false };
  // Sub-steps below one block prevent tunnelling at high speed.
  const steps = Math.max(1, Math.ceil(Math.max(...AXES.map((a) => Math.abs(delta[a]))) / 0.4));
  for (let s = 0; s < steps; s++) {
    for (const axis of ['y', 'x', 'z']) {
      const d = delta[axis] / steps;
      if (!d || hit[axis]) continue;
      const before = p[axis];
      p[axis] += d;
      if (collides(voxels, p, height)) {
        // Snap flush against the block face that was hit.
        if (axis === 'y') p.y = d < 0 ? Math.floor(p.y) + 1 : Math.floor(p.y + height) - height - EPS;
        else p[axis] = d > 0 ? Math.floor(p[axis] + HALF_WIDTH) - HALF_WIDTH - EPS
          : Math.floor(p[axis] - HALF_WIDTH) + 1 + HALF_WIDTH + EPS;
        if (collides(voxels, p, height)) p[axis] = before;
        hit[axis] = true;
      } else if (sneak && axis !== 'y' && !collides(voxels, { x: p.x, y: p.y - 0.05, z: p.z }, height)) {
        p[axis] = before;
        hit[axis] = true;
      }
    }
  }
  return hit;
}
