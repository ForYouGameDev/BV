/**
 * REWORLD voxel characters: design (boxes), atlas layout and procedural pixel art. Nothing is copied from other games,
 * no image files: every pixel is painted at runtime onto ONE small atlas per character (male and female are painted
 * separately, with their own layout contents).
 *
 * Scale: 1 voxel unit = 1/34 of the height (head is scaled 1.15 on top: big chibi head). Head 10, torso 11, legs 10.
 * Clean "chunky pixel" look as in the reference sheet: flat colour blocks, 1 shade step, big eyes with a highlight.
 *
 * A BOX is { id, bone, size:[w,h,d], pos:[x,y,z] (centre, feet at y=0, front = -z, right = +x), paint(g, C) | solid:'colour' }.
 * Every box owns a classic cross layout (top/bottom, right/front/left/back) in the atlas; `solid` boxes use a 2x2 swatch.
 * The model merges ALL boxes into one skinned geometry => one draw call per character.
 */
export const ATLAS_W = 128, ATLAS_H = 128, SWATCH_ROWS = 4;
export const FACE_NAMES = ['top', 'bottom', 'right', 'front', 'left', 'back'];

export const HAIR = {
  brown: ['#4a2d21', '#62402f', '#38221a'], black: ['#26222a', '#4a4452', '#121016'], blond: ['#d6b35c', '#f0d488', '#a8883a'],
  pink: ['#d86a9a', '#f49cc0', '#a84470'], blue: ['#3a64b8', '#6a90e0', '#264888'], silver: ['#b8bcc8', '#dde0ea', '#8a8e9c'],
};
export const SKIN_TONES = { light: '#f6d5b8', fair: '#e9bf98', tan: '#c99468', deep: '#8d5a3a' };

const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };

/** Every colour used (same key set for both characters => same swatch order). */
export function colors(opts = {}) {
  const [hair, hairHi, hairLo] = HAIR[opts.hair] ?? HAIR.brown;
  const skin = SKIN_TONES[opts.skin] ?? SKIN_TONES.light;
  return {
    hair, hairHi, hairLo, skin, skinLo: mix(skin, '#8a5a40', 0.22), skinHi: mix(skin, '#ffffff', 0.25), blush: mix(skin, '#ff7a90', 0.45),
    white: '#f6f6f8', whiteLo: '#e0e3ed', black: '#171a26', blackHi: '#2a2f45', navy: '#1d2347', navyHi: '#2c3566',
    blue: '#2f6ae6', blueLo: '#1d409f', blueHi: '#8cb8ff', red: '#d9262c', redLo: '#a3161e', redHi: '#f0534f',
    gold: '#f2b52c', goldLo: '#b9800f', pink: '#ec5fa6', pinkLo: '#c43a85', pinkHi: '#f9aed2', rose: '#f6c6dc',
    magenta: '#d4237f', magentaLo: '#8c1458', brown: '#4b2c2c', brownHi: '#6a4040', yellow: '#ffd84a', mouth: '#c9605e', eyeDark: '#1b1d45',
  };
}
export const SWATCH_KEYS = Object.keys(colors());

const sz = (v) => Math.max(1, Math.round(v));
/** Cross layout rectangles for a box of size [w,h,d], origin (ox, oy). */
export function crossRects(size, ox = 0, oy = 0) {
  const w = sz(size[0]), h = sz(size[1]), d = sz(size[2]);
  return { top: [ox + d, oy, w, d], bottom: [ox + d + w, oy, w, d], right: [ox, oy + d, d, h], front: [ox + d, oy + d, w, h], left: [ox + d + w, oy + d, d, h], back: [ox + 2 * d + w, oy + d, w, h], bbox: [2 * (d + w), d + h] };
}

// ---------------------------------------------------------------------------------------------------------------- painters
const hairPaint = (g, C, face) => {                                    // soft vertical strands, 3 close shades
  const W = g.W(face), H = g.H(face);
  for (let x = 0; x < W; x++) { const r = hash(x, 3, face.length); g.rect(face, x, 0, 1, H, r < 0.2 ? C.hairLo : r < 0.75 ? C.hair : C.hairHi); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hash(x, y, 9 + face.length) < 0.05) g.px(face, x, y, C.hairHi);
};
const hairAll = (g, C) => { for (const f of FACE_NAMES) hairPaint(g, C, f); };
const solidAll = (g, col, shadeBottom) => { g.fill('all', col); if (shadeBottom) g.fill('bottom', shadeBottom); };

