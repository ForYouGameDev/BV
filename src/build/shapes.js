/**
 * Mass-placement shape generators. Pure: each returns an array of unique [x,y,z] cells, never touching the world.
 * Orientation: `facing` is the look direction on the ground: 'n' (-z), 'e' (+x), 's' (+z), 'w' (-x).
 * Dimension tools use W (to the player's right), H (up) and L (forward) from an anchor cell.
 */
export const MAX_CELLS = 16384;
const FWD = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const RIGHT = { n: [1, 0], e: [0, 1], s: [-1, 0], w: [0, -1] };
export const vecs = (facing) => ({ f: FWD[facing] ?? FWD.n, r: RIGHT[facing] ?? RIGHT.n });

class Cells {
  constructor() { this.seen = new Set(); this.list = []; }
  add(x, y, z) { if (this.list.length >= MAX_CELLS + 1) return; const k = `${x},${y},${z}`; if (this.seen.has(k)) return; this.seen.add(k); this.list.push([x, y, z]); }
}
const clampDim = (v, max = 128) => Math.max(1, Math.min(max, Math.floor(Number(v)) || 1));

/** Cell at local (w, h, l) of an anchor + facing. */
const at = (a, facing, w, h, l) => { const { f, r } = vecs(facing); return [a[0] + r[0] * w + f[0] * l, a[1] + h, a[2] + r[1] * w + f[1] * l]; };

export function line(a, b) {
  const c = new Cells(), n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; c.add(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)); }
  return c.list;
}
/** Wall: W wide (right), H high, one block thick, at the anchor. */
export function wall(a, facing, W, H) { const c = new Cells(); for (let h = 0; h < clampDim(H); h++) for (let w = 0; w < clampDim(W); w++) c.add(...at(a, facing, w, h, 0)); return c.list; }
/** Flat filled rectangle W x L at the anchor height (floor / ceiling). */
export function floor(a, facing, W, L) { const c = new Cells(); for (let l = 0; l < clampDim(L); l++) for (let w = 0; w < clampDim(W); w++) c.add(...at(a, facing, w, 0, l)); return c.list; }
/** Rectangle outline W x L. */
export function rect(a, facing, W, L) { const c = new Cells(), w1 = clampDim(W), l1 = clampDim(L); for (let l = 0; l < l1; l++) for (let w = 0; w < w1; w++) if (w === 0 || l === 0 || w === w1 - 1 || l === l1 - 1) c.add(...at(a, facing, w, 0, l)); return c.list; }
export function box(a, facing, W, H, L, hollow = false) {
  const c = new Cells(), w1 = clampDim(W), h1 = clampDim(H), l1 = clampDim(L);
  for (let h = 0; h < h1; h++) for (let l = 0; l < l1; l++) for (let w = 0; w < w1; w++) {
    if (hollow && w > 0 && w < w1 - 1 && h > 0 && h < h1 - 1 && l > 0 && l < l1 - 1) continue;
    c.add(...at(a, facing, w, h, l));
  }
  return c.list;
}
/** Cylinder / circle: `d` diameter, `H` high, hollow = wall only (no caps when open). */
export function cylinder(a, facing, d, H, hollow = false) {
  const c = new Cells(), D = clampDim(d, 64), r = D / 2, cx = (D - 1) / 2;
  for (let h = 0; h < clampDim(H); h++) for (let l = 0; l < D; l++) for (let w = 0; w < D; w++) {
    const dist = Math.hypot(w - cx, l - cx); if (dist > r - 0.35) continue;
    if (hollow && dist < r - 1.35) continue;
    c.add(...at(a, facing, w, h, l));
  }
  return c.list;
}
/** Straight stairs: `steps` steps going forward and up, W wide, solid underneath when `solid`. */
export function stairs(a, facing, W, steps, solid = false) {
  const c = new Cells();
  for (let s = 0; s < clampDim(steps, 64); s++) for (let w = 0; w < clampDim(W); w++) for (let h = solid ? 0 : s; h <= s; h++) c.add(...at(a, facing, w, h, s));
  return c.list;
}
/** Gable roof over a W x L footprint: ridge runs along L; each row inwards is one block higher. */
export function roofGable(a, facing, W, L, overhang = 0) {
  const c = new Cells(), w1 = clampDim(W), l1 = clampDim(L);
  for (let h = 0; ; h++) {
    const lo = h - overhang, hi = w1 - 1 - h + overhang; if (lo > hi) break;
    for (let l = -overhang; l < l1 + overhang; l++) { c.add(...at(a, facing, lo, h, l)); c.add(...at(a, facing, hi, h, l)); }
  }
  return c.list;
}
/** Hip roof (pyramid): rows shrink on all four sides. */
export function roofHip(a, facing, W, L) {
  const c = new Cells(), w1 = clampDim(W), l1 = clampDim(L);
  for (let h = 0; ; h++) {
    if (h * 2 >= w1 || h * 2 >= l1) break;
    for (let l = h; l < l1 - h; l++) for (let w = h; w < w1 - h; w++) if (w === h || l === h || w === w1 - 1 - h || l === l1 - 1 - h) c.add(...at(a, facing, w, h, l));
  }
  return c.list;
}
/** Repeats a set of cells `count` times with a step offset (fence posts, windows, pillars...). */
export function repeat(cells, count, step) {
  const c = new Cells(); for (let i = 0; i < clampDim(count, 256); i++) for (const [x, y, z] of cells) c.add(x + step[0] * i, y + step[1] * i, z + step[2] * i); return c.list;
}
/** Grid of single cells: nx by nz, spaced `gap` apart (gap 1 = every second cell). */
export function grid(a, facing, nx, nz, gap) { const c = new Cells(), g = clampDim(gap, 16) + 1; for (let l = 0; l < clampDim(nz, 64); l++) for (let w = 0; w < clampDim(nx, 64); w++) c.add(...at(a, facing, w * g, 0, l * g)); return c.list; }

export const TOOLS = {
  wall: { name: 'Wall', dims: ['W', 'H'] }, floor: { name: 'Floor / Ceiling', dims: ['W', 'L'] }, rect: { name: 'Rectangle', dims: ['W', 'L'] },
  box: { name: 'Box', dims: ['W', 'H', 'L'] }, hollow: { name: 'Hollow box', dims: ['W', 'H', 'L'] }, cylinder: { name: 'Cylinder', dims: ['W', 'H'] },
  stairs: { name: 'Stairs', dims: ['W', 'L'] }, gable: { name: 'Gable roof', dims: ['W', 'L'] }, hip: { name: 'Hip roof', dims: ['W', 'L'] }, line: { name: 'Line (A to B)', two: true },
};
/** Cells for a named tool. p = { anchor, b, facing, W, H, L, hollow }. */
export function generate(tool, p) {
  const { anchor: a, facing, W, H, L } = p;
  switch (tool) {
    case 'wall': return wall(a, facing, W, H);
    case 'floor': return floor(a, facing, W, L);
    case 'rect': return rect(a, facing, W, L);
    case 'box': return box(a, facing, W, H, L, false);
    case 'hollow': return box(a, facing, W, H, L, true);
    case 'cylinder': return cylinder(a, facing, W, H, Boolean(p.hollow));
    case 'stairs': return stairs(a, facing, W, L, Boolean(p.solid));
    case 'gable': return roofGable(a, facing, W, L, p.overhang ?? 0);
    case 'hip': return roofHip(a, facing, W, L);
    case 'line': return p.b ? line(a, p.b) : [a];
    default: return [a];
  }
}
