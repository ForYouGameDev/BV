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

const FULL = [[0, 0, 0, 1, 1, 1]];
/** Collision boxes of a solid block (partial blocks like slabs and stairs have their own). */
const boxesOf = (b) => (b.solid ? (b.boxes ?? FULL) : null);

/** Boxes (cell offset applied) that overlap the player AABB. */
function overlapping(voxels, p, height, out = null) {
  const b = bounds(p, height);
  for (let x = Math.floor(b.x[0]); x <= Math.floor(b.x[1] - EPS); x++) {
    for (let y = Math.floor(b.y[0]); y <= Math.floor(b.y[1] - EPS); y++) {
      for (let z = Math.floor(b.z[0]); z <= Math.floor(b.z[1] - EPS); z++) {
        const boxes = boxesOf(BLOCKS[voxels.get(x, y, z)]);
        if (!boxes) continue;
        for (const q of boxes) {
          if (b.x[0] < x + q[3] && b.x[1] > x + q[0] && b.y[0] < y + q[4] && b.y[1] > y + q[1] && b.z[0] < z + q[5] && b.z[1] > z + q[2]) {
            if (!out) return true;
            out.push([x + q[0], y + q[1], z + q[2], x + q[3], y + q[4], z + q[5]]);
          }
        }
      }
    }
  }
  return out ? out.length > 0 : false;
}

export function collides(voxels, p, height) { return overlapping(voxels, p, height); }

/** Position flush against the boxes that were hit while moving along `axis` by d. */
function snap(voxels, p, height, axis, d) {
  const hits = []; overlapping(voxels, p, height, hits);
  const i = AXES.indexOf(axis);
  if (axis === 'y') return d < 0 ? Math.max(...hits.map((q) => q[4])) : Math.min(...hits.map((q) => q[1])) - height - EPS;
  return d > 0 ? Math.min(...hits.map((q) => q[i])) - HALF_WIDTH - EPS : Math.max(...hits.map((q) => q[i + 3])) + HALF_WIDTH + EPS;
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
        p[axis] = snap(voxels, p, height, axis, d);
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
