/** What a placeable item turns into in the world: oriented variants (stairs, slabs, doors) and multi-block items. Pure. */
import { BLOCKS, FAMILIES } from '../blocks/registry.js';
import { facingIndex, facingOf } from '../blocks/shapes.js';

/** Cells [[x,y,z,blockId], ...] for placing `itemId` into `spot` ([x,y,z]) against a face with `normal`. */
export function cellsFor(itemId, player, normal, spot) {
  const [x, y, z] = spot, b = BLOCKS[itemId], fam = b?.family && FAMILIES[b.base ?? itemId];
  if (!fam) return [[x, y, z, itemId]];
  const k = facingIndex(facingOf(-Math.sin(player.yaw), -Math.cos(player.yaw)));
  switch (fam.type) {
    case 'stairs': return [[x, y, z, fam.ids[k]]];
    case 'slab': return [[x, y, z, fam.ids[normal[1] === -1 ? 1 : 0]]];
    case 'door': return [[x, y, z, 132 + k], [x, y + 1, z, 140 + k]];
    default: return [[x, y, z, itemId]];
  }
}
