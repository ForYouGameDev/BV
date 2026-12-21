/**
 * Voxel animal models. Every species is built from boxes by a body-plan function (quad, bird, fish, insect,
 * crawler, serpent, jelly). The first build of a species is a template: its static boxes are merged into one
 * mesh per pivot, so an animal costs only a handful of draw calls, and a one-mesh "lite" version is used for
 * animals farther away. Instances are clones that share geometry and materials; they are pooled by the manager.
 * Model forward is -z, +x is the animal's right. Original designs.
 */
import * as THREE from 'three';

const FACE = [0.8, 0.8, 1.0, 0.6, 0.9, 0.9];
const tmp = new THREE.Color();
const solidMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const skinMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
export const materials = { solid: solidMat, glow: glowMat, skin: skinMat };
export const setWildlifeTint = (r, g, b) => { solidMat.color.setRGB(r, g, b); skinMat.color.setRGB(r, g, b); };

function colour(geo, hex) {
  tmp.set(hex);
  const n = geo.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const nx = n.getX(i), ny = n.getY(i);
    const s = Math.abs(ny) > 0.5 ? (ny > 0 ? FACE[2] : FACE[3]) : Math.abs(nx) > 0.5 ? FACE[0] : FACE[4];
    col[i * 3] = tmp.r * s; col[i * 3 + 1] = tmp.g * s; col[i * 3 + 2] = tmp.b * s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Tiny builder: bx(parent, w, h, d, colour, x, y, z, opts) adds a coloured box to a group. */
function makeBuilder(sp) {
  const glowing = Boolean(sp.glow);
  const bx = (parent, w, h, d, hex, x = 0, y = 0, z = 0, o = {}) => {
    const g = colour(new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)), hex);
    const m = new THREE.Mesh(g, o.glow ? glowMat : o.skin ? skinMat : solidMat);
    m.position.set(x, y, z);
    if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
    parent.add(m); return m;
  };
  const pivot = (parent, role, x = 0, y = 0, z = 0, i = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.userData = { role, i }; parent.add(g); return g; };
  return { bx, pivot, glowing };
}

// ---------------------------------------------------------------------------------------------
// Body plans. Each returns the root group; animated parts live in Groups tagged userData.role.
// ---------------------------------------------------------------------------------------------

function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

