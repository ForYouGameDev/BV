/**
 * First / third person view. Only the CAMERA moves in third person: aiming, breaking and placing blocks always ray-cast
 * from the player's eye (interaction.js), so they behave exactly the same in both views.
 */
import { BLOCKS } from '../blocks/registry.js';

export const VIEWS = ['first', 'third', 'front'];

/** Camera position for a third-person view: from the eye, back along the look direction, stopped by solid blocks. */
export function thirdPersonPosition(player, voxels, distance = 3.8, front = false) {
  const ex = player.pos.x, ey = player.pos.y + player.eye, ez = player.pos.z;
  const cp = Math.cos(player.pitch);
  // look direction (see lookDirection in player.js); the camera sits opposite to it (or in front of the player in 'front' view)
  const s = front ? -1 : 1;
  const dx = Math.sin(player.yaw) * cp * s, dy = -Math.sin(player.pitch) * s, dz = Math.cos(player.yaw) * cp * s;
  // lift a little so the player is not dead centre, then march back until we hit something
  const lift = 0.35, step = 0.15;
  let t = 0;
  for (; t < distance; t += step) {
    const x = ex + dx * (t + step), y = ey + lift * Math.min(1, (t + step) / distance) + dy * (t + step), z = ez + dz * (t + step);
    if (BLOCKS[voxels.get(Math.floor(x), Math.floor(y), Math.floor(z))].solid) break;
  }
  const d = Math.max(0.4, t - 0.25);
  return { x: ex + dx * d, y: ey + lift * Math.min(1, d / distance) + dy * d, z: ez + dz * d, distance: d };
}