function paintHead(g, C, female) {
  g.fill('all', C.skin); g.fill('bottom', C.skinLo);
  hairPaint(g, C, 'top'); hairPaint(g, C, 'back');
  if (!female) { g.rect('back', 0, 8, 10, 2, C.skin); g.rect('back', 0, 8, 10, 1, C.hairLo); }
  for (const s of ['right', 'left']) {
    if (female) { hairPaint(g, C, s); g.rect(s, 7, 6, 3, 4, C.skin); g.rect(s, 7, 6, 1, 4, C.hairLo); }
    else { g.rect(s, 0, 0, 10, 4, C.hair); g.rect(s, 0, 4, 4, 3, C.hair); g.rect(s, 8, 4, 2, 2, C.hairLo); g.rect(s, 0, 3, 10, 1, C.hairLo); g.noise(s, [C.hairHi], 5, 0.15, 0, 0, 10, 7); g.px(s, 5, 5, C.skinLo); g.px(s, 5, 6, C.skinLo); }
  }
  // FRONT FACE: 10x10, x=0 is the character's right (+x), the viewer's left
  g.rect('front', 0, 0, 10, 2, C.hair);
  const fringe = female ? [1, 1, 1, 1, 0, 0, 1, 1, 1, 1] : [1, 1, 0, 1, 1, 1, 0, 1, 1, 1];
  for (let x = 0; x < 10; x++) if (fringe[x]) g.px('front', x, 2, x % 3 === 0 ? C.hairLo : C.hair);
  g.rect('front', 0, 0, 10, 1, C.hairHi);
  if (female) { g.rect('front', 0, 3, 1, 7, C.hair); g.rect('front', 9, 3, 1, 7, C.hair); g.px('front', 1, 3, C.hair); g.px('front', 8, 3, C.hair); g.px('front', 1, 4, C.hairLo); g.px('front', 8, 4, C.hairLo); }
  else { g.px('front', 0, 3, C.hair); g.px('front', 9, 3, C.hair); g.px('front', 0, 4, C.hairLo); g.px('front', 9, 4, C.hairLo); g.px('front', 3, 3, C.hair); g.px('front', 7, 3, C.hairLo); }
  // eyes: 2x3 each at x=2..3 and x=6..7, rows 5..7
  const iris = female ? C.magenta : C.blue, irisLo = female ? C.magentaLo : C.blueLo, irisHi = female ? C.pinkHi : C.blueHi;
  for (const x0 of [2, 6]) {
    g.rect('front', x0, 5, 2, 1, C.eyeDark); g.px('front', x0, 6, C.white); g.px('front', x0 + 1, 6, iris);
    g.px('front', x0, 7, iris); g.px('front', x0 + 1, 7, irisLo); g.px('front', x0 + 1, 5, C.eyeDark);
    if (!female) g.px('front', x0, 6, irisHi), g.px('front', x0, 5, C.eyeDark), g.px('front', x0, 6, C.white);
  }
  if (female) { g.px('front', 1, 5, C.eyeDark); g.px('front', 8, 5, C.eyeDark); g.px('front', 1, 8, C.blush); g.px('front', 8, 8, C.blush); g.px('front', 2, 8, C.blush); g.px('front', 7, 8, C.blush); }
  else { g.rect('front', 2, 4, 2, 1, C.hairLo); g.rect('front', 6, 4, 2, 1, C.hairLo); }
  g.px('front', 4, 7, C.skinLo); g.px('front', 5, 7, C.skinLo);                      // nose shade
  g.rect('front', 4, 8, 2, 1, C.mouth);
}

