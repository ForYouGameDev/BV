/**
 * REWORLD voxel characters: box parts on pivots (a small skeleton), one shared atlas material per skin, one
 * shared BufferGeometry per part type. Small voxel details (hair layers, spikes, scarf, flowers, ribbon) are
 * merged into the part they follow, so a character is ~10 draw calls, never hundreds of tiny cubes.
 *
 * The model faces -z (same as the player at yaw 0), so `root.rotation.y = player.yaw` just works.
 * Unit: 1 texel = U metres (character is 32 texels = 1.8 m).
 */
import * as THREE from 'three';
import { ATLAS_W, ATLAS_H, PARTS, faceRects, paintSkin, swatchUV, SWATCH, HAIR, SKIN_TONES } from './skins.js';

export const U = 1.8 / 32;
export const SKIN_OPTIONS = { kinds: ['male', 'female'], hair: Object.keys(HAIR), skin: Object.keys(SKIN_TONES) };

const FACES = [
  // name, outward normal, corners [bl, br, tr, tl] as (sx, sy, sz) signs seen from outside
  ['front', [0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
  ['back', [0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  ['right', [1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
  ['left', [-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  ['top', [0, 1, 0], [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]]],
  ['bottom', [0, -1, 0], [[1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]]],
];

/** Append one box to a plain geometry buffer. size in texels, centre in texels; rects maps face -> [x,y,w,h] texels, or `swatch` colours the whole box. */
function addBox(buf, size, centre, rects, swatch, inflate = 0) {
  const [w, h, d] = size.map((v) => v / 2 + inflate);
  for (const [name, n, corners] of FACES) {
    const base = buf.pos.length / 3;
    let uv;
    if (swatch) { const [u, v] = swatchUV(swatch); uv = [[u, v], [u, v], [u, v], [u, v]]; }
    else {
      const [x, y, rw, rh] = rects[name], e = 0.02;      // inset a hair so nearest sampling never reads the next face
      const u0 = (x + e) / ATLAS_W, u1 = (x + rw - e) / ATLAS_W, v0 = 1 - (y + rh - e) / ATLAS_H, v1 = 1 - (y + e) / ATLAS_H;
      uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    }
    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      buf.pos.push((centre[0] + c[0] * w) * U, (centre[1] + c[1] * h) * U, (centre[2] + c[2] * d) * U);
      buf.nor.push(n[0], n[1], n[2]); buf.uv.push(uv[i][0], uv[i][1]);
    }
    // winding: make triangle (0,1,2) face along the outward normal
    const p = (i) => buf.pos.slice((base + i) * 3, (base + i) * 3 + 3);
    const a = p(0), b = p(1), c = p(2);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const dot = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (dot > 0) buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else buf.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
}

const newBuf = () => ({ pos: [], nor: [], uv: [], idx: [] });
function toGeometry(buf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setIndex(buf.idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Box of a named part hanging from its pivot (pivot at the top centre unless `up`: pivot at the bottom). */
function partBox(buf, part, offset = [0, 0, 0], inflate = 0, up = false) {
  const size = PARTS[part].size;
  addBox(buf, size, [offset[0], up ? size[1] / 2 + offset[1] : -size[1] / 2 + offset[1], offset[2]], faceRects(part), null, inflate);
}

/** Small details per kind. Everything here is merged into its parent part's geometry. */
function detailsFor(kind, part, buf) {
  const S = (size, centre, sw) => addBox(buf, size, centre, null, sw);
  if (part === 'head') {                                  // head centre is at y = +4 above the pivot (pivot = neck)
    if (kind === 'male') {
      // brown spiky hair: a hair cap layer on the top/back plus a few spikes
      S([8.6, 1.6, 8.6], [0, 8.4, 0], 'brown'); S([8.6, 4, 1.4], [0, 6, 4.1], 'brown');
      for (const [x, z, h] of [[-2.6, -1, 2.4], [0, -2.4, 3], [2.6, -1, 2.4], [-1.2, 1.6, 3.2], [1.4, 2, 2.6], [0, 4.2, 2]]) S([1.8, h, 1.8], [x, 9.2 + h / 2 - 0.4, z], x > 0 ? 'hairLight' : 'brown');
      S([1.2, 2.6, 1.2], [-4.4, 5.6, -3.2], 'brown'); S([1.2, 2.6, 1.2], [4.4, 5.6, -3.2], 'brown');   // sideburns
    } else {
      S([8.8, 1.6, 8.8], [0, 8.4, 0], 'brown'); S([9, 7, 1.6], [0, 4.5, 4.2], 'brown');                // cap + long back hair
      S([1.6, 5, 5.2], [-4.6, 5, 1.2], 'brown'); S([1.6, 5, 5.2], [4.6, 5, 1.2], 'brown');             // side locks
      S([2.2, 2.6, 1.4], [-3.6, 6.6, -4.3], 'brown'); S([2.2, 2.6, 1.4], [3.6, 6.6, -4.3], 'brown');   // front bangs framing the face
      for (const [x, y, z] of [[-5.5, 7.6, 0.4], [5.5, 8, -1.2], [-3.6, 9.4, 2.4], [3.2, 9.5, 0.4]]) { S([1.8, 1.8, 1.8], [x, y, z], 'pinkLight'); S([0.9, 0.9, 0.9], [x, y, z + (z < 0 ? -1.1 : 1.1)], 'rose'); }   // cherry blossoms
      S([1.2, 5, 1.2], [3.4, 1.6, 5.4], 'pink'); S([2, 1.2, 2], [3.4, 4.6, 5.4], 'rose');              // hair ribbon
    }
  } else if (part === 'body') {                            // body centre is 6 below the shoulder pivot
    if (kind === 'male') {
      S([9, 1.6, 5], [0, -0.8, 0], 'red');                                  // scarf ring
      S([1.8, 6, 1], [-2.6, -4, -2.7], 'red'); S([1.8, 3, 1], [-2.6, -9, -2.9], 'red');   // scarf tail on the front
      S([2.2, 2.2, 0.6], [0, -5.2, -2.35], 'blue');                          // blue chest gem
    } else {
      S([8.6, 1, 4.6], [0, -7.8, 0], 'plum');                                // corset
      S([3, 1.6, 1], [0, -2.5, -2.4], 'pink'); S([1.2, 1.2, 1.2], [0, -2.5, -2.6], 'rose');  // bow
    }
  }
}

const geoCache = new Map();
function geometryFor(kind, part) {
  const key = `${kind}:${part}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const buf = newBuf();
  switch (part) {
    case 'head': partBox(buf, 'head', [0, 8, 0], 0, false); break;              // pivot = neck; head box spans 0..8 above it
    case 'body': partBox(buf, 'body'); break;                                    // pivot = shoulder line (top of torso)
    case 'armR': case 'armL': partBox(buf, part, [0, -0.0, 0]); break;
    case 'legR': case 'legL': partBox(buf, part); break;
    case 'cape': partBox(buf, 'cape'); break;
    case 'skirt': partBox(buf, 'skirt'); break;
  }
  // details are authored relative to the part's own origin; the head's box is centred 4 texels above the neck pivot, so shift detail centres
  const detail = newBuf();
  detailsFor(kind, part, detail);
  const geometry = toGeometry(mergeBufs(buf, detail, part === 'head' ? 0 : 0));
  geoCache.set(key, geometry);
  return geometry;
}
function mergeBufs(a, b) {
  const off = a.pos.length / 3;
  return { pos: a.pos.concat(b.pos), nor: a.nor.concat(b.nor), uv: a.uv.concat(b.uv), idx: a.idx.concat(b.idx.map((i) => i + off)) };
}

const matCache = new Map();
function materialFor(opts) {
  const key = `${opts.kind}|${opts.hair}|${opts.skin}`;
  let m = matCache.get(key);
  if (!m) {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!canvas) return null;
    canvas.width = ATLAS_W; canvas.height = ATLAS_H;
    const ctx = canvas.getContext('2d');
    paintSkin(ctx, opts);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
    m = { material: new THREE.MeshBasicMaterial({ map: tex }), texture: tex, refs: 0, key };
    matCache.set(key, m);
  }
  return m;
}

/** Pivot offsets (texels above the feet). Legs 12, body 12, head 8 => 32. */
const PIVOT = { legY: 12, shoulderY: 24, neckY: 24, armX: 6, legX: 2 };

export function createCharacter(opts = {}) {
  const o = { kind: opts.kind === 'female' ? 'female' : 'male', hair: opts.hair ?? 'brown', skin: opts.skin ?? 'light' };
  const entry = materialFor(o);
  const material = entry?.material ?? new THREE.MeshBasicMaterial({ color: 0xffffff });
  if (entry) entry.refs++;
  const root = new THREE.Group(); root.name = `character-${o.kind}`;
  const parts = {};
  const mk = (name, x, y, z, parent = root) => {
    const pivot = new THREE.Group(); pivot.position.set(x * U, y * U, z * U);
    const mesh = new THREE.Mesh(geometryFor(o.kind, name), material); mesh.frustumCulled = true; mesh.name = name;
    pivot.add(mesh); parent.add(pivot); parts[name] = pivot; return pivot;
  };
  const hips = new THREE.Group(); hips.position.y = PIVOT.legY * U; root.add(hips); parts.hips = hips;   // upper body hangs off this
  const torso = mk('body', 0, 0, 0, hips); torso.position.y = (PIVOT.shoulderY - PIVOT.legY) * U;      // torso pivot = shoulder line
  mk('head', 0, 0, 0, torso);                                                                         // head pivot = neck
  mk('armR', PIVOT.armX, 0, 0, torso);                                                                // right arm is +x (character faces -z)
  mk('armL', -PIVOT.armX, 0, 0, torso);
  mk('legR', PIVOT.legX, PIVOT.legY, 0, root);
  mk('legL', -PIVOT.legX, PIVOT.legY, 0, root);
  if (o.kind === 'male') { const cape = mk('cape', 0, -0.5, 2.6, torso); cape.rotation.x = -0.1; }
  else mk('skirt', 0, -10, 0, torso);

  // eyelids: two skin-coloured boxes that cover the eyes while blinking (hidden normally)
  const lids = new THREE.Group();
  { const b = newBuf(); for (const x of [2, -2]) addBox(b, [2.2, 2.2, 0.3], [x, 3, -4.3], null, 'skin');
    lids.add(new THREE.Mesh(toGeometry(b), material)); lids.visible = false; parts.head.add(lids); }
  parts.lids = lids;

  const st = { t: Math.random() * 10, phase: 0, blinkT: 2 + Math.random() * 3, blink: 0, lookYaw: 0, lookPitch: 0, lookTarget: [0, 0], lookWait: 1, swing: 0, sitBlend: 0, crouchBlend: 0, lod: 0, disposed: false };

  const api = {
    root, parts, options: o, state: st,
    /** Look at a world-space target (head only, clamped); pass null to idle-look around. */
    lookAt: null,
    /**
     * pose: { speed (m/s horizontal), onGround, crouching, flying, swimming, sitting, pitch (look pitch for the head), moving }
     */
    update(dt, pose = {}) {
      if (st.disposed || !root.visible) return;
      if (st.lod >= 2) return;                                       // far: frozen pose
      const step = st.lod === 1 ? Math.min(dt * 2, 0.1) : dt;       // mid distance: half rate, double step
      st.t += step;
      const speed = pose.speed ?? 0, moving = speed > 0.3 && pose.onGround !== false;
      const sprint = speed > 5.2;
      if (moving) st.phase += step * (3.2 + speed * 1.15);
      const amp = moving ? Math.min(1, speed / 4.3) * (sprint ? 1.25 : 1) * 0.85 : 0;
      st.swing += (amp - st.swing) * Math.min(1, step * 12);
      const sw = Math.sin(st.phase) * st.swing;
      const sit = pose.sitting ? 1 : 0, cr = pose.crouching ? 1 : 0;
      st.sitBlend += (sit - st.sitBlend) * Math.min(1, step * 6);
      st.crouchBlend += (cr - st.crouchBlend) * Math.min(1, step * 10);
      const breathe = Math.sin(st.t * 1.9) * 0.012, sb = st.sitBlend, cb = st.crouchBlend;

      // legs / arms
      let legR = sw * 0.95, legL = -sw * 0.95, armR = -sw * 0.85, armL = sw * 0.85;
      if (pose.flying || pose.swimming) { legR = Math.sin(st.t * 5) * 0.25 * (pose.swimming ? 1 : 0.2) + 0.15; legL = -legR + 0.3; armR = pose.swimming ? Math.sin(st.t * 4) * 0.9 + 1 : 0.15; armL = pose.swimming ? -Math.sin(st.t * 4) * 0.9 + 1 : 0.15; }
      else if (!pose.onGround && pose.onGround !== undefined) { legR = 0.5; legL = -0.4; armR = 0.9; armL = 0.9; }                     // jump / fall
      // idle fidgets
      armR += Math.sin(st.t * 1.7) * 0.03 * (1 - st.swing); armL -= Math.sin(st.t * 1.7 + 0.8) * 0.03 * (1 - st.swing);
      // sitting: thighs forward, shins down
      legR = legR * (1 - sb) + 1.5 * sb; legL = legL * (1 - sb) + 1.5 * sb;
      armR = armR * (1 - sb) + 0.45 * sb; armL = armL * (1 - sb) + 0.45 * sb;
      parts.legR.rotation.x = legR; parts.legL.rotation.x = legL; parts.armR.rotation.x = armR; parts.armL.rotation.x = armL;
      parts.armR.rotation.z = 0.04 + Math.sin(st.t * 1.3) * 0.015; parts.armL.rotation.z = -0.04 - Math.sin(st.t * 1.3) * 0.015;
      // torso: breathing, crouch lean, sit drop
      torso.scale.y = 1 + breathe;
      torso.rotation.x = -cb * 0.32; torso.position.y = (PIVOT.shoulderY - PIVOT.legY) * U - cb * 2.2 * U;
      hips.position.y = PIVOT.legY * U - sb * 10 * U;                                      // sitting lowers the whole upper body
      parts.legR.position.y = PIVOT.legY * U - sb * 10 * U; parts.legL.position.y = parts.legR.position.y;
      parts.legR.position.z = parts.legL.position.z = cb * 0.5 * U * -1;

      // head: idle look-around or explicit target, plus blink
      st.lookWait -= step;
      if (st.lookWait <= 0 && !pose.lookTarget) { st.lookTarget = [(Math.random() - 0.5) * 0.9, (Math.random() - 0.4) * 0.35]; st.lookWait = 1.5 + Math.random() * 3.5; }
      const tgt = pose.lookTarget ?? st.lookTarget ?? [0, 0];
      st.lookYaw += (tgt[0] - st.lookYaw) * Math.min(1, step * 3.2); st.lookPitch += ((pose.pitch ?? tgt[1]) - st.lookPitch) * Math.min(1, step * 3.2);
      parts.head.rotation.y = Math.max(-1.1, Math.min(1.1, st.lookYaw)); parts.head.rotation.x = Math.max(-0.9, Math.min(0.9, st.lookPitch)) + breathe * 2;
      st.blinkT -= step;
      if (st.blinkT <= 0) { st.blink = 0.12; st.blinkT = 2.2 + Math.random() * 3.8; }
      if (st.blink > 0) { st.blink -= step; lids.visible = true; if (st.blink <= 0) lids.visible = false; }

      // cape / skirt
      if (parts.cape) parts.cape.rotation.x = -(0.1 + st.swing * 0.55 + Math.sin(st.t * 3.1 + st.phase * 0.5) * 0.05 * (0.4 + st.swing) + (pose.flying ? 0.7 : 0) + sb * 0.55);
      if (parts.skirt) { parts.skirt.rotation.x = 0; parts.skirt.scale.set(1 + st.swing * 0.04 + sb * 0.06, 1 - sb * 0.25, 1 + st.swing * 0.04 + sb * 0.06); }
    },
    /** 0 = full, 1 = half-rate animation, 2 = frozen, 3 = hidden. */
    setLod(level) { st.lod = level; root.visible = level < 3; },
    lodFor(distance) { return distance > 90 ? 3 : distance > 48 ? 2 : distance > 22 ? 1 : 0; },
    setTint(r, g, b) { material.color.setRGB(r, g, b); },
    setVisible(v) { root.visible = v; },
    dispose() {
      if (st.disposed) return; st.disposed = true;
      root.removeFromParent();
      lids.children.forEach((m) => m.geometry.dispose());
      if (entry && --entry.refs <= 0) { entry.texture.dispose(); entry.material.dispose(); matCache.delete(entry.key); }
    },
  };
  return api;
}

/** Free shared caches (geometries are shared by every character of a kind). Call when no characters remain. */
export function disposeCharacterCaches() { for (const g of geoCache.values()) g.dispose(); geoCache.clear(); }
export const triangleCount = (character) => { let n = 0; character.root.traverse((o) => { if (o.isMesh && o.visible) n += o.geometry.index.count / 3; }); return n; };
export const drawCalls = (character) => { let n = 0; character.root.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; };
export { SWATCH };
