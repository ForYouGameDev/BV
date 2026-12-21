/** Voxel DDA ray march. */
import { ID } from '../blocks/registry.js';

/** dir must be normalised. Returns { block:[x,y,z], normal:[x,y,z], id } or null. */
export function raycast(voxels, origin, dir, reach) {
  const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
  const cell = o.map(Math.floor);
  const step = d.map(Math.sign);
  const delta = d.map((v) => (v ? Math.abs(1 / v) : Infinity));
  const next = d.map((v, i) => (v ? (v > 0 ? cell[i] + 1 - o[i] : o[i] - cell[i]) * delta[i] : Infinity));
  let normal = [0, 0, 0], travelled = 0;
  while (travelled <= reach) {
    const id = voxels.get(...cell);
    if (id !== ID.air && id !== ID.water) return { block: [...cell], normal, id };
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : (next[1] < next[2] ? 1 : 2);
    travelled = next[axis];
    next[axis] += delta[axis];
    cell[axis] += step[axis];
    normal = [0, 0, 0];
    normal[axis] = -step[axis];
  }
  return null;
}
