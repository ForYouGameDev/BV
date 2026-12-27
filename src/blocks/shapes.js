/**
 * Partial-block shapes (slabs, stairs, fences, doors, lanterns, campfires). Pure data, no Three.js: used by the registry,
 * the mesher (worker) and the physics. A box is [x0,y0,z0,x1,y1,z1] inside the unit cell, written for facing 'n'
 * (the high side / door panel at -z); rotate(box, k) turns it k quarter turns clockwise seen from above (n -> e -> s -> w).
 */
export const FACINGS = ['n', 'e', 's', 'w'];

export function rotate(b, k) {
  let [x0, y0, z0, x1, y1, z1] = b;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) { [x0, z0, x1, z1] = [1 - z1, x0, 1 - z0, x1]; }
  return [x0, y0, z0, x1, y1, z1];
}

export const SHAPES = {
  stairs: [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 1, 1, 0.5]],
  slab_b: [[0, 0, 0, 1, 0.5, 1]],
  slab_t: [[0, 0.5, 0, 1, 1, 1]],
  post: [[0.375, 0, 0.375, 0.625, 1, 0.625]],
  door: [[0, 0, 0, 1, 1, 0.1875]],
  lantern: [[0.3, 0, 0.3, 0.7, 0.55, 0.7]],
  campfire: [[0, 0, 0, 1, 0.32, 1]],
};
/** Fence arm (towards east) and its rotations: two rails. */
export const FENCE_ARM = [[0.625, 0.375, 0.4375, 1, 0.5625, 0.5625], [0.625, 0.75, 0.4375, 1, 0.9375, 0.5625]];

/** Facing from a look direction (dx, dz): the way the player is looking. */
export function facingOf(dx, dz) { return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : (dz > 0 ? 's' : 'n'); }
export const facingIndex = (f) => Math.max(0, FACINGS.indexOf(f));
