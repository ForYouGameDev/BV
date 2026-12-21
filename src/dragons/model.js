/** Procedural voxel-style dragon model: torso, neck chain, head, tail chain, four legs, two articulated wings. */
import * as THREE from 'three';

const FACE = [0.8, 0.8, 1.0, 0.6, 0.9, 0.9];   // +x -x +y -y +z -z shading, as in the world mesher

function shade(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    const s = Math.abs(ny) > 0.5 ? (ny > 0 ? FACE[2] : FACE[3]) : Math.abs(nx) > 0.5 ? FACE[0] : FACE[4];
    col[i * 3] = c.r * s; col[i * 3 + 1] = c.g * s; col[i * 3 + 2] = c.b * s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function flat(points, tris, hex) {
  const pos = [], col = [], c = new THREE.Color(hex);
  for (const [a, b, d, k = 1] of tris) for (const i of [a, b, d]) { pos.push(...points[i]); col.push(c.r * k, c.g * k, c.b * k); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export function buildDragon(def) {
  const { colors: C, shape: S } = def;
  const root = new THREE.Group();
  const model = new THREE.Group();            // scaled body
  model.scale.setScalar(def.scale);
  root.add(model);

  const solid = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });                 // eyes and embers ignore night tint
  const skin = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const geos = [];
  const bx = (parent, w, h, d, hex, x = 0, y = 0, z = 0, mat = solid) => {
    const g = shade(new THREE.BoxGeometry(w, h, d), hex); geos.push(g);
    const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); parent.add(m); return m;
  };
  const pv = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const mesh = (parent, geo, mat) => { geos.push(geo); const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };

  // Torso (forward is -z)
  bx(model, 1.5, 1.35, 1.9, C.body, 0, 0, -0.7);
  bx(model, 1.05, 0.22, 1.7, C.belly, 0, -0.66, -0.7);
  bx(model, 1.3, 1.2, 1.5, C.body, 0, -0.03, 0.95);
  bx(model, 0.9, 0.2, 1.4, C.belly, 0, -0.62, 0.95);
  // Back ridge, by species
  for (let i = 0; i < 6; i++) {
    const z = -1.35 + i * 0.55, k = 1 - i * 0.08;
    if (S.spines === 'spikes') bx(model, 0.2, 0.34 * k, 0.28, C.horn, 0, 0.84, z);
    else if (S.spines === 'crystal') { const m = bx(model, 0.26, 0.85 * k, 0.26, C.glow, 0, 0.95, z, glow); m.rotation.z = (i % 2 ? 1 : -1) * 0.28; }
    else if (S.spines === 'fins') bx(model, 0.08, 0.62 * k, 0.5, C.membrane, 0, 0.95, z);
    else if (S.spines === 'leaves') { const m = bx(model, 0.7, 0.1, 0.42, C.membrane, 0, 0.82, z); m.rotation.z = (i % 2 ? 1 : -1) * 0.5; }
    else bx(model, 0.7, 0.18, 0.4, C.horn, 0, 0.78, z);                 // plates
  }

  // Neck chain
  const neck = [];
  let at = pv(model, 0, 0.25, -1.6);
  const segs = 4, segLen = 0.62 * S.neck;
  for (let i = 0; i < segs; i++) {
    const w = 0.78 - i * 0.07;
    const p = pv(at, 0, 0, i === 0 ? 0 : -segLen);
    p.rotation.x = i < 2 ? 0.26 : -0.2;
    bx(p, w, w, segLen + 0.12, C.body, 0, 0, -segLen / 2);
    bx(p, w * 0.7, 0.14, segLen, C.belly, 0, -w / 2, -segLen / 2);
    neck.push(p); at = p;
  }
  const head = pv(at, 0, 0, -segLen);
  const hs = S.snoutW;
  bx(head, 0.95, 0.8, 1.05, C.body, 0, 0, -0.45);
  bx(head, 0.62 * hs, 0.45, 0.85 * S.snoutL, C.body, 0, -0.13, -0.95 - 0.42 * S.snoutL + 0.4);
  const jaw = pv(head, 0, -0.3, -0.6);
  bx(jaw, 0.55 * hs, 0.17, 0.95 * S.snoutL, C.belly, 0, 0, -0.45 * S.snoutL);
  bx(jaw, 0.5 * hs, 0.06, 0.7 * S.snoutL, C.horn, 0, 0.1, -0.42 * S.snoutL);       // teeth row
  for (const sx of [-1, 1]) {
    bx(head, 0.16, 0.18, 0.24, C.eye, sx * 0.5, 0.14, -0.4, glow);
    bx(head, 0.09, 0.09, 0.09, C.glow, sx * 0.14, -0.04, -1.38 - 0.42 * (S.snoutL - 1), glow);
  }
  const horn = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = bx(head, w, h, d, C.horn, x, y, z); m.rotation.set(rx, ry, rz); return m; };
  for (const sx of [-1, 1]) {
    if (S.horns === 'crown') { horn(0.14, 0.14, 0.75, sx * 0.3, 0.55, 0.1, -0.5); horn(0.12, 0.12, 0.5, sx * 0.5, 0.35, 0.05, -0.25, sx * -0.4); }
    else if (S.horns === 'swept') horn(0.1, 0.1, 1.45, sx * 0.34, 0.38, 0.35, -0.12, sx * 0.1);
    else if (S.horns === 'antler') { horn(0.15, 0.85, 0.15, sx * 0.3, 0.75, -0.05, 0, 0, sx * -0.3); horn(0.12, 0.45, 0.12, sx * 0.55, 0.85, -0.05, 0, 0, sx * -0.9); horn(0.12, 0.4, 0.12, sx * 0.22, 1.0, -0.05, 0.3); }
    else if (S.horns === 'ram') { horn(0.34, 0.34, 0.5, sx * 0.62, 0.2, 0.05, 0, sx * -0.4); horn(0.26, 0.26, 0.45, sx * 0.85, 0.12, -0.2, 0, sx * -1.0); horn(0.12, 0.45, 0.12, sx * 0.3, 0.6, 0.0); }
    else if (S.horns === 'spire') horn(0.13, 0.5, 0.13, sx * 0.38, 0.6, 0.05, 0.2, 0, sx * -0.35);
  }
  if (S.horns === 'spire') horn(0.18, 0.18, 1.1, 0, 0.5, -1.0, 0.18);
  if (S.frill) for (const [x, r] of [[-0.7, 0.7], [0, 0], [0.7, -0.7]]) { const m = bx(head, 0.1, 1.1, 0.6, C.membrane, x, 0.3, 0.35); m.rotation.z = r; }

  // Tail chain
  const tail = [];
  let tp = pv(model, 0, 0.1, 1.65);
  const tailN = 9, tl = 0.8;
  for (let i = 0; i < tailN; i++) {
    const w = Math.max(0.2, 0.95 * (1 - i / tailN * 0.8));
    const p = pv(tp, 0, 0, i === 0 ? 0 : tl);
    bx(p, w, w * 0.9, tl + 0.05, C.body, 0, 0, tl / 2);
    if (i % 2 === 0 && i < tailN - 1) bx(p, w * 0.3, 0.2 + w * 0.3, 0.2, S.spines === 'crystal' ? C.glow : C.horn, 0, w * 0.5, tl / 2, S.spines === 'crystal' ? glow : solid);
    tail.push(p); tp = p;
  }
  const tip = pv(tp, 0, 0, tl);
  if (S.tail === 'flame') { bx(tip, 0.5, 0.5, 0.6, C.glow, 0, 0, 0.3, glow); bx(tip, 0.3, 0.65, 0.4, C.eye, 0, 0.1, 0.55, glow); bx(tip, 0.16, 0.5, 0.25, C.membrane, 0, 0.3, 0.8, glow); }
  else if (S.tail === 'crystal') for (const [x, y, z, k] of [[0, 0, 0.4, 1], [0.25, 0.1, 0.5, 0.7], [-0.25, 0.1, 0.5, 0.7]]) { const m = bx(tip, 0.3 * k, 0.3 * k, 1 * k, C.glow, x, y, z, glow); m.rotation.y = x; }
  else if (S.tail === 'fork') for (const sx of [-1, 1]) { const m = bx(tip, 0.1, 0.12, 1.5, C.membrane, sx * 0.3, 0, 0.7); m.rotation.y = sx * 0.35; bx(tip, 0.1, 0.1, 0.4, C.glow, sx * 0.62, 0, 1.4, glow); }
  else if (S.tail === 'club') { bx(tip, 1.2, 1.0, 1.2, C.horn, 0, 0, 0.6); for (const [x, y] of [[0.65, 0], [-0.65, 0], [0, 0.55]]) bx(tip, 0.25, 0.25, 0.25, C.wing, x, y, 0.6); }
  else bx(tip, 1.6, 0.12, 1.0, C.membrane, 0, 0, 0.5);     // spade

  // Legs
  const legs = [];
  const leg = (x, z, big) => {
    const k = big ? 1.15 : 0.9;
    const hip = pv(model, x, -0.35, z);
    bx(hip, 0.45 * k, 0.95, 0.5 * k, C.body, 0, -0.42, 0);
    const knee = pv(hip, 0, -0.85, 0);
    bx(knee, 0.34 * k, 0.85, 0.34 * k, C.body, 0, -0.4, big ? 0.1 : 0);
    bx(knee, 0.5 * k, 0.16, 0.7 * k, C.horn, 0, -0.85, -0.18);
    legs.push({ hip, knee, side: Math.sign(x), front: !big });
  };
  leg(-0.8, -1.25, false); leg(0.8, -1.25, false); leg(-0.75, 1.1, true); leg(0.75, 1.1, true);

  // Wings
  const wing = def.shape.wing, L1 = 2.0 * wing, L2 = 2.7 * wing, chord = 2.1 * wing;
  const wings = [];
  for (const s of [-1, 1]) {
    const shoulder = pv(model, s * 0.7, 0.5, -0.95);
    bx(shoulder, L1, 0.28, 0.3, C.wing, s * L1 / 2, 0, 0);
    bx(shoulder, 0.5, 0.45, 0.5, C.body, 0, 0, 0);
    const innerPts = [[0, 0, 0], [s * L1, 0, 0], [s * L1 * 0.92, 0, chord * 0.85], [0, 0, chord]];
    mesh(shoulder, flat(innerPts, [[0, 1, 2, 1], [0, 2, 3, 0.92]], C.membrane), skin);
    const elbow = pv(shoulder, s * L1, 0, 0);
    bx(elbow, L2 * 0.96, 0.22, 0.24, C.wing, s * L2 / 2, 0, 0);
    bx(elbow, 0.18, 0.4, 0.18, C.horn, 0.0, 0.2, 0);                      // wing claw
    const lens = [L2, L2 * 1.0, L2 * 0.9, L2 * 0.72], angs = [0.02, 0.3, 0.6, 0.92];
    const tips = lens.map((l, i) => [s * Math.cos(angs[i]) * l, 0, Math.sin(angs[i]) * l]);
    const pts = [[0, 0, 0], ...tips], tris = [];
    tips.forEach((t, i) => { const bone = bx(elbow, lens[i], 0.12, 0.12, C.wing, s * Math.cos(angs[i]) * lens[i] / 2, 0, Math.sin(angs[i]) * lens[i] / 2); bone.rotation.y = -s * angs[i]; });
    for (let i = 0; i < tips.length - 1; i++) {
      const mid = pts.length; pts.push([(tips[i][0] + tips[i + 1][0]) * 0.46, 0, (tips[i][2] + tips[i + 1][2]) * 0.46 + 0.1 * wing]);
      tris.push([0, i + 1, mid, 1], [0, mid, i + 2, 0.94]);
    }
    const back = pts.length; pts.push([-s * L1 * 0.08, 0, chord * 0.85]);
    tris.push([0, tips.length, back, 0.9]);
    mesh(elbow, flat(pts, tris, C.membrane), skin);
    wings.push({ shoulder, elbow, s });
  }

  // Saddle and rider (hidden until needed)
  const saddle = pv(model, 0, 0.67, -0.1);
  bx(saddle, 1.0, 0.14, 1.1, 0x5a3a22, 0, 0.0, 0); bx(saddle, 1.06, 0.2, 0.14, 0x3b2615, 0, 0.05, -0.55); bx(saddle, 1.06, 0.2, 0.14, 0x3b2615, 0, 0.05, 0.55);
  const rider = pv(saddle, 0, 0.07, 0);
  for (const sx of [-1, 1]) { bx(rider, 0.26, 0.3, 0.62, 0x3b4a7a, sx * 0.28, 0.22, -0.2); bx(rider, 0.26, 0.5, 0.26, 0x3b4a7a, sx * 0.42, 0.0, -0.45); }
  bx(rider, 0.58, 0.72, 0.32, 0xc4552d, 0, 0.78, 0.0);
  bx(rider, 0.44, 0.44, 0.44, 0xe0b48a, 0, 1.38, 0);
  bx(rider, 0.48, 0.16, 0.48, 0x3a2a1c, 0, 1.64, 0.02);
  for (const sx of [-1, 1]) { const a = bx(rider, 0.2, 0.2, 0.66, 0xc4552d, sx * 0.4, 0.9, -0.3); a.rotation.x = 0.35; }
  rider.visible = false; saddle.visible = false;
  rider.userData.top = 1.7;

  const camTarget = pv(model, 0, 0.9, 0);       // where the camera looks

  const base = new THREE.Color();
  return {
    group: root, saddle, camTarget, rider,
    setRider(v) { rider.visible = v; },
    setSaddle(v) { saddle.visible = v; },
    setTint(r, g, b) { solid.color.setRGB(r, g, b); skin.color.setRGB(r, g, b); },
    pose(a) {
      const { t, phase, amp, fold, walk, walkAmp, headYaw, headPitch, jaw: jawOpen } = a;
      const flap = Math.sin(phase) * amp, lag = Math.sin(phase - 0.9) * amp;
      for (const { shoulder, elbow, s } of wings) {
        // Folded: the arm swings back along the flank and the forearm lies along the back.
        shoulder.rotation.z = s * (0.14 + flap * 0.78 * (1 - fold) + fold * 0.12);
        shoulder.rotation.y = -s * fold * 0.55;
        elbow.rotation.z = s * (lag * -0.45 * (1 - fold) + fold * 0.05);
        elbow.rotation.y = -s * fold * 0.95;
        elbow.rotation.x = 0;
      }
      for (const l of legs) {
        const sw = Math.sin(walk * 2 + (l.front === (l.side > 0) ? 0 : Math.PI)) * walkAmp;
        const tuck = 1 - fold;
        l.hip.rotation.x = sw * 0.55 + tuck * (l.front ? 0.7 : 1.1);
        l.knee.rotation.x = Math.max(0, -sw) * 0.5 + tuck * (l.front ? 0.9 : 0.7);
      }
      neck.forEach((p, i) => { p.rotation.y = headYaw / segs; p.rotation.x = (i < 2 ? 0.26 : -0.2) + Math.sin(t * 1.1 + i * 0.4) * 0.025 + headPitch / segs; });
      head.rotation.y = headYaw * 0.3;
      jaw.rotation.x = -jawOpen * 0.6;
      tail.forEach((p, i) => { p.rotation.y = Math.sin(t * 1.5 - i * 0.55) * (0.09 + (1 - fold) * 0.05 + walkAmp * 0.05); p.rotation.x = -0.02 - (1 - fold) * 0.02; });
    },
    dispose() { geos.forEach((g) => g.dispose()); solid.dispose(); glow.dispose(); skin.dispose(); },
  };
}