function quad(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, rnd = seeded(hashStr(sp.id));
  const L = b.l, H = b.h, W = b.w, legH = b.legH, root = new THREE.Group();
  const torso = pivot(root, 'torso', 0, legH, 0);
  const gl = (o = {}) => (glowing ? { ...o, glow: true } : o);
  // body (sheep gets a woolly second layer)
  bx(torso, W, H, L, C.body, 0, H / 2, 0);
  bx(torso, W * 0.98, H * 0.3, L * 0.9, C.belly, 0, H * 0.08, 0);
  if (b.fluff) { bx(torso, W * 1.12, H * 1.1, L * 1.05, C.body, 0, H / 2, 0); }
  if (b.hump) for (let i = 0; i < b.hump; i++) bx(torso, W * 0.55, H * 0.5, L * 0.18, C.body, 0, H + H * 0.22, (i - (b.hump - 1) / 2) * L * 0.28);
  if (b.stripes) for (let i = 0; i < 7; i++) bx(torso, W * 1.02, H * 0.9, 0.06, C.accent, 0, H * 0.55, -L / 2 + L * (0.12 + i * 0.12));
  if (b.spots) for (let i = 0; i < 14; i++) { const side = i % 2 ? 1 : -1; bx(torso, 0.04, H * 0.22, H * 0.22, C.accent, side * (W / 2 + 0.01), H * (0.25 + rnd() * 0.6), (rnd() - 0.5) * L * 0.85, gl()); }
  // neck and head
  const tilt = b.neck > 0.3 ? 0.45 : 0.12, nl = Math.max(0.08, b.neck);
  const baseY = H * 0.85, baseZ = -L / 2 + L * 0.1;
  const nth = Math.max(W * 0.45, 0.07);
  bx(torso, nth, nl, nth * 1.1, C.body, 0, baseY + Math.cos(tilt) * nl / 2, baseZ - Math.sin(tilt) * nl / 2, { rx: -tilt });
  if (b.mane) bx(torso, nth * 1.7, nl * 0.9, nth * 1.7, C.accent, 0, baseY + Math.cos(tilt) * nl * 0.5 + 0.05, baseZ - Math.sin(tilt) * nl * 0.5 + 0.08, { rx: -tilt });
  const head = pivot(torso, 'head', 0, baseY + Math.cos(tilt) * nl, baseZ - Math.sin(tilt) * nl);
  const [hl, hh, hw] = b.head;
  bx(head, hw, hh, hl, C.body, 0, hh * 0.1, -hl * 0.4);
  if (b.snout) bx(head, hw * 0.7, hh * 0.6, hl * 0.4, C.belly, 0, -hh * 0.1, -hl * 0.85);
  if (b.id !== 'x') { bx(head, hw * 0.12, hh * 0.16, 0.04, '#101010', hw * 0.5, hh * 0.25, -hl * 0.55); bx(head, hw * 0.12, hh * 0.16, 0.04, '#101010', -hw * 0.5, hh * 0.25, -hl * 0.55); }
  bx(head, hw * 0.3, hh * 0.2, 0.05, C.accent, 0, -hh * 0.05, -hl * 0.92);          // nose
  if (b.ears) {
    const big = b.ears === 'big', es = big ? Math.max(hw * 1.3, 0.3) : hw * 0.55;
    const long = b.ears === 2;
    for (const s of [-1, 1]) bx(head, big ? 0.05 : hw * 0.22, long ? hh * 1.5 : big ? es : hh * 0.6, big ? es : hw * 0.3, long ? C.body : C.accent, s * (hw / 2 + (big ? es * 0.45 : 0.02)), hh * 0.55 + (long ? hh * 0.5 : 0), -hl * 0.15);
  }
  if (b.horns === 'antler') for (const s of [-1, 1]) { bx(head, 0.05, hh * 1.4, 0.05, C.accent, s * hw * 0.35, hh * 1.05, -hl * 0.1, gl()); bx(head, 0.05, 0.05, hh * 0.8, C.accent, s * hw * 0.35, hh * 1.4, -hl * 0.35, gl()); bx(head, 0.05, hh * 0.7, 0.05, C.accent, s * hw * 0.55, hh * 1.45, -hl * 0.1, gl()); }
  if (b.horns === 'horn') for (const s of [-1, 1]) bx(head, 0.05, hh * 1.5, 0.05, C.accent, s * hw * 0.3, hh * 1.0, -hl * 0.1, { rx: -0.3 });
  if (b.horns === 'curl') for (const s of [-1, 1]) { bx(head, 0.09, hh * 0.45, hl * 0.7, C.accent, s * (hw / 2 + 0.03), hh * 0.5, hl * 0.1); bx(head, 0.09, hh * 0.7, 0.09, C.accent, s * (hw / 2 + 0.03), hh * 0.2, hl * 0.45); }
  if (b.horns === 'knobs') for (const s of [-1, 1]) bx(head, 0.06, hh * 0.9, 0.06, C.accent, s * hw * 0.25, hh * 0.9, -hl * 0.1);
  if (b.beard) bx(head, 0.06, hh * 0.9, 0.06, C.body, 0, -hh * 0.7, -hl * 0.75);
  if (b.tusks) for (const s of [-1, 1]) bx(head, 0.07, 0.07, hl * 0.6, C.accent, s * hw * 0.34, -hh * 0.3, -hl * 0.95, { rx: 0.15 });
  if (b.trunk) { const t = pivot(head, 'trunk', 0, -hh * 0.1, -hl * 0.8); bx(t, hw * 0.4, hh * 1.1, hw * 0.4, C.body, 0, -hh * 0.5, 0); bx(t, hw * 0.35, hh * 0.8, hw * 0.35, C.body, 0, -hh * 1.15, -0.1); }
  // tail
  const [tl, tt] = b.tail ?? [0.15, 0.08];
  const tail = pivot(torso, 'tail', 0, H * 0.8, L / 2);
  bx(tail, tt, tt, tl, C.tip ? C.body : C.body, 0, -tl * 0.18, tl / 2, { rx: -0.35 });
  if (C.tip) bx(tail, tt * 1.15, tt * 1.15, tl * 0.3, C.tip, 0, -tl * 0.3, tl * 0.95, { rx: -0.35 });
  if (b.nine) for (let i = 0; i < 8; i++) { const a = (i - 3.5) * 0.28; bx(tail, tt, tt * 1.4, tl, C.accent, Math.sin(a) * tl * 0.5, tl * 0.25, tl * 0.5 + Math.cos(a) * 0.05, { ry: a, glow: true }); }
  // legs
  const lt = Math.min(0.42, Math.max(0.08, W * 0.26));
  const zf = -L / 2 + lt * 0.8, zb = L / 2 - lt * 0.8, dx = W / 2 - lt * 0.5;
  [['legFL', -dx, zf], ['legFR', dx, zf], ['legBL', -dx, zb], ['legBR', dx, zb]].forEach(([role, x, z]) => {
    const leg = pivot(root, role, x, legH, z);
    bx(leg, lt, legH, lt, role.startsWith('legB') ? C.body : C.body, 0, -legH / 2, 0);
    bx(leg, lt * 1.05, Math.min(0.12, legH * 0.18), lt * 1.1, C.accent, 0, -legH + Math.min(0.12, legH * 0.18) / 2, -0.01);
  });
  root.userData.legH = legH;
  return root;
}

