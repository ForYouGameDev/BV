/**
 * REWORLD voxel characters: ONE skinned mesh per character (= ONE draw call), one shared atlas material per skin.
 * All boxes from skins.js `design()` (body, hair layers, clothes, accessories, boots) are merged into a single
 * geometry; every vertex is rigidly bound to one bone, so limbs/head/skirt/hair still animate. Geometry is cached and
 * shared by all characters of a kind. Face shading is baked into vertex colours (cheap, no lights needed).
 */
import * as THREE from 'three';
import { ATLAS_W, ATLAS_H, SWATCH_KEYS, HAIR, SKIN_TONES, layout, paintAtlas } from './skins.js';

/** 1 voxel unit in metres (a character incl. the big head and hair is 34 units = 1.8 m). */
export const U = 1.8 / 34;
export const SKIN_OPTIONS = { kinds: ['male', 'female'], hair: Object.keys(HAIR), skin: Object.keys(SKIN_TONES) };
export const SWATCH = Object.fromEntries(SWATCH_KEYS.map((n, i) => [n, i]));

const BONES = ['hips', 'torso', 'head', 'armR', 'armL', 'legR', 'legL', 'lids', 'skirt', 'hairB'];
/** rest position of every bone in units (world, feet at y=0) and its parent. */
const REST = {
  hips: [[0, 10, 0], null], torso: [[0, 21, 0], 'hips'], head: [[0, 21, 0], 'torso'], armR: [[6, 21, 0], 'torso'], armL: [[-6, 21, 0], 'torso'],
  legR: [[2.1, 10, 0], null], legL: [[-2.1, 10, 0], null], lids: [[0, 24.5, -5.25], 'head'], skirt: [[0, 11, 0], 'torso'], hairB: [[0, 21, 0], 'torso'],
};
const LEG_Y = 10, SHOULDER_Y = 21, SIT_DROP = 8;

// face: [normal, origin(sign of hx,hy,hz), u axis, u length axis, v axis, v length axis], shade baked into vertex colour
const FACES = {
  front: { n: [0, 0, -1], o: [1, 1, -1], u: [-1, 0, 0], v: [0, -1, 0], lu: 0, lv: 1, shade: 0.92 },
  back: { n: [0, 0, 1], o: [-1, 1, 1], u: [1, 0, 0], v: [0, -1, 0], lu: 0, lv: 1, shade: 0.8 },
  right: { n: [1, 0, 0], o: [1, 1, 1], u: [0, 0, -1], v: [0, -1, 0], lu: 2, lv: 1, shade: 0.74 },
  left: { n: [-1, 0, 0], o: [-1, 1, -1], u: [0, 0, 1], v: [0, -1, 0], lu: 2, lv: 1, shade: 0.74 },
  top: { n: [0, 1, 0], o: [1, 1, 1], u: [-1, 0, 0], v: [0, 0, -1], lu: 0, lv: 2, shade: 1 },
  bottom: { n: [0, -1, 0], o: [1, -1, -1], u: [-1, 0, 0], v: [0, 0, 1], lu: 0, lv: 2, shade: 0.58 },
};

function buildGeometry(kind) {
  const L = layout(kind), pos = [], nor = [], uv = [], col = [], idx = [], si = [], sw = [];
  for (const b of L.boxes) {
    const half = b.size.map((v) => v / 2), bi = BONES.indexOf(b.bone);
    for (const [name, F] of Object.entries(FACES)) {
      const base = pos.length / 3;
      const O = [0, 1, 2].map((i) => b.pos[i] + F.o[i] * half[i]);
      const lu = half[F.lu] * 2, lv = half[F.lv] * 2;
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
      let tex;
      if (b.solid) { const [u, v] = L.swatch[b.solid]; tex = corners.map(() => [u, v]); }
      else {
        const [rx, ry, rw, rh] = L.rects[b.id][name], e = 0.02;
        tex = corners.map(([a, c]) => [(rx + e + a * (rw - 2 * e)) / ATLAS_W, 1 - (ry + e + c * (rh - 2 * e)) / ATLAS_H]);
      }
      for (let k = 0; k < 4; k++) {
        const [a, c] = corners[k];
        for (let i = 0; i < 3; i++) pos.push((O[i] + F.u[i] * lu * a + F.v[i] * lv * c) * U);
        nor.push(...F.n); uv.push(...tex[k]); col.push(F.shade, F.shade, F.shade); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0);
      }
      const cr = [F.u[1] * F.v[2] - F.u[2] * F.v[1], F.u[2] * F.v[0] - F.u[0] * F.v[2], F.u[0] * F.v[1] - F.u[1] * F.v[0]];
      if (cr[0] * F.n[0] + cr[1] * F.n[1] + cr[2] * F.n[2] > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
const geoCache = new Map();
const geometryFor = (kind) => { let g = geoCache.get(kind); if (!g) { g = buildGeometry(kind); geoCache.set(kind, g); } return g; };

const matCache = new Map();
function materialFor(opts) {
  const key = `${opts.kind}|${opts.hair}|${opts.skin}`;
  let m = matCache.get(key);
  if (!m) {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!canvas) return null;
    canvas.width = ATLAS_W; canvas.height = ATLAS_H;
    paintAtlas(canvas.getContext('2d'), opts);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
    m = { material: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true }), texture: tex, refs: 0, key };
    matCache.set(key, m);
  }
  return m;
}

