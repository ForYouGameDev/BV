/** Break, place and pick blocks at the crosshair. */
import { REACH } from '../core/config.js';
import { BLOCKS, ID } from '../blocks/registry.js';
import { raycast } from './raycast.js';
import { overlapsBlock } from './physics.js';
import { lookDirection } from './player.js';

export function target(player, voxels) {
  const eye = { x: player.pos.x, y: player.pos.y + player.eye, z: player.pos.z };
  return raycast(voxels, eye, lookDirection(player), REACH);
}

/** Returns affected chunk keys, or null when nothing changed. */
export function breakBlock(player, voxels) {
  const hit = target(player, voxels);
  if (!hit || BLOCKS[hit.id].hardness === Infinity) return null;
  return voxels.set(...hit.block, ID.air);
}

export function placeBlock(player, voxels, id) {
  const hit = target(player, voxels);
  if (!hit || !hit.normal.some(Boolean)) return null;
  const [x, y, z] = hit.block.map((c, i) => c + hit.normal[i]);
  const current = voxels.get(x, y, z);
  if (current !== ID.air && current !== ID.water && !BLOCKS[current].plant) return null;
  if (BLOCKS[id].solid && overlapsBlock(player.pos, player.height, x, y, z)) return null;
  return voxels.set(x, y, z, id);
}