function bird(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const legL = b.longlegs ? b.h * 0.9 : b.h * 0.35, flyer = sp.fly === 'soar' || b.bat;
  const torso = pivot(root, 'torso', 0, flyer ? 0 : legL, 0);
  const gl = glowing ? { glow: true } : {};
  bx(torso, b.w, b.h, b.l, C.body, 0, b.h / 2, 0);
  bx(torso, b.w * 0.9, b.h * 0.4, b.l * 0.8, C.belly, 0, b.h * 0.2, -b.l * 0.05);
  const neckH = b.neckLong ? b.h * 1.2 : b.longlegs ? b.h * 0.9 : b.h * 0.2;
  if (neckH > b.h * 0.3) bx(torso, b.w * 0.35, neckH, b.w * 0.35, b.neckLong ? C.body : C.body, 0, b.h + neckH / 2, -b.l * 0.35);
  const head = pivot(torso, 'head', 0, b.h + neckH, -b.l * 0.42);
  const hs = Math.max(0.08, b.w * 0.7);
  bx(head, hs, hs, hs * 1.1, C.head ?? C.body, 0, hs * 0.2, -hs * 0.25);
  bx(head, hs * 0.35, hs * 0.3, hs * 0.7, C.accent, 0, 0, -hs * 0.95);
  bx(head, hs * 1.02, 0.03, 0.03, '#101010', 0, hs * 0.35, -hs * 0.5);
  if (b.bat) for (const s of [-1, 1]) bx(head, hs * 0.3, hs * 0.8, 0.04, C.body, s * hs * 0.35, hs * 0.9, -hs * 0.1);
  const tailLen = b.tail === 'long' ? b.l * 1.1 : b.tail === 'short' ? b.l * 0.3 : b.l * 0.5;
  if (b.tail === 'fan') {
    const t = pivot(torso, 'tail', 0, b.h * 0.6, b.l / 2);
    bx(t, 0.06, 0.06, b.l * 0.9, C.body, 0, 0, b.l * 0.45);
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2; bx(t, 0.05, 0.06, b.l * 1.5, i % 2 ? C.accent : C.belly, Math.sin(a) * b.l * 0.9, 0.12 + Math.abs(a) * -0.1, b.l * 0.95, { ry: a * 0.6 }); }
  } else { const t = pivot(torso, 'tail', 0, b.h * 0.55, b.l / 2); bx(t, b.w * 0.6, 0.04, tailLen, C.accent, 0, 0, tailLen / 2); }
  for (const s of [-1, 1]) {                                                    // wings
    const w = pivot(torso, s < 0 ? 'wingL' : 'wingR', s * b.w / 2, b.h * 0.85, -b.l * 0.1);
    const spanHalf = b.span / 2;
    bx(w, spanHalf, 0.035, b.l * (b.bat ? 0.9 : 0.75), C.wing ?? C.body, s * spanHalf / 2, 0, b.l * 0.05, { skin: true });
    if (!b.bat) bx(w, spanHalf * 0.55, 0.03, b.l * 0.5, C.accent, s * spanHalf * 0.8, 0.0, b.l * 0.32);
  }
  if (!flyer) for (const s of [-1, 1]) {
    const lg = pivot(root, s < 0 ? 'legFL' : 'legFR', s * b.w * 0.22, legL, 0);
    bx(lg, 0.04, legL, 0.04, C.accent, 0, -legL / 2, 0); bx(lg, 0.1, 0.03, 0.14, C.accent, 0, -legL, -0.04);
  }
  root.userData.legH = flyer ? 0 : legL;
  return root;
}