function paintBodyMale(g, C) {
  g.fill('all', C.white); g.fill('bottom', C.navy); g.fill('top', C.skin);
  g.rect('front', 0, 0, 8, 11, C.navy); g.rect('front', 0, 0, 8, 1, C.black);        // dark inner shirt (jacket panels cover the sides)
  g.rect('front', 0, 9, 8, 1, C.black); g.rect('front', 0, 10, 8, 1, C.navy);
  g.noise('front', [C.navyHi], 4, 0.12, 2, 1, 4, 8);
  for (const s of ['right', 'left']) { g.rect(s, 0, 0, 4, 9, C.white); g.rect(s, 0, 7, 4, 2, C.whiteLo); g.rect(s, 0, 9, 4, 2, C.navy); }
  g.rect('back', 0, 0, 8, 9, C.white); g.rect('back', 0, 8, 8, 1, C.whiteLo); g.rect('back', 0, 9, 8, 2, C.navy);
}
function paintBodyFemale(g, C) {
  g.fill('all', C.white); g.fill('bottom', C.pink); g.fill('top', C.skin);
  g.rect('front', 0, 0, 8, 11, C.white); g.rect('front', 0, 0, 8, 1, C.skin); g.rect('front', 2, 0, 4, 1, C.skin);
  for (const x of [1, 6]) g.rect('front', x, 1, 1, 4, C.pink);                      // dress straps
  g.rect('front', 1, 5, 6, 1, C.pinkHi); g.rect('front', 0, 9, 8, 1, C.brown); g.rect('front', 0, 10, 8, 1, C.pink);
  g.rect('front', 3, 2, 2, 3, C.rose);
  for (const s of ['right', 'left']) { g.rect(s, 0, 0, 4, 9, C.white); g.rect(s, 0, 5, 4, 1, C.pinkHi); g.rect(s, 0, 9, 4, 1, C.brown); g.rect(s, 0, 10, 4, 1, C.pink); }
  g.rect('back', 0, 0, 8, 11, C.white); g.rect('back', 0, 9, 8, 1, C.brown); g.rect('back', 0, 10, 8, 1, C.pink);
  for (const x of [1, 6]) g.rect('back', x, 1, 1, 4, C.pink);
}

const sleeveMale = (outer) => (g, C) => {
  g.fill('all', C.white); g.fill('bottom', C.whiteLo);
  g.rect(outer, 0, 0, 4, 7, C.blue); g.rect(outer, 0, 0, 1, 7, C.blueLo); g.rect(outer, 1, 1, 2, 2, C.blueHi);
  const edge = outer === 'right' ? 0 : 3;                                          // front/back: the outer column is blue as well
  g.rect('front', edge, 0, 1, 7, C.blue); g.rect('back', outer === 'right' ? 3 : 0, 0, 1, 7, C.blue);
  g.rect('front', 0, 6, 4, 1, C.whiteLo); g.rect('back', 0, 6, 4, 1, C.whiteLo);
};

