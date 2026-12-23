/**
 * Procedural skins for the two REWORLD voxel characters (original pixel art, painted at runtime, no image assets).
 * One 128x64 atlas holds every body part, a cape and a skirt, plus a strip of flat colour swatches that the small
 * voxel details (hair spikes, scarf, flowers ...) sample, so a whole character uses ONE material.
 *
 * Pixel scale: 1 texel = 1/16 block-ish (0.05625 m); head 8x8x8, body 8x12x4, arm/leg 4x12x4 => 1.8 m tall.
 * Box faces use the classic cross layout:  row0 = top | bottom,  row1 = right | front | left | back
 * (character faces -z; its right-hand side is +x).
 */
export const ATLAS_W = 128, ATLAS_H = 64;

/** Part boxes in texels: [w, h, d] and where their cross layout starts in the atlas. */
export const PARTS = {
  head: { size: [8, 8, 8], at: [0, 0] },
  body: { size: [8, 12, 4], at: [32, 0] },
  armR: { size: [4, 12, 4], at: [56, 0] },
  armL: { size: [4, 12, 4], at: [72, 0] },
  legR: { size: [4, 12, 4], at: [88, 0] },
  legL: { size: [4, 12, 4], at: [104, 0] },
  cape: { size: [10, 15, 1], at: [0, 16] },
  skirt: { size: [12, 6, 8], at: [40, 16] },
};

/** Face rectangles (x, y, w, h in texels) for a part. */
export function faceRects(part) {
  const { size: [w, h, d], at: [ax, ay] } = PARTS[part];
  return {
    top: [ax + d, ay, w, d], bottom: [ax + d + w, ay, w, d],
    right: [ax, ay + d, d, h], front: [ax + d, ay + d, w, h], left: [ax + d + w, ay + d, d, h], back: [ax + 2 * d + w, ay + d, w, h],
  };
}

export const SWATCH_Y = 40;
/** Named colour swatches for small details (4x4 texels each, row from y=40). */
export const SWATCH = { gold: 0, red: 1, white: 2, navy: 3, hairDark: 4, hairLight: 5, pink: 6, pinkLight: 7, plum: 8, brown: 9, blue: 10, skin: 11, leaf: 12, cream: 13, rose: 14, steel: 15 };
export const swatchUV = (name) => { const i = SWATCH[name]; return [(i * 4 + 2) / ATLAS_W, 1 - (SWATCH_Y + 2) / ATLAS_H]; };

export const HAIR = {
  brown: ['#6a3d22', '#8b5a34', '#4a2814'], black: ['#26222a', '#3c3644', '#141218'], blond: ['#d6b35c', '#f0d488', '#a8883a'],
  pink: ['#d86a9a', '#f49cc0', '#a84470'], blue: ['#3a64b8', '#6a90e0', '#264888'], silver: ['#b8bcc8', '#dde0ea', '#8a8e9c'],
};
export const SKIN_TONES = { light: '#f6d5b8', fair: '#e9bf98', tan: '#c99468', deep: '#8d5a3a' };

const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function px(ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function noisy(ctx, x, y, w, h, base, alt, seed, amount = 0.35) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(ctx, x + i, y + j, 1, 1, hash(i + x, j + y, seed) < amount ? alt : base);
}
function fillFace(ctx, rect, base, alt, seed, amount) { const [x, y, w, h] = rect; noisy(ctx, x, y, w, h, base, alt, seed, amount); }

const hexMix = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };

