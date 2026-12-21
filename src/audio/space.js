/**
 * Works out what kind of space the listener is in, so sound can echo like it would there.
 *   open  outdoors, sky above. Short faint echo
 *   room  roofed over but small or at the surface: a hut, a tunnel mouth, under trees. Tight echo
 *   cave  roofed over and enclosed underground: long dark echo
 * isSolid(x, y, z) returns 0 for air, 1 for a solid opaque block, 2 for leaves (solid, see-through).
 */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);

export function analyzeSpace(isSolid, x, y, z, seaLevel = 32) {
  let ceiling = Infinity, canopy = 0;
  for (let h = 1; h <= 24; h++) {
    const s = isSolid(Math.floor(x), Math.floor(y + h), Math.floor(z));
    if (s === 1) { ceiling = h; break; }
    if (s === 2) canopy++;
  }
  const sky = ceiling === Infinity;
  let open = 0, rays = 0;
  for (const dy of [0, -1]) for (const [dx, dz] of DIRS) {
    let d = 20;
    for (let t = 1; t <= 20; t++) if (isSolid(Math.floor(x + dx * t), Math.floor(y + dy), Math.floor(z + dz * t)) === 1) { d = t; break; }
    open += d / 20; rays++;
  }
  const enclosure = 1 - open / rays;
  let zone = 'open';
  if (!sky) zone = enclosure > 0.55 && (ceiling > 5 || y < seaLevel - 3) && y < seaLevel + 10 ? 'cave' : 'room';
  else if (canopy >= 3) zone = 'room';
  const wet = clamp(0.2 + enclosure * 0.55 + (sky ? 0 : 0.25) + Math.min(canopy, 8) * 0.01);
  return { zone, sky, ceiling, enclosure, canopy, wet };
}