/** The design of a character: list of boxes (see header). */
export function design(kind) {
  const female = kind === 'female', B = [];
  const add = (b) => B.push(b);
  const hairBox = (id, bone, size, pos) => add({ id, bone, size, pos, paint: hairAll });
  // ---- head ---------------------------------------------------------------------------------------------------------
  add({ id: 'head', bone: 'head', size: [10, 10, 10], pos: [0, 26, 0], paint: (g, C) => paintHead(g, C, female) });
  add({ id: 'lids', bone: 'lids', size: [6.2, 3.2, 0.5], pos: [0, 24.5, -5.25], paint: (g, C) => { g.fill('all', C.skin); g.rect('front', 0, 2, 6, 1, C.hairLo); } });
  hairBox('hairCap', 'head', [10.8, 3, 10.8], [0, 30.6, 0]);
  if (!female) {
    hairBox('hairBack', 'head', [10.8, 7.6, 1.2], [0, 27.2, 5.6]);
    hairBox('hairSideR', 'head', [1.2, 5.6, 8], [5.6, 27.4, 1.2]); hairBox('hairSideL', 'head', [1.2, 5.6, 8], [-5.6, 27.4, 1.2]);
    for (const [i, t] of [[-2.6, 32.9, -1.2, 3.6, 1.4, 3.6], [1.6, 33.2, 1.0, 3.8, 1.8, 3.8], [3.4, 32.8, -2.0, 2.6, 1.2, 3], [-3.0, 33.0, 2.8, 3.4, 1.6, 3.2]].map((a, n) => [n, a])) hairBox(`tuft${i}`, 'head', [t[3], t[4], t[5]], [t[0], t[1], t[2]]);
    hairBox('fringe0', 'head', [3.4, 2.2, 1.2], [3.4, 29.3, -5.5]); hairBox('fringe1', 'head', [3.0, 2.8, 1.2], [0.1, 29.0, -5.5]); hairBox('fringe2', 'head', [3.4, 1.8, 1.2], [-3.4, 29.5, -5.5]);
    hairBox('lockR', 'head', [1.4, 2.6, 1.2], [4.5, 27.3, -5.5]); hairBox('lockL', 'head', [1.4, 2.6, 1.2], [-4.5, 27.3, -5.5]);
  } else {
    hairBox('hairBack', 'head', [10.8, 10.4, 1.6], [0, 26.2, 5.8]);
    hairBox('hairSideR', 'head', [1.4, 8, 9], [5.6, 26, 0.8]); hairBox('hairSideL', 'head', [1.4, 8, 9], [-5.6, 26, 0.8]);
    hairBox('fringe0', 'head', [3.4, 2.4, 1.2], [3.4, 29.3, -5.5]); hairBox('fringe1', 'head', [2.8, 2.8, 1.2], [-0.1, 29.1, -5.5]); hairBox('fringe2', 'head', [3.4, 2, 1.2], [-3.4, 29.5, -5.5]);
    hairBox('bangR', 'head', [1.6, 5, 1.2], [4.4, 26.8, -5.5]); hairBox('bangL', 'head', [1.6, 5, 1.2], [-4.4, 26.8, -5.5]);
    hairBox('hairLow', 'hairB', [9.8, 11, 2], [0, 15, 3.1]);
    hairBox('lockFR', 'torso', [2, 8, 1.6], [3.4, 17, -2.9]); hairBox('lockFL', 'torso', [2, 8, 1.6], [-3.4, 17, -2.9]);
    add({ id: 'flower', bone: 'head', size: [3.2, 3.2, 1.2], pos: [4, 29, -5.9], paint: (g, C) => { g.fill('all', C.pink); g.rect('front', 1, 1, 1, 1, C.yellow); g.px('front', 0, 0, C.pinkHi); g.px('front', 2, 0, C.pinkHi); g.px('front', 0, 2, C.pinkHi); g.px('front', 2, 2, C.pinkHi); } });
    add({ id: 'bud', bone: 'head', size: [1.8, 1.8, 1.2], pos: [5.8, 27.6, -4.4], solid: 'pinkHi' });
    add({ id: 'bowKnot', bone: 'head', size: [1.8, 1.8, 1.6], pos: [0, 29.4, 7.2], solid: 'pinkLo' });
    add({ id: 'bowL', bone: 'head', size: [2.6, 2.4, 1.2], pos: [-2.2, 29.4, 7.0], solid: 'pink' }); add({ id: 'bowR', bone: 'head', size: [2.6, 2.4, 1.2], pos: [2.2, 29.4, 7.0], solid: 'pink' });
    add({ id: 'bowTailL', bone: 'head', size: [1.2, 2.6, 1], pos: [-1.2, 27.4, 7.0], solid: 'pinkLo' }); add({ id: 'bowTailR', bone: 'head', size: [1.2, 2.6, 1], pos: [1.2, 27.4, 7.0], solid: 'pinkLo' });
  }
  // ---- torso --------------------------------------------------------------------------------------------------------
  add({ id: 'body', bone: 'torso', size: [8, 11, 4], pos: [0, 15.5, 0], paint: female ? paintBodyFemale : paintBodyMale });
  if (!female) {
    add({ id: 'collar', bone: 'torso', size: [9.4, 2.4, 5.6], pos: [0, 21.1, 0], paint: (g, C) => { g.fill('all', C.red); g.fill('top', C.redHi); g.fill('bottom', C.redLo); g.rect('front', 0, 1, 9, 1, C.redLo); g.noise('front', [C.redHi], 2, 0.15); } });
    add({ id: 'scarfV', bone: 'torso', size: [6, 2.2, 1.2], pos: [0, 19.2, -2.7], paint: (g, C) => { g.fill('all', C.red); g.fill('bottom', C.redLo); g.rect('front', 0, 1, 6, 1, C.redLo); } });
    add({ id: 'scarfTail', bone: 'torso', size: [2.4, 4.6, 1], pos: [1.6, 17.5, -3.4], paint: (g, C) => { g.fill('all', C.redLo); g.rect('front', 0, 0, 1, 5, C.red); } });
    for (const [i, s] of [['R', 1], ['L', -1]]) add({ id: `lapel${i}`, bone: 'torso', size: [3.2, 8, 0.8], pos: [s * 2.95, 16.4, -2.2], paint: (g, C) => { g.fill('all', C.white); g.rect('front', s > 0 ? 3 : 0, 0, 1, 8, C.blue); g.rect('front', 0, 6, 3, 2, C.whiteLo); g.rect('front', s > 0 ? 0 : 2, 0, 1, 1, C.whiteLo); } });
    add({ id: 'belt', bone: 'torso', size: [8.4, 1.4, 4.4], pos: [0, 11.7, 0], solid: 'black' });
    add({ id: 'buckle', bone: 'torso', size: [2.2, 1.4, 0.5], pos: [0, 11.7, -2.3], paint: (g, C) => { g.fill('all', C.gold); g.rect('front', 0, 0, 2, 1, C.gold); g.rect('front', 0, 1, 2, 1, C.goldLo); } });
    add({ id: 'crystalBack', bone: 'torso', size: [3, 3.4, 1], pos: [0, 17.2, 2.5], paint: (g, C) => { g.fill('all', C.blue); g.rect('back', 0, 0, 1, 3, C.blueHi); g.rect('back', 2, 1, 1, 2, C.blueLo); g.px('back', 1, 1, C.blueHi); } });
    add({ id: 'crystalBackHi', bone: 'torso', size: [1.2, 1.4, 0.5], pos: [-0.4, 17.9, 3.2], solid: 'blueHi' });
  } else {
    add({ id: 'belt', bone: 'torso', size: [8.4, 1.6, 4.4], pos: [0, 11.8, 0], solid: 'brown' });
    add({ id: 'bowK', bone: 'torso', size: [1.6, 1.6, 0.8], pos: [0, 11.8, -2.5], solid: 'pinkLo' });
    add({ id: 'bowA', bone: 'torso', size: [2, 1.8, 0.8], pos: [-1.8, 11.8, -2.4], solid: 'pink' }); add({ id: 'bowB', bone: 'torso', size: [2, 1.8, 0.8], pos: [1.8, 11.8, -2.4], solid: 'pink' });
    add({ id: 'skirt1', bone: 'skirt', size: [8.8, 2.2, 4.8], pos: [0, 10.0, 0], paint: (g, C) => { g.fill('all', C.pink); g.fill('top', C.pinkHi); g.rect('front', 3, 0, 3, 2, C.white); g.rect('front', 0, 1, 9, 1, C.pinkLo); } });
    add({ id: 'skirt2', bone: 'skirt', size: [10.4, 2.8, 6.4], pos: [0, 7.7, 0], paint: (g, C) => { g.fill('all', C.pink); g.fill('top', C.pink); for (const f of ['front', 'back', 'left', 'right']) { g.rect(f, 0, 2, g.W(f), 1, C.pinkLo); g.rect(f, 0, 1, g.W(f), 1, C.pinkHi); } g.rect('front', 4, 0, 3, 3, C.white); g.rect('front', 4, 2, 3, 1, C.rose); g.fill('bottom', C.pinkLo); } });
  }
  // ---- arms ---------------------------------------------------------------------------------------------------------
  for (const [side, s] of [['R', 1], ['L', -1]]) {
    const outer = s > 0 ? 'right' : 'left';
    add({ id: `arm${side}`, bone: `arm${side}`, size: [4, 11, 4], pos: [s * 6, 15.5, 0], paint: (g, C) => { g.fill('all', C.skin); g.fill('bottom', C.skinLo); g.rect('front', 0, 0, 4, 1, C.skinLo); } });
    if (!female) {
      add({ id: `sleeve${side}`, bone: `arm${side}`, size: [4.9, 6.9, 4.9], pos: [s * 6, 17.55, 0], paint: sleeveMale(outer) });
      add({ id: `cuff${side}`, bone: `arm${side}`, size: [4.6, 2.2, 4.6], pos: [s * 6, 13.0, 0], paint: (g, C) => { g.fill('all', C.black); g.rect('front', 0, 1, 5, 1, C.blackHi); g.fill('bottom', C.blackHi); } });
      add({ id: `pad${side}`, bone: `arm${side}`, size: [5.2, 1.4, 5.2], pos: [s * 6, 21.5, 0], paint: (g, C) => { g.fill('all', C.white); g.fill('bottom', C.whiteLo); } });
      if (s > 0) add({ id: 'gem', bone: 'armR', size: [1.8, 1.8, 1.8], pos: [7.6, 22.5, 0], paint: (g, C) => { g.fill('all', C.blue); g.fill('top', C.blueHi); g.fill('bottom', C.blueLo); } });
    } else {
      add({ id: `sleeve${side}`, bone: `arm${side}`, size: [4.8, 3, 4.8], pos: [s * 6, 19.5, 0], paint: (g, C) => { g.fill('all', C.white); g.fill('bottom', C.pink); for (const f of ['front', 'back', 'left', 'right']) { g.rect(f, 0, 2, g.W(f), 1, C.pink); g.rect(f, 0, 0, g.W(f), 1, C.whiteLo); } g.fill('top', C.whiteLo); } });
      add({ id: `bandPink${side}`, bone: `arm${side}`, size: [4.7, 1.4, 4.7], pos: [s * 6, 14.4, 0], solid: 'pink' });
      add({ id: `bandBrown${side}`, bone: `arm${side}`, size: [4.7, 1.4, 4.7], pos: [s * 6, 13.0, 0], solid: 'brown' });
    }
  }
  // ---- legs / boots -------------------------------------------------------------------------------------------------
  for (const [side, s] of [['R', 1], ['L', -1]]) {
    const outer = s > 0 ? 'right' : 'left';
    if (!female) {
      add({ id: `leg${side}`, bone: `leg${side}`, size: [4.2, 10, 4.2], pos: [s * 2.1, 5, 0], paint: (g, C) => {
        g.fill('all', C.navy); g.fill('bottom', C.black); g.noise('all', [C.navyHi], 6 + (s > 0 ? 1 : 0), 0.14);
        g.rect(outer, 1, 3, 2, 3, C.blue); g.rect(outer, 1, 3, 1, 3, C.blueLo); g.px(outer, 2, 3, C.blueHi); g.rect(outer, 1, 7, 2, 1, C.blue);
        g.rect('front', s > 0 ? 0 : 3, 5, 1, 2, C.blue); g.px('front', s > 0 ? 0 : 3, 4, C.blueHi);
      } });
      add({ id: `boot${side}`, bone: `leg${side}`, size: [4.8, 3.6, 5.8], pos: [s * 2.1, 1.8, -0.5], paint: (g, C) => {
        g.fill('all', C.black); g.rect('front', 0, 1, 5, 2, C.blue); g.rect('front', 0, 1, 5, 1, C.blueHi); g.rect('front', 0, 3, 5, 1, C.white);
        for (const f of ['left', 'right', 'back']) { g.rect(f, 0, g.H(f) - 1, g.W(f), 1, C.white); }
        g.rect(outer, 1, 1, g.W(outer) - 1, 1, C.blue); g.fill('top', C.blackHi);
        g.px('front', 2, 0, C.white); g.px('front', 1, 0, C.blackHi);
      } });
    } else {
      add({ id: `leg${side}`, bone: `leg${side}`, size: [4.2, 10, 4.2], pos: [s * 2.1, 5, 0], paint: (g, C) => { g.fill('all', C.skin); g.fill('bottom', C.skinLo); g.rect('right', 0, 0, 4, 1, C.skinLo); g.rect('left', 0, 0, 4, 1, C.skinLo); g.rect('front', 0, 0, 4, 2, C.skinLo); } });
      add({ id: `boot${side}`, bone: `leg${side}`, size: [4.8, 3.8, 5.8], pos: [s * 2.1, 1.9, -0.5], paint: (g, C) => {
        g.fill('all', C.white); g.fill('top', C.whiteLo); g.rect('front', 0, 0, 5, 1, C.pink);
        for (const f of ['left', 'right', 'back', 'front']) { g.rect(f, 0, g.H(f) - 1, g.W(f), 1, C.pinkLo); }
        g.rect('front', 0, 0, 5, 1, C.pinkHi); g.rect('front', 1, 2, 3, 1, C.rose);
        for (const f of ['left', 'right', 'back']) { g.rect(f, 0, 0, g.W(f), 1, C.pink); }
      } });
    }
  }
  return B;
}