function fish(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const L = b.l, H = b.h, W = b.w, gl = glowing ? { glow: true } : {};
  const torso = pivot(root, 'torso', 0, 0, 0);
  bx(torso, W, H, L * 0.45, C.body, 0, 0, -L * 0.2);
  bx(torso, W * 0.86, H * 0.78, L * 0.3, C.body, 0, 0, L * 0.12);
  bx(torso, W * 0.98, H * 0.35, L * 0.7, C.belly, 0, -H * 0.3, -L * 0.1, gl);
  const head = pivot(torso, 'head', 0, 0, -L * 0.42);
  bx(head, W * 0.9, H * 0.8, L * 0.16, C.body, 0, 0, -L * 0.04);
  if (b.dolphin) bx(head, W * 0.4, H * 0.25, L * 0.18, C.body, 0, -H * 0.12, -L * 0.18);
  if (b.shark) bx(head, W * 0.7, H * 0.3, L * 0.14, C.body, 0, -H * 0.05, -L * 0.14);
  bx(head, 0.03, H * 0.18, H * 0.18, '#101010', W * 0.46, H * 0.1, -L * 0.06); bx(head, 0.03, H * 0.18, H * 0.18, '#101010', -W * 0.46, H * 0.1, -L * 0.06);
  bx(torso, 0.04, H * (b.shark || b.dolphin ? 0.7 : 0.5), L * 0.22, C.accent, 0, H * 0.7, -L * 0.02, { rx: -0.3, ...gl });
  for (const s of [-1, 1]) bx(torso, L * 0.18, 0.03, L * 0.14, C.accent, s * (W * 0.75), -H * 0.4, -L * 0.18, { rz: s * 0.4 });
  const fin = pivot(torso, 'fin', 0, 0, L * 0.3);
  if (b.dolphin || sp.id === 'skywhale') { bx(fin, W * 1.7, 0.05, L * 0.12, C.accent, 0, 0, L * 0.08); bx(fin, W * 0.4, H * 0.3, L * 0.16, C.body, 0, 0, 0); }
  else bx(fin, 0.03, H * 1.35, L * 0.24, C.accent, 0, 0, L * 0.11, gl);
  return root;
}

function insect(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const torso = pivot(root, 'torso', 0, 0, 0);
  bx(torso, b.l * 0.35, b.l * 0.35, b.l, C.body, 0, 0, 0, glowing ? { glow: true } : {});
  if (!glowing) bx(torso, b.l * 0.4, b.l * 0.4, b.l * 0.4, C.body, 0, 0, -b.l * 0.55);
  if (b.span > 0) for (const s of [-1, 1]) {
    const w = pivot(torso, s < 0 ? 'wingL' : 'wingR', s * b.l * 0.15, b.l * 0.15, 0);
    bx(w, b.span / 2, 0.01, b.span * 0.7, C.wing, s * b.span / 4, 0, 0, { skin: true });
    bx(w, b.span / 4, 0.012, b.span * 0.35, C.wing2 ?? C.wing, s * b.span * 0.32, 0.002, b.span * 0.2, { skin: true });
  } else for (const s of [-1, 1]) { const w = pivot(torso, s < 0 ? 'wingL' : 'wingR', s * 0.03, 0.03, 0); bx(w, 0.08, 0.005, 0.05, '#ffffff', s * 0.04, 0, 0.0, { skin: true, glow: true }); }
  return root;
}