/** opts: { kind: 'male' | 'female', hair: key of HAIR, skin: key of SKIN_TONES, accent: '#rrggbb' } */
export function paintSkin(ctx, opts = {}) {
  const kind = opts.kind === 'female' ? 'female' : 'male';
  const [hair, hairHi, hairLo] = HAIR[opts.hair] ?? HAIR.brown;
  const skin = SKIN_TONES[opts.skin] ?? SKIN_TONES.light, skinSh = hexMix(skin, '#8a5a40', 0.25);
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  const male = kind === 'male';
  const gold = '#e0b040', goldLo = '#a8782a', white = '#f4f2ee', whiteLo = '#d4d0cc';
  const navy = '#232c58', navyHi = '#34427c', red = '#b82a30', redLo = '#7a1a22', pink = '#e8588c', pinkLight = '#f8a0c4', plum = '#4a2848', rose = '#c03a78';
  const eye = male ? '#2f7de0' : '#d8306e', eyeHi = male ? '#9fd0ff' : '#ffa0c4';

  // ---- head -----------------------------------------------------------------------------------------
  const H = faceRects('head');
  fillFace(ctx, H.top, hair, hairHi, 1, 0.4); fillFace(ctx, H.bottom, skinSh, skin, 2, 0.2);
  fillFace(ctx, H.right, hair, hairHi, 3, 0.4); fillFace(ctx, H.left, hair, hairHi, 4, 0.4); fillFace(ctx, H.back, hair, hairLo, 5, 0.35);
  for (const side of [H.right, H.left]) { px(ctx, side[0] + 3, side[1] + 3, 3, 3, skin); px(ctx, side[0] + 3, side[1] + 5, 3, 1, skinSh); }   // ear and cheek
  const [fx, fy] = H.front;
  px(ctx, fx, fy, 8, 8, skin);
  const fringe = male ? [3, 2, 3, 2, 3, 2, 3, 2] : [2, 3, 2, 3, 2, 3, 2, 3];
  for (let i = 0; i < 8; i++) { px(ctx, fx + i, fy, 1, fringe[i], hair); px(ctx, fx + i, fy, 1, 1, hairHi); }
  px(ctx, fx, fy, 1, 8, hair); px(ctx, fx + 7, fy, 1, 8, hair);                        // side hair
  px(ctx, fx, fy + 5, 1, 3, hairLo); px(ctx, fx + 7, fy + 5, 1, 3, hairLo);
  px(ctx, fx + 1, fy + 3, 2, 1, hairLo); px(ctx, fx + 5, fy + 3, 2, 1, hairLo);       // brows
  for (const ex of [1, 5]) {                                                           // eyes: 2x2 iris, white corner highlight
    px(ctx, fx + ex, fy + 4, 2, 2, eye); px(ctx, fx + ex, fy + 4, 1, 1, eyeHi);
    px(ctx, fx + ex + (ex < 4 ? 0 : 1), fy + 6, 1, 1, '#1a2a5a'); px(ctx, fx + ex, fy + 3, 2, 1, hairLo);
  }
  px(ctx, fx + 3, fy + 7, 2, 1, male ? '#c4705e' : '#e0607a');                         // mouth
  if (!male) { px(ctx, fx + 1, fy + 6, 1, 1, '#f4a0a8'); px(ctx, fx + 6, fy + 6, 1, 1, '#f4a0a8'); }   // blush
  // blink frame is drawn next to the face in the free texels below the head net (used by the eyes-closed UV swap)
  px(ctx, 0, 16 + 0, 0, 0, '#000');

  // ---- body -----------------------------------------------------------------------------------------
  const B = faceRects('body');
  if (male) {
    for (const r of [B.top, B.bottom]) fillFace(ctx, r, white, whiteLo, 11, 0.15);
    for (const r of [B.right, B.left]) { fillFace(ctx, r, white, whiteLo, 12, 0.12); px(ctx, r[0], r[1] + 8, r[2], 2, '#3a2a22'); px(ctx, r[0], r[1] + 10, r[2], 2, navy); }
    const [x, y] = B.front;
    px(ctx, x, y, 8, 12, white); noisy(ctx, x, y, 8, 8, white, whiteLo, 13, 0.12);
    px(ctx, x, y, 8, 2, red); px(ctx, x + 1, y + 2, 6, 1, redLo);                      // scarf
    px(ctx, x + 3, y + 1, 2, 7, '#2c3868'); px(ctx, x + 3, y + 3, 2, 1, gold);         // coat opening + gold clasp
    px(ctx, x + 1, y + 2, 1, 6, gold); px(ctx, x + 6, y + 2, 1, 6, gold);              // gold trim
    px(ctx, x, y + 8, 8, 2, '#3a2a22'); px(ctx, x + 3, y + 8, 2, 2, gold); px(ctx, x + 3.5, y + 8.5, 1, 1, '#4aa8ff');   // belt + gem
    px(ctx, x, y + 10, 8, 2, navy);
    const [bx, by] = B.back; px(ctx, bx, by, 8, 12, redLo); px(ctx, bx + 3, by + 3, 2, 4, gold); px(ctx, bx, by, 8, 2, red);
  } else {
    for (const r of [B.top, B.bottom]) fillFace(ctx, r, white, pinkLight, 14, 0.2);
    for (const r of [B.right, B.left]) { fillFace(ctx, r, white, '#f6e4ee', 15, 0.15); px(ctx, r[0], r[1] + 7, r[2], 2, plum); px(ctx, r[0], r[1] + 9, r[2], 3, pink); }
    const [x, y] = B.front;
    px(ctx, x, y, 8, 12, white); px(ctx, x, y, 8, 2, skin);                            // strapless: bare shoulders
    px(ctx, x + 1, y + 2, 6, 5, white); noisy(ctx, x + 1, y + 2, 6, 5, white, '#f6e8f0', 16, 0.2);
    px(ctx, x + 3, y + 2, 2, 2, pink); px(ctx, x + 3, y + 4, 2, 1, rose);              // bow
    px(ctx, x + 2, y + 3, 1, 1, pinkLight); px(ctx, x + 5, y + 3, 1, 1, pinkLight);
    px(ctx, x, y + 7, 8, 2, plum); px(ctx, x + 3, y + 7, 2, 2, gold);                  // corset belt
    px(ctx, x, y + 9, 8, 3, pink); px(ctx, x + 1, y + 10, 6, 1, pinkLight);
    const [bx, by] = B.back; px(ctx, bx, by, 8, 12, white); px(ctx, bx, by, 8, 2, skin); px(ctx, bx + 2, by + 2, 4, 5, '#f6e8f0'); px(ctx, bx + 3, by + 3, 2, 2, pink); px(ctx, bx, by + 7, 8, 2, plum); px(ctx, bx, by + 9, 8, 3, pink);
  }

  // ---- arms -----------------------------------------------------------------------------------------
  for (const name of ['armR', 'armL']) {
    const A = faceRects(name);
    for (const r of [A.top, A.bottom]) fillFace(ctx, r, male ? white : skin, male ? whiteLo : skinSh, 20, 0.15);
    for (const r of [A.front, A.back, A.right, A.left]) {
      const [x, y, w] = r;
      if (male) {
        px(ctx, x, y, w, 12, white); noisy(ctx, x, y, w, 7, white, whiteLo, 21, 0.12);
        px(ctx, x, y + 6, w, 1, gold); px(ctx, x, y + 7, w, 3, '#3a2a22'); px(ctx, x, y + 7, w, 1, goldLo); px(ctx, x, y + 10, w, 2, navy);
        px(ctx, x + Math.floor(w / 2) - 1, y + 8, 2, 1, gold);
      } else {
        px(ctx, x, y, w, 4, skin); px(ctx, x, y + 3, w, 1, skinSh);
        px(ctx, x, y + 4, w, 6, white); px(ctx, x, y + 4, w, 1, pink); px(ctx, x + Math.floor(w / 2) - 1, y + 6, 2, 2, pink);
        px(ctx, x, y + 10, w, 2, plum); px(ctx, x, y + 10, w, 1, goldLo);
      }
    }
  }

  // ---- legs -----------------------------------------------------------------------------------------
  for (const name of ['legR', 'legL']) {
    const L = faceRects(name);
    for (const r of [L.top, L.bottom]) fillFace(ctx, r, navy, navyHi, 30, 0.2);
    for (const r of [L.front, L.back, L.right, L.left]) {
      const [x, y, w] = r;
      if (male) {
        px(ctx, x, y, w, 12, navy); noisy(ctx, x, y, w, 9, navy, navyHi, 31, 0.2);
        px(ctx, x, y + 4, w, 3, gold); px(ctx, x + 1, y + 5, w - 2, 1, '#4aa8ff');       // knee guard + gem
        px(ctx, x, y + 8, w, 4, '#5a3a24'); px(ctx, x, y + 8, w, 1, gold); px(ctx, x, y + 11, w, 1, white);   // boots
      } else {
        px(ctx, x, y, w, 12, skin); px(ctx, x, y + 5, w, 1, skinSh);
        px(ctx, x, y + 6, w, 6, white); px(ctx, x, y + 6, w, 1, pink); px(ctx, x + 1, y + 8, 2, 2, pink); px(ctx, x, y + 10, w, 2, plum); px(ctx, x, y + 11, w, 1, white);
      }
    }
  }

  // ---- cape (male) / skirt (female) -----------------------------------------------------------------
  const C = faceRects('cape');
  for (const r of [C.top, C.bottom, C.right, C.left]) fillFace(ctx, r, redLo, red, 40, 0.2);
  { const [x, y, w, h] = C.front; px(ctx, x, y, w, h, redLo); px(ctx, x, y + h - 2, w, 2, gold); }
  { const [x, y, w, h] = C.back; px(ctx, x, y, w, h, red); noisy(ctx, x, y, w, h, red, '#c83a40', 41, 0.15);
    px(ctx, x + 4, y + 5, 2, 5, gold); px(ctx, x + 3, y + 7, 4, 1, gold); px(ctx, x + 4, y + 11, 2, 1, gold); px(ctx, x, y + h - 2, w, 2, gold); px(ctx, x, y, w, 2, goldLo); }
  const S = faceRects('skirt');
  for (const r of [S.top, S.bottom]) fillFace(ctx, r, pink, pinkLight, 50, 0.2);
  for (const r of [S.front, S.back, S.right, S.left]) {
    const [x, y, w, h] = r; px(ctx, x, y, w, h, pink); noisy(ctx, x, y, w, h, pink, pinkLight, 51, 0.18);
    px(ctx, x, y + h - 2, w, 2, white); for (let i = 0; i < w; i += 2) px(ctx, x + i, y + h - 1, 1, 1, pinkLight); px(ctx, x, y, w, 1, plum);
    px(ctx, x + Math.floor(w / 2) - 1, y + 2, 2, 2, rose);
  }

  // ---- swatches -------------------------------------------------------------------------------------
  const sw = { gold, red, white, navy, hairDark: hairLo, hairLight: hairHi, pink, pinkLight, plum, brown: hair, blue: '#3a8cf0', skin, leaf: '#58a848', cream: '#fff0f4', rose, steel: '#9aa4b8' };
  for (const [name, c] of Object.entries(sw)) px(ctx, SWATCH[name] * 4, SWATCH_Y, 4, 4, c);
  return { kind, hair, hairHi };
}

/** Eyes-closed overlay texels for the blink (drawn at the bottom of the atlas, row 56): 8x1 strips copied over the face. */
export function paintBlink(ctx, opts = {}) {
  const [, , hairLo] = HAIR[opts.hair] ?? HAIR.brown;
  const skin = SKIN_TONES[opts.skin] ?? SKIN_TONES.light, skinSh = hexMix(skin, '#8a5a40', 0.3);
  const [fx, fy] = faceRects('head').front;
  // the blink face = the front face with the iris rows replaced by lids; stored at x=0..7,y=56..63
  ctx.drawImage(ctx.canvas, fx, fy, 8, 8, 0, 56, 8, 8);
  px(ctx, 1, 56 + 4, 2, 2, skin); px(ctx, 5, 56 + 4, 2, 2, skin);
  px(ctx, 1, 56 + 5, 2, 1, hairLo); px(ctx, 5, 56 + 5, 2, 1, hairLo); px(ctx, 1, 56 + 6, 2, 1, skinSh); px(ctx, 5, 56 + 6, 2, 1, skinSh);
  return [0, 56, 8, 8];
}