/** Deterministic atlas layout: { rects: {id: faces}, swatch: {name: [u,v]}, used } (no canvas needed, testable). */
export function layout(kind) {
  const boxes = design(kind), items = [];
  for (const b of boxes) if (!b.solid) { const r = crossRects(b.size); items.push({ id: b.id, w: r.bbox[0], h: r.bbox[1] }); }
  items.sort((a, b) => b.h - a.h || b.w - a.w || (a.id < b.id ? -1 : 1));
  const rects = {}, limitY = ATLAS_H - SWATCH_ROWS;
  let x = 0, y = 0, rowH = 0;
  for (const it of items) {
    if (x + it.w > ATLAS_W) { x = 0; y += rowH; rowH = 0; }
    if (y + it.h > limitY) throw new Error(`atlas full at ${it.id}`);
    rects[it.id] = crossRects(boxes.find((b) => b.id === it.id).size, x, y);
    x += it.w; rowH = Math.max(rowH, it.h);
  }
  const swatch = {};
  SWATCH_KEYS.forEach((k, i) => { swatch[k] = [(i * 2 + 1) / ATLAS_W, 1 - (limitY + 1) / ATLAS_H]; });
  for (const b of boxes) if (b.solid && !swatch[b.solid]) throw new Error(`unknown colour ${b.solid}`);
  return { boxes, rects, swatch, used: y + rowH };
}

