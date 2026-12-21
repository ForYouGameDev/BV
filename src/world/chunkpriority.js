/** Pure helpers for deciding which chunk to load first. */

/**
 * Lower is more urgent. Distance counts most, chunks in front of the camera get up to
 * ~45% closer, chunks behind get ~15% farther, and the chunk the player stands in (and its
 * direct neighbours) always come first.
 * (fx,fz) is the camera's horizontal forward direction (need not be normalised).
 */
export function chunkScore(dx, dz, fx = 0, fz = 0) {
  const d = Math.hypot(dx, dz);
  if (d < 1.5) return d * 0.1;
  const f = Math.hypot(fx, fz);
  const cos = f > 1e-6 ? (dx * fx + dz * fz) / (d * f) : 0;
  return d * (1 - 0.45 * Math.max(0, cos) + 0.15 * Math.max(0, -cos));
}

/** All (dx,dz) offsets within `r` (square), ordered most urgent first. */
export function rankedOffsets(r, fx, fz) {
  const out = [];
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) out.push([x, z, chunkScore(x, z, fx, fz)]);
  return out.sort((a, b) => a[2] - b[2]);
}

/** True when `a` and `b` (unit-ish vectors) differ enough to warrant re-sorting the queue. */
export const turnedEnough = (ax, az, bx, bz, minCos = 0.96) => {
  const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
  if (la < 1e-6 || lb < 1e-6) return la !== lb;
  return (ax * bx + az * bz) / (la * lb) < minCos;
};