export function createCharacter(opts = {}) {
  const o = { kind: opts.kind === 'female' ? 'female' : 'male', hair: opts.hair ?? 'brown', skin: opts.skin ?? 'light' };
  const female = o.kind === 'female';
  const entry = materialFor(o);
  const material = entry?.material ?? new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  if (entry) entry.refs++;
  const root = new THREE.Group(); root.name = `character-${o.kind}`;

  const parts = {};
  for (const n of BONES) { const b = new THREE.Bone(); b.name = n; parts[n] = b; }
  for (const n of BONES) {
    const [p, parent] = REST[n];
    const pp = parent ? REST[parent][0] : [0, 0, 0];
    parts[n].position.set((p[0] - pp[0]) * U, (p[1] - pp[1]) * U, (p[2] - pp[2]) * U);
    (parent ? parts[parent] : root).add(parts[n]);
  }
  const mesh = new THREE.SkinnedMesh(geometryFor(o.kind), material);
  mesh.name = `${o.kind}-body`; mesh.frustumCulled = false;
  root.add(mesh); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((n) => parts[n]));
  mesh.bind(skeleton);
  const { hips, torso, head, armR, armL, legR, legL, lids, skirt, hairB } = parts;
  lids.scale.y = 0; head.scale.setScalar(1.15);                  // big chibi head like the reference sheet

  const st = { t: Math.random() * 10, phase: 0, blinkT: 2 + Math.random() * 3, blink: 0, lookYaw: 0, lookPitch: 0, lookTarget: [0, 0], lookWait: 1, swing: 0, sitBlend: 0, crouchBlend: 0, lod: 0, disposed: false, swingT: 0, hurtT: 0, landT: 0, wasGround: true };
  const torsoY = (SHOULDER_Y - LEG_Y) * U;

  const api = {
    root, mesh, skeleton, parts, options: o, state: st,
    /**
     * pose: { speed (m/s horizontal), onGround, crouching, flying, swimming, sitting, pitch, lookTarget, fallSpeed }
     */
    update(dt, pose = {}) {
      if (st.disposed || !root.visible) return;
      if (st.lod >= 2) return;                                       // far: frozen pose
      const step = st.lod === 1 ? Math.min(dt * 2, 0.1) : dt;       // mid distance: half rate, double step
      st.t += step;
      const speed = pose.speed ?? 0, moving = speed > 0.3 && pose.onGround !== false;
      const sprint = speed > 5.2;
      if (moving) st.phase += step * (3.2 + speed * 1.15);
      const amp = moving ? Math.min(1, speed / 4.3) * (sprint ? 1.25 : 1) * (female ? 0.75 : 0.85) : 0;
      st.swing += (amp - st.swing) * Math.min(1, step * 12);
      const sw = Math.sin(st.phase) * st.swing;
      const sit = pose.sitting ? 1 : 0, cr = pose.crouching ? 1 : 0;
      st.sitBlend += (sit - st.sitBlend) * Math.min(1, step * 6);
      st.crouchBlend += (cr - st.crouchBlend) * Math.min(1, step * 10);
      const breathe = Math.sin(st.t * 1.9) * 0.014, sb = st.sitBlend, cb = st.crouchBlend;

      let rLegR = sw * 1.1, rLegL = -sw * 1.1, rArmR = -sw * 1.0, rArmL = sw * 1.0;
      if (pose.flying || pose.swimming) { rLegR = Math.sin(st.t * 5) * 0.25 * (pose.swimming ? 1 : 0.2) + 0.15; rLegL = -rLegR + 0.3; rArmR = pose.swimming ? Math.sin(st.t * 4) * 0.9 + 1 : 0.15; rArmL = pose.swimming ? -Math.sin(st.t * 4) * 0.9 + 1 : 0.15; }
      else if (!pose.onGround && pose.onGround !== undefined) { rLegR = 0.5; rLegL = -0.4; rArmR = 0.9; rArmL = 0.9; }                 // jump / fall
      rArmR += Math.sin(st.t * 1.7) * 0.03 * (1 - st.swing); rArmL -= Math.sin(st.t * 1.7 + 0.8) * 0.03 * (1 - st.swing);
      rLegR = rLegR * (1 - sb) + 1.5 * sb; rLegL = rLegL * (1 - sb) + 1.5 * sb;                                                      // sitting: thighs forward
      rArmR = rArmR * (1 - sb) + 0.45 * sb; rArmL = rArmL * (1 - sb) + 0.45 * sb;
      let twist = 0, recoil = 0, squash = 0;
      if (st.swingT > 0) { st.swingT -= step; const p = 1 - Math.max(0, st.swingT) / 0.28, a = Math.sin(p * Math.PI); rArmR = rArmR * (1 - a) + 2.0 * a; twist = 0.25 * a; }
      if (st.hurtT > 0) { st.hurtT -= step; const a = Math.sin((1 - Math.max(0, st.hurtT) / 0.4) * Math.PI); recoil = 0.45 * a; rArmR += 0.8 * a; rArmL += 0.8 * a; }
      if (pose.onGround !== undefined) { if (pose.onGround && !st.wasGround && (pose.fallSpeed ?? 0) < -7) st.landT = 0.26 + Math.min(0.12, -(pose.fallSpeed ?? 0) * 0.004); st.wasGround = pose.onGround; }
      if (st.landT > 0) { st.landT -= step; squash = 0.55 * Math.sin((1 - Math.max(0, st.landT) / 0.3) * Math.PI); }
      legR.rotation.x = rLegR; legL.rotation.x = rLegL; armR.rotation.x = rArmR; armL.rotation.x = rArmL;
      torso.rotation.y = twist;
      armR.rotation.z = 0.04 + Math.sin(st.t * 1.3) * 0.015; armL.rotation.z = -0.04 - Math.sin(st.t * 1.3) * 0.015;
      torso.scale.y = 1 + breathe;
      torso.rotation.x = -(cb + squash) * 0.32 + recoil - (speed > 5.2 ? 0.14 * st.swing : 0);
      torso.position.y = torsoY - (cb * 2 + squash * 3.4) * U;
      hips.position.y = (LEG_Y - sb * SIT_DROP) * U;                                          // sitting lowers the whole body
      legR.position.y = legL.position.y = hips.position.y; legR.position.z = legL.position.z = -cb * 0.4 * U;

      st.lookWait -= step;
      if (st.lookWait <= 0 && !pose.lookTarget) { st.lookTarget = [(Math.random() - 0.5) * 0.9, (Math.random() - 0.4) * 0.35]; st.lookWait = 1.5 + Math.random() * 3.5; }
      const tgt = pose.lookTarget ?? st.lookTarget ?? [0, 0];
      st.lookYaw += (tgt[0] - st.lookYaw) * Math.min(1, step * 3.2); st.lookPitch += ((pose.pitch ?? tgt[1]) - st.lookPitch) * Math.min(1, step * 3.2);
      head.rotation.y = Math.max(-1.1, Math.min(1.1, st.lookYaw)); head.rotation.x = Math.max(-0.9, Math.min(0.9, st.lookPitch)) + breathe * 2;
      st.blinkT -= step;
      if (st.blinkT <= 0) { st.blink = 0.12; st.blinkT = 2.2 + Math.random() * 3.8; }
      if (st.blink > 0) { st.blink -= step; lids.scale.y = 1; if (st.blink <= 0) lids.scale.y = 0; }

      if (female) {
        skirt.scale.set(1 + st.swing * 0.04 + sb * 0.06, 1 - sb * 0.2, 1 + st.swing * 0.04 + sb * 0.06);
        hairB.rotation.x = -(0.02 + st.swing * 0.22 + Math.sin(st.t * 2.4 + st.phase * 0.5) * 0.025 * (0.4 + st.swing) + (pose.flying ? 0.4 : 0) + sb * 0.12 + cb * 0.05);
      }
    },
    /** Right-arm swing used while breaking or placing a block. */
    swingArm() { st.swingT = 0.28; },
    /** Short recoil when the player takes damage. */
    hurt() { st.hurtT = 0.4; },
    /** 0 = full, 1 = half-rate animation, 2 = frozen, 3 = hidden. */
    setLod(level) { st.lod = level; root.visible = level < 3; },
    lodFor(distance) { return distance > 90 ? 3 : distance > 48 ? 2 : distance > 22 ? 1 : 0; },
    setTint(r, g, b) { material.color.setRGB(r, g, b); },
    setVisible(v) { root.visible = v; },
    dispose() {
      if (st.disposed) return; st.disposed = true;
      root.removeFromParent(); skeleton.dispose();
      if (entry && --entry.refs <= 0) { entry.texture.dispose(); entry.material.dispose(); matCache.delete(entry.key); }
    },
  };
  return api;
}

/** Free shared caches (geometries are shared by every character of a kind). Call when no characters remain. */
export function disposeCharacterCaches() { for (const g of geoCache.values()) g.dispose(); geoCache.clear(); }
export const triangleCount = (character) => { let n = 0; character.root.traverse((o) => { if (o.isMesh && o.visible) n += o.geometry.index.count / 3; }); return n; };
export const drawCalls = (character) => { let n = 0; character.root.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; };