function crawler(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const gl = glowing ? { glow: true } : {};
  const kind = b.kind;
  if (kind === 'penguin') {
    const t = pivot(root, 'torso', 0, 0.12, 0);
    bx(t, b.w, b.h, b.l, C.body, 0, b.h / 2, 0); bx(t, b.w * 0.8, b.h * 0.75, 0.05, C.belly, 0, b.h * 0.45, -b.l / 2 - 0.01);
    const h = pivot(t, 'head', 0, b.h, 0); bx(h, b.w * 0.8, b.w * 0.8, b.w * 0.8, C.body, 0, b.w * 0.4, 0); bx(h, 0.08, 0.05, 0.14, C.accent, 0, b.w * 0.35, -b.w * 0.5); bx(h, b.w * 0.82, 0.03, 0.03, '#fff', 0, b.w * 0.55, -b.w * 0.4);
    for (const s of [-1, 1]) { const f = pivot(t, s < 0 ? 'wingL' : 'wingR', s * b.w / 2, b.h * 0.8, 0); bx(f, 0.05, b.h * 0.5, b.l * 0.5, C.body, s * 0.03, -b.h * 0.22, 0); const lg = pivot(root, s < 0 ? 'legFL' : 'legFR', s * b.w * 0.25, 0.12, 0); bx(lg, 0.1, 0.1, 0.18, C.accent, 0, -0.06, -0.04); }
    root.userData.legH = 0.12;
  } else if (kind === 'frog') {
    const t = pivot(root, 'torso', 0, 0.08, 0);
    bx(t, b.w, b.h, b.l, C.body, 0, b.h / 2, 0); bx(t, b.w * 0.8, b.h * 0.3, b.l * 0.8, C.belly, 0, 0.02, 0);
    const h = pivot(t, 'head', 0, b.h * 0.6, -b.l * 0.45); bx(h, b.w * 0.8, b.h * 0.5, b.l * 0.4, C.body, 0, 0, -0.02);
    for (const s of [-1, 1]) { bx(h, 0.07, 0.07, 0.07, '#f4e8a0', s * b.w * 0.3, b.h * 0.35, 0); bx(h, 0.035, 0.035, 0.035, '#101010', s * b.w * 0.3, b.h * 0.37, -0.03); }
    for (const [r, x, z, sz] of [['legFL', -1, -0.3, 0.06], ['legFR', 1, -0.3, 0.06], ['legBL', -1, 0.35, 0.1], ['legBR', 1, 0.35, 0.1]]) { const lg = pivot(root, r, x * b.w * 0.5, 0.1, z * b.l); bx(lg, sz, 0.1, sz * 2.2, C.body, 0, -0.04, 0); }
    bx(t, b.w * 0.7, 0.02, 0.03, C.accent, 0, b.h * 0.95, -b.l * 0.1);
    root.userData.legH = 0.08;
  } else if (kind === 'crab') {
    const t = pivot(root, 'torso', 0, 0.06, 0);
    bx(t, b.w, b.h, b.l * 0.8, C.body, 0, b.h / 2, 0);
    for (const s of [-1, 1]) {
      bx(t, 0.03, 0.08, 0.03, C.accent, s * b.w * 0.3, b.h + 0.04, -b.l * 0.3); bx(t, 0.04, 0.04, 0.04, '#101010', s * b.w * 0.3, b.h + 0.09, -b.l * 0.3);
      const claw = pivot(t, 'trunk', s * b.w / 2, b.h * 0.6, -b.l * 0.35); bx(claw, 0.09, 0.07, 0.18, C.body, s * 0.05, 0, -0.1); bx(claw, 0.05, 0.05, 0.06, C.belly, s * 0.05, 0, -0.22);
      for (let i = 0; i < 3; i++) { const lg = pivot(root, (i + s) % 2 ? 'legFL' : 'legFR', s * b.w * 0.5, 0.08, (i - 1) * b.l * 0.22); bx(lg, 0.16, 0.025, 0.025, C.belly, s * 0.08, -0.03, 0, { rz: s * -0.3 }); }
    }
    root.userData.legH = 0.06;
  } else if (kind === 'turtle') {
    const t = pivot(root, 'torso', 0, 0.12, 0);
    bx(t, b.w, b.h * 0.5, b.l, C.accent, 0, b.h * 0.25, 0); bx(t, b.w * 0.8, b.h * 0.4, b.l * 0.8, C.body, 0, b.h * 0.6, 0); bx(t, b.w * 0.5, b.h * 0.2, b.l * 0.5, C.body, 0, b.h * 0.9, 0);
    bx(t, b.w * 0.85, b.h * 0.2, b.l * 0.9, C.belly, 0, 0.02, 0);
    const h = pivot(t, 'head', 0, b.h * 0.3, -b.l / 2); bx(h, b.w * 0.25, b.w * 0.22, b.w * 0.3, C.body, 0, 0, -0.1); bx(h, 0.03, 0.03, 0.03, '#101010', b.w * 0.12, 0.04, -0.18); bx(h, 0.03, 0.03, 0.03, '#101010', -b.w * 0.12, 0.04, -0.18);
    for (const [r, x, z] of [['legFL', -1, -0.25], ['legFR', 1, -0.25], ['legBL', -1, 0.28], ['legBR', 1, 0.28]]) { const lg = pivot(root, r, x * b.w * 0.5, 0.14, z * b.l); bx(lg, b.w * 0.34, 0.05, b.l * 0.2, C.body, x * b.w * 0.15, 0, 0); }
    root.userData.legH = 0.1;
  } else if (kind === 'scorpion') {
    const t = pivot(root, 'torso', 0, 0.08, 0);
    bx(t, b.w, b.h, b.l, C.body, 0, b.h / 2, 0);
    const tail = pivot(t, 'tail', 0, b.h, b.l * 0.45);
    bx(tail, 0.06, 0.06, 0.2, C.body, 0, 0.04, 0.1); bx(tail, 0.06, 0.2, 0.06, C.body, 0, 0.14, 0.22); bx(tail, 0.06, 0.06, 0.2, C.body, 0, 0.26, 0.12); bx(tail, 0.04, 0.04, 0.08, C.accent, 0, 0.22, 0.03);
    for (const s of [-1, 1]) { const cl = pivot(t, 'trunk', s * b.w / 2, b.h * 0.5, -b.l * 0.5); bx(cl, 0.1, 0.06, 0.16, C.body, s * 0.05, 0, -0.08); bx(cl, 0.04, 0.05, 0.1, C.accent, s * 0.05, 0, -0.2); }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const lg = pivot(root, (i + s) % 2 ? 'legFL' : 'legFR', s * b.w * 0.5, 0.08, (i - 1.5) * b.l * 0.2); bx(lg, 0.14, 0.02, 0.02, C.accent, s * 0.07, -0.03, 0, { rz: s * -0.4 }); }
    root.userData.legH = 0.06;
  } else {                                                   // sporeling: a walking mushroom
    const t = pivot(root, 'torso', 0, 0.16, 0);
    bx(t, b.w * 0.55, b.h * 0.55, b.l * 0.55, C.body, 0, b.h * 0.27, 0);
    bx(t, b.w * 1.3, b.h * 0.18, b.l * 1.3, C.accent, 0, b.h * 0.62, 0, gl); bx(t, b.w * 0.9, b.h * 0.18, b.l * 0.9, C.accent, 0, b.h * 0.78, 0, gl);
    const h = pivot(t, 'head', 0, b.h * 0.3, 0);
    for (const s of [-1, 1]) bx(h, 0.05, 0.07, 0.03, '#101010', s * b.w * 0.15, 0, -b.l * 0.29);
    for (const [r, x] of [['legFL', -1], ['legFR', 1]]) { const lg = pivot(root, r, x * b.w * 0.18, 0.16, 0); bx(lg, 0.08, 0.16, 0.08, C.belly, 0, -0.08, 0); }
    root.userData.legH = 0.16;
  }
  return root;
}

