/**
 * Dragon update level of detail. Returns how often a dragon is simulated:
 * 1 = every frame, 2 = every 2nd, 5 = every 5th, 10 = every 10th frame.
 * The skipped time is added up and simulated in one larger step, so far dragons keep moving at
 * the right speed. The dragon being ridden and tamed dragons close by always update every frame.
 */
export function lodEvery(dist, { important = false, entityDistance = 300 } = {}) {
  if (important || dist < 90) return 1;
  if (dist < 220) return 2;
  return dist < entityDistance ? 5 : 10;
}
/** Dragons beyond the draw distance are not drawn (the dragon being ridden always is). */
export const isDrawn = (dist, important, entityDistance) => important || dist < entityDistance;
