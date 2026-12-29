/**
 * Selections, copy / paste, rotate, mirror and blueprints. Pure data: a clip is { size:[w,h,d], ids: Uint8Array } indexed
 * x + z*w + y*w*d. Oriented blocks (stairs, doors) are remapped on rotate / mirror so they keep facing the right way.
 */
import { BLOCKS, ID } from '../blocks/registry.js';

const GROUPS = [119, 123, 132, 136, 140, 144];                 // 4-id facing groups (n,e,s,w) in the registry
const groupOf = (id) => GROUPS.find((g) => id >= g && id < g + 4);
export function turnId(id, times = 1) { const g = groupOf(id); return g === undefined ? id : g + ((((id - g) + times) % 4) + 4) % 4; }
/** axis 'x' flips east/west, 'z' flips north/south. */
export function mirrorId(id, axis) { const g = groupOf(id); if (g === undefined) return id; const k = id - g; const m = axis === 'x' ? [0, 3, 2, 1][k] : [2, 1, 0, 3][k]; return g + m; }
/** Slabs: top <-> bottom is not touched by horizontal transforms. */

export const regionOf = (a, b) => ({ min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] });
export const regionSize = (r) => [r.max[0] - r.min[0] + 1, r.max[1] - r.min[1] + 1, r.max[2] - r.min[2] + 1];
export const MAX_CLIP = 40000;

export function copy(voxels, region) {
  const [w, h, d] = regionSize(region); if (w * h * d > MAX_CLIP) return null;
  const ids = new Uint8Array(w * h * d);
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) ids[x + z * w + y * w * d] = voxels.get(region.min[0] + x, region.min[1] + y, region.min[2] + z);
  return { size: [w, h, d], ids };
}
export const clipCount = (clip) => { let n = 0; for (const id of clip.ids) if (id !== ID.air) n++; return n; };

/** Rotates a clip a quarter turn clockwise (seen from above), `times` times. */
export function rotateClip(clip, times = 1) {
  let cur = clip;
  for (let t = 0; t < (((times % 4) + 4) % 4); t++) {
    const [w, h, d] = cur.size, out = new Uint8Array(w * h * d);       // new size: d x h x w
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      const nx = d - 1 - z, nz = x;                                    // (x,z) -> (d-1-z, x)
      out[nx + nz * d + y * d * w] = turnId(cur.ids[x + z * w + y * w * d], 1);
    }
    cur = { size: [d, h, w], ids: out };
  }
  return cur;
}
export function mirrorClip(clip, axis = 'x') {
  const [w, h, d] = clip.size, out = new Uint8Array(w * h * d);
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const sx = axis === 'x' ? w - 1 - x : x, sz = axis === 'z' ? d - 1 - z : z;
    out[x + z * w + y * w * d] = mirrorId(clip.ids[sx + sz * w + y * w * d], axis);
  }
  return { size: [w, h, d], ids: out };
}
/** Cells [x,y,z,id] for pasting a clip with its minimum corner at `origin`; air cells are skipped unless `air`. */
export function pasteCells(clip, origin, air = false) {
  const [w, h, d] = clip.size, out = [];
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { const id = clip.ids[x + z * w + y * w * d]; if (id !== ID.air || air) out.push([origin[0] + x, origin[1] + y, origin[2] + z, id]); }
  return out;
}

// ---- blueprints: compact JSON with a block-key palette (stable if ids ever change), RLE data -------------------------------
export function serializeClip(clip, name = 'Blueprint') {
  const keys = [], index = new Map(), runs = [];
  for (let i = 0; i < clip.ids.length;) {
    const id = clip.ids[i]; let n = 1; while (i + n < clip.ids.length && clip.ids[i + n] === id) n++;
    if (!index.has(id)) { index.set(id, keys.length); keys.push(BLOCKS[id]?.key ?? 'air'); }
    runs.push(index.get(id), n); i += n;
  }
  return { v: 1, name: String(name).slice(0, 40), size: clip.size, palette: keys, runs };
}
/** Returns a clip, or null when the data is invalid (never throws on bad input). */
export function deserializeClip(bp) {
  try {
    if (!bp || bp.v !== 1 || !Array.isArray(bp.size) || bp.size.length !== 3 || !Array.isArray(bp.palette) || !Array.isArray(bp.runs) || bp.runs.length % 2) return null;
    const [w, h, d] = bp.size; if (![w, h, d].every((n) => Number.isInteger(n) && n >= 1 && n <= 128) || w * h * d > MAX_CLIP) return null;
    const ids = new Uint8Array(w * h * d); let at = 0;
    for (let i = 0; i < bp.runs.length; i += 2) {
      const key = bp.palette[bp.runs[i]], n = bp.runs[i + 1], id = key === 'air' ? ID.air : ID[key];
      if (id === undefined || !Number.isInteger(n) || n < 1 || at + n > ids.length) return null;
      ids.fill(id, at, at + n); at += n;
    }
    return at === ids.length ? { size: [w, h, d], ids } : null;
  } catch { return null; }
}
export const exportText = (clip, name) => btoa(unescape(encodeURIComponent(JSON.stringify(serializeClip(clip, name)))));
export function importText(text) { try { return deserializeClip(JSON.parse(decodeURIComponent(escape(atob(String(text).trim()))))); } catch { return null; } }