function serpent(sp, B) {
  const { bx, pivot, glowing } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const gl = glowing ? { glow: true } : {};
  const n = b.segs, step = b.l / n, lift = sp.legs ? (sp.bulky ? 0.25 : 0.1) : b.t / 2;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), th = b.t * (sp.legs ? (1 - 0.55 * f) : (i === 0 ? 1.15 : 1 - 0.7 * f * f));
    const seg = pivot(root, 'seg', 0, lift + th / 2, -b.l / 2 + i * step, i);
    bx(seg, th, th * 0.85, step * 1.15, i % 2 ? C.body : C.body, 0, 0, 0);
    bx(seg, th * 0.96, th * 0.3, step * 1.1, C.belly, 0, -th * 0.28, 0);
    if (i % 2 === 0 && i > 0 && i < n - 1) bx(seg, th * 0.5, 0.03, step * 0.8, C.accent, 0, th * 0.44, 0, gl);
    if (i === 0) { for (const s of [-1, 1]) bx(seg, 0.035, 0.035, 0.035, '#101010', s * th * 0.4, th * 0.25, -step * 0.4); if (sp.legs) bx(seg, th * 0.6, th * 0.5, step * 0.8, C.body, 0, -th * 0.05, -step * 0.9); }
  }
  if (sp.legs) for (const [r, x, f] of [['legFL', -1, 0.2], ['legFR', 1, 0.2], ['legBL', -1, 0.7], ['legBR', 1, 0.7]]) {
    const lg = pivot(root, r, x * b.t * 0.5, lift, -b.l / 2 + b.l * f);
    bx(lg, 0.06, lift, 0.06, C.body, x * 0.03, -lift / 2, 0, { rz: x * 0.3 });
  }
  root.userData.legH = 0;
  return root;
}

function jelly(sp, B) {
  const { bx, pivot } = B, b = sp.build, C = sp.colors, root = new THREE.Group();
  const bell = pivot(root, 'torso', 0, 0, 0);
  const g = { glow: true, skin: true };
  bx(bell, b.r * 1.3, b.r * 0.55, b.r * 1.3, C.body, 0, b.r * 0.3, 0, g); bx(bell, b.r * 0.9, b.r * 0.4, b.r * 0.9, C.belly, 0, b.r * 0.7, 0, g); bx(bell, b.r * 1.4, 0.06, b.r * 1.4, C.accent, 0, 0, 0, g);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, t = pivot(bell, 'tent', Math.cos(a) * b.r * 0.4, 0, Math.sin(a) * b.r * 0.4, i); bx(t, 0.04, b.r * 1.3, 0.04, C.belly, 0, -b.r * 0.65, 0, g); }
  return root;
}

const PLANS = { quad, bird, fish, insect, crawler, serpent, jelly };