/** Paint the atlas into a 2D canvas context. */
export function paintAtlas(ctx, opts = {}) {
  const kind = opts.kind === 'female' ? 'female' : 'male', C = colors(opts), L = layout(kind);
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  SWATCH_KEYS.forEach((k, i) => { ctx.fillStyle = C[k]; ctx.fillRect(i * 2, ATLAS_H - SWATCH_ROWS, 2, SWATCH_ROWS); });
  for (const b of L.boxes) {
    if (b.solid) continue;
    const R = L.rects[b.id], fc = (f) => (f === 'all' ? FACE_NAMES : Array.isArray(f) ? f : [f]);
    const g = {
      W: (f) => R[f][2], H: (f) => R[f][3],
      px(f, x, y, col) { const r = R[f]; if (x < 0 || y < 0 || x >= r[2] || y >= r[3]) return; ctx.fillStyle = col; ctx.fillRect(r[0] + x, r[1] + y, 1, 1); },
      rect(f, x, y, w, h, col) { for (const n of fc(f)) { const r = R[n]; const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(r[2], x + w), y1 = Math.min(r[3], y + h); if (x1 > x0 && y1 > y0) { ctx.fillStyle = col; ctx.fillRect(r[0] + x0, r[1] + y0, x1 - x0, y1 - y0); } } },
      fill(f, col) { for (const n of fc(f)) this.rect(n, 0, 0, R[n][2], R[n][3], col); },
      noise(f, cols, seed, p, x0 = 0, y0 = 0, w = 99, h = 99) { for (const n of fc(f)) { const r = R[n]; for (let y = y0; y < Math.min(r[3], y0 + h); y++) for (let x = x0; x < Math.min(r[2], x0 + w); x++) { const q = hash(x, y, seed + n.length); if (q < p) { ctx.fillStyle = cols[Math.floor(q / p * cols.length) % cols.length]; ctx.fillRect(r[0] + x, r[1] + y, 1, 1); } } } },
    };
    b.paint(g, C);
  }
}