// ---------------------------------------------------------------------------------------------
// Merging: each pivot's direct boxes become one mesh (per material), so animals stay cheap.
// ---------------------------------------------------------------------------------------------

function mergeInto(group, meshes) {
  const byMat = new Map();
  for (const m of meshes) { const k = m.material; if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(m); }
  for (const [mat, list] of byMat) {
    const pos = [], col = [], idx = []; let base = 0;
    for (const m of list) {
      m.updateMatrix();
      const g = m.geometry.clone().applyMatrix4(m.matrix);
      pos.push(...g.attributes.position.array); col.push(...g.attributes.color.array);
      for (const i of g.index.array) idx.push(i + base);
      base += g.attributes.position.count; g.dispose(); m.geometry.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const out = new THREE.Mesh(geo, mat); out.matrixAutoUpdate = false; out.frustumCulled = true;
    group.add(out);
  }
  for (const m of meshes) group.remove(m);
}

function consolidate(g) {
  const meshes = g.children.filter((c) => c.isMesh);
  if (meshes.length) mergeInto(g, meshes);
  for (const c of g.children) if (c.isGroup) consolidate(c);
}

/** One mesh with every box in its rest pose (used for far-away animals). */
function liteOf(src) {
  src.updateMatrixWorld(true);
  const parts = [];
  src.traverse((o) => { if (o.isMesh) parts.push(o); });
  const byMat = new Map();
  for (const m of parts) { if (!byMat.has(m.material)) byMat.set(m.material, []); byMat.get(m.material).push(m); }
  const g = new THREE.Group();
  for (const [mat, list] of byMat) {
    const pos = [], col = [], idx = []; let base = 0;
    for (const m of list) {
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      pos.push(...geo.attributes.position.array); col.push(...geo.attributes.color.array);
      for (const i of geo.index.array) idx.push(i + base);
      base += geo.attributes.position.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    g.add(new THREE.Mesh(geo, mat));
  }
  return g;
}

const templates = new Map();
function template(sp) {
  let t = templates.get(sp.id);
  if (t) return t;
  const B = makeBuilder(sp);
  const full = (PLANS[sp.arch] ?? quad)(sp, B);
  const lite = liteOf(full);                 // measure the rest pose before merging
  consolidate(full);
  const box = new THREE.Box3().setFromObject(lite);
  const sz = box.getSize(new THREE.Vector3());
  t = { full, lite, radius: Math.max(sz.x, sz.y, sz.z) * 0.5 * (sp.size ?? 1) };
  templates.set(sp.id, t);
  return t;
}

// ---------------------------------------------------------------------------------------------
// Instances and posing
// ---------------------------------------------------------------------------------------------

export function buildAnimal(sp) {
  const t = template(sp);
  const root = new THREE.Group();
  const body = t.full.clone(true);
  const lite = t.lite.clone(true);
  root.add(body, lite);
  root.scale.setScalar(sp.size ?? 1);
  const rig = { seg: [], tent: [] };
  body.traverse((o) => { const r = o.userData?.role; if (!r) return; if (r === 'seg' || r === 'tent') rig[r][o.userData.i] = o; else rig[r] = o; });
  const rest = rig.seg.map((s) => s.position.y);
  const inst = { group: root, rig, lite, body, radius: t.radius, legH: t.full.userData.legH ?? 0, lodLite: null,
    setLite(v) { if (inst.lodLite === v) return; inst.lodLite = v; lite.visible = v; body.visible = !v; } };
  inst.setLite(false);
  root.rotation.order = 'YXZ';

  inst.pose = (a) => {
    const m = a.anim, sp2 = a.sp, r = rig, S = Math.sin;
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(a.pitch * (sp2.arch === 'fish' || sp2.fly ? 0.9 : 0.35), a.yaw, a.bank * 0.7);
    if (inst.lodLite) return;
    const sleep = m.sleep, amp = m.amp;
    if (r.torso && sp2.arch !== 'fish' && sp2.arch !== 'insect' && sp2.arch !== 'jelly' && sp2.arch !== 'serpent') {
      const down = inst.legH * 0.65 * sleep;
      const hop = sp2.hop ? Math.abs(S(m.walk * 1.5)) * 0.35 * amp : 0;
      r.torso.position.y = inst.legH - down + hop;
      r.torso.rotation.x = a.state === 'defend' || a.state === 'attack' ? -0.15 * m.lunge : (sp2.hop ? -0.25 * amp * S(m.walk * 1.5) : 0);
    }
    switch (sp2.arch) {
      case 'quad': case 'crawler': {
        const sw = S(m.walk) * 0.7 * amp, sw2 = S(m.walk + Math.PI) * 0.7 * amp, leg = 1 - 0.65 * sleep;
        for (const [k, v] of [['legFL', sw], ['legBR', sw], ['legFR', sw2], ['legBL', sw2]]) if (r[k]) { r[k].rotation.x = sp2.hop ? (k.startsWith('legB') ? -1 : 1) * Math.abs(S(m.walk * 1.5)) * 0.8 * amp : v; r[k].scale.y = leg; }
        if (r.head) { r.head.rotation.x = -m.head * 0.95 + S(m.tailPhase * 0.7) * 0.04 + m.lunge * -0.25; r.head.rotation.y = a.state === 'investigate' || a.state === 'defend' ? 0 : S(m.tailPhase * 0.4) * 0.12; }
        if (r.tail) { r.tail.rotation.y = S(m.tailPhase * 2.2) * (0.25 + amp * 0.3); r.tail.rotation.x = 0.15 + sleep * 0.4; }
        if (r.trunk) r.trunk.rotation.x = S(m.tailPhase * 0.9) * 0.3 - m.head * 0.5;
        if (r.wingL && r.wingR) { const f = S(m.walk) * amp * 0.35; r.wingL.rotation.z = -0.3 - f; r.wingR.rotation.z = 0.3 + f; }   // penguin flippers
        break;
      }
      case 'bird': {
        const f = S(m.flap) * m.flapAmp, fold = 1 - Math.min(1, m.flapAmp * 1.5);
        const glideBase = sp2.fly === 'soar' ? 0.12 : 0;
        if (r.wingL) { r.wingL.rotation.z = -(f * 0.95 + glideBase) - fold * 1.25; r.wingR.rotation.z = (f * 0.95 + glideBase) + fold * 1.25; }
        if (r.head) { r.head.rotation.x = -m.head * 1.1; r.head.rotation.y = S(m.tailPhase * 0.5) * 0.25 * (1 - m.flapAmp); }
        if (r.tail) r.tail.rotation.x = -0.1 + S(m.flap * 0.5) * 0.05 * m.flapAmp;
        const sw = S(m.walk * 1.6) * 0.8 * amp * (1 - m.flapAmp);
        if (r.legFL) { r.legFL.rotation.x = sw; r.legFR.rotation.x = -sw; if (m.flapAmp > 0.5) { r.legFL.rotation.x = r.legFR.rotation.x = 0.9; } }
        if (r.torso && inst.legH) r.torso.position.y = inst.legH + Math.abs(S(m.walk * 1.6)) * 0.03 * amp - inst.legH * 0.5 * sleep;
        break;
      }
      case 'fish': {
        const w = S(m.walk * 1.4);
        if (r.fin) { const k = w * (0.35 + 0.3 * Math.min(1, a.speed / 2)); if (sp2.build.dolphin) r.fin.rotation.x = k * 0.8; else r.fin.rotation.y = k; }
        if (r.torso) r.torso.rotation.y = -w * 0.06 * Math.min(1, a.speed);
        if (r.head) r.head.rotation.y = w * 0.08;
        break;
      }
      case 'insect': {
        const f = S(m.flap) * 1.0;
        if (r.wingL) { r.wingL.rotation.z = -f * 0.9; r.wingR.rotation.z = f * 0.9; }
        break;
      }
      case 'serpent': {
        const n = r.seg.length;
        for (let i = 0; i < n; i++) { const s = r.seg[i]; s.position.x = S(m.walk * 1.2 - i * 0.7) * 0.12 * (0.3 + amp) * (sp2.legs ? 0.5 : 1); s.position.y = rest[i] - sleep * 0.04; s.rotation.y = Math.cos(m.walk * 1.2 - i * 0.7) * 0.25 * amp; }
        const sw = S(m.walk * 1.2) * 0.6 * amp;
        for (const [k, v] of [['legFL', sw], ['legBR', sw], ['legFR', -sw], ['legBL', -sw]]) if (r[k]) r[k].rotation.x = v;
        break;
      }
      case 'jelly': {
        const p = S(m.walk * 0.9);
        if (r.torso) { r.torso.scale.set(1 - p * 0.08, 1 + p * 0.16, 1 - p * 0.08); }
        r.tent.forEach((t, i) => { t.rotation.x = S(m.walk * 0.9 + i) * 0.2; t.rotation.z = Math.cos(m.walk * 0.9 + i * 1.3) * 0.2; });
        break;
      }
      default: break;
    }
  };
  return inst;
}

export function disposeTemplates() { templates.clear(); }
