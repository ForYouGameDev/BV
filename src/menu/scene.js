/**
 * Cinematic main-menu scene. It lives INSIDE a normal (throw-away) world made by the same generator / streamer / workers
 * as the game, so there is no second copy of the terrain code. This module only decorates one spot of the Cherry
 * Blossom biome: a giant cherry tree, a few rocks and flowers, two characters sitting together, drifting petals and
 * butterflies, and a slow camera. Nothing here is ever saved.
 */
import * as THREE from 'three';
import { ID, BLOCKS } from '../blocks/registry.js';
import { SEA } from '../core/config.js';
import { buildTree } from '../world/biomes/trees.js';
import { createCharacter } from '../characters/model.js';

const TAU = Math.PI * 2;

/** Pick the scenic spot: inside the Cherry Blossom biome, flat dry ground, ideally 10-30 m from water. Pure function (unit-tested). */
export function findScenicSpot(generator, { ox = 0, oz = 0 } = {}) {
  const hit = generator.findBiome('cherry', ox, oz, 12000, 48);
  if (!hit) return null;
  const col = (x, z) => generator.column(x, z);
  let best = null;
  for (let dz = -48; dz <= 48; dz += 4) for (let dx = -48; dx <= 48; dx += 4) {
    const x = Math.floor(hit.x) + dx, z = Math.floor(hit.z) + dz, c = col(x, z);
    if (c.dom === undefined || c.h <= SEA + 1 || c.h > SEA + 9 || c.lava) continue;
    let flat = true; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2]]) if (Math.abs(col(x + a, z + b).h - c.h) > 1) { flat = false; break; }
    if (!flat) continue;
    // nearest water in 8 directions, up to 36 m
    let water = null;
    for (let a = 0; a < 8 && !water; a++) for (let r = 8; r <= 36; r += 4) { const wx = x + Math.cos((a / 8) * TAU) * r, wz = z + Math.sin((a / 8) * TAU) * r; if (col(Math.round(wx), Math.round(wz)).h <= SEA) { water = { a: (a / 8) * TAU, r }; break; } }
    const score = (water ? 100 - Math.abs(water.r - 20) : 0) - Math.hypot(dx, dz) * 0.15;
    if (!best || score > best.score) best = { x, z, h: c.h, water, score };
  }
  if (!best) best = { x: Math.floor(hit.x), z: Math.floor(hit.z), h: Math.floor(hit.y ?? 40), water: null, score: 0 };
  return best;
}

/** Layout vectors from the spot: `f` = way the characters face (toward the water if any), `r` = their right-hand side. */
export function layout(spot) {
  const a = spot.water ? spot.water.a : 0.7;
  const f = { x: Math.cos(a), z: Math.sin(a) };
  const yaw = Math.atan2(-f.x, -f.z);                    // model faces -z; forward = (-sin yaw, -cos yaw)
  const r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  return { f, r, yaw };
}

export function createMenuScene({ scene, camera, voxels, generator, streamer, density = 1, quality = 'MEDIUM' }) {
  const group = new THREE.Group(); group.name = 'menu-scene'; scene.add(group);
  const spot = findScenicSpot(generator);
  const state = { built: false, time: 0, anchor: null, spot };
  const L = spot ? layout(spot) : null;
  let male = null, female = null, petals = null, flies = null;
  const sitY = spot ? spot.h + 1 : 40;

  const counts = { petals: Math.round(90 * density), flies: Math.max(0, Math.round(7 * density)) };
  const wind = { x: 0.5, z: 0.15 };

  /** Needs the chunks around the spot to be loaded. Returns false until that is true. */
  function build() {
    if (state.built || !spot) return state.built;
    for (const [dx, dz] of [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, 0]]) if (!voxels.isLoaded(spot.x + dx, spot.z + dz)) return false;
    const keys = [];
    const put = (x, y, z, id) => {
      const cur = voxels.get(x, y, z), b = BLOCKS[cur];
      if (cur !== ID.air && b.solid && !/leaves/.test(b.key) && !/_log$/.test(b.key)) return;   // never carve terrain
      const k = voxels.set(x, y, z, id); if (k) keys.push(...k);
    };
    const { f, r } = L;
    // clear the sitting area: natural trees may stand here
    for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) for (let y = spot.h + 1; y <= spot.h + 22; y++) {
      if (Math.hypot(dx, dz) > 7.2) continue;
      const x = spot.x + dx, z = spot.z + dz, cur = voxels.get(x, y, z);
      if (cur !== ID.air && /leaves|_log$/.test(BLOCKS[cur].key)) put(x, y, z, ID.air);
    }
    // the giant tree stands a few metres behind them (opposite to the view direction), slightly to one side
    const tx = Math.round(spot.x - f.x * 6 + r.x * 2), tz = Math.round(spot.z - f.z * 6 + r.z * 2);
    const tg = generator.column(tx, tz).h;
    buildTree('cherry_giant', tx, tz, tg, (k) => ((Math.sin(k * 91.7 + tx * 0.31 + tz * 0.17) + 1) / 2), put);
    // a few rocks and flowers around the picnic spot
    const flowers = [ID.cherry_flower, ID.rose, ID.lily].filter((v) => v !== undefined);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399, d = 2.2 + (i % 7) * 0.7, x = Math.round(spot.x + Math.cos(a) * d), z = Math.round(spot.z + Math.sin(a) * d), g = generator.column(x, z).h;
      if (Math.hypot(x - spot.x, z - spot.z) < 1.8 || g <= SEA) continue;
      if (voxels.get(x, g + 1, z) !== ID.air && !BLOCKS[voxels.get(x, g + 1, z)].plant) continue;
      if (i % 9 === 0) put(x, g + 1, z, ID.cobblestone ?? ID.stone); else put(x, g + 1, z, flowers[i % flowers.length]);
    }
    if (keys.length) streamer.markDirty([...new Set(keys)]);

    male = createCharacter({ kind: 'male' }); female = createCharacter({ kind: 'female' });
    for (const [c, side] of [[male, -0.52], [female, 0.52]]) {
      c.root.position.set(spot.x + 0.5 + r.x * side, sitY, spot.z + 0.5 + r.z * side);
      c.root.rotation.y = L.yaw + (side < 0 ? -0.12 : 0.12);       // slightly turned toward each other
      group.add(c.root);
    }
    state.anchor = new THREE.Vector3(spot.x + 0.5, sitY + 0.85, spot.z + 0.5);
    state.cam = pickCamera(state.anchor);
    buildPetals(); buildFlies();
    state.built = true;
    return true;
  }

  /** Try camera spots around the pair (3/4 view from the side/front, 9-13 m away, a little above) and take the first with a clear line of sight. */
  function pickCamera(a) {
    const { f, r } = L;
    let best = null;
    for (const dist of [6.4, 7.4, 5.6, 8.4]) for (const h of [2.6, 2.0, 1.3]) for (const az of [0.9, -0.9, 1.3, -1.3, 0.5, -0.5, 1.7, -1.7, 0.1, -0.1]) {
      // az measured from the facing direction f toward r (positive = towards the character's right)
      const dx = f.x * Math.cos(az) + r.x * Math.sin(az), dz = f.z * Math.cos(az) + r.z * Math.sin(az);
      const cx = a.x + dx * dist, cy = a.y + h, cz = a.z + dz * dist;
      let clear = true;
      for (let t = 0.6; t < 1; t += 0.04) {
        const x = a.x + (cx - a.x) * t, y = a.y + (cy - a.y) * t, z = a.z + (cz - a.z) * t, b = BLOCKS[voxels.get(Math.floor(x), Math.floor(y), Math.floor(z))];
        if (b.solid) { clear = false; break; }
      }
      if (clear && !BLOCKS[voxels.get(Math.floor(cx), Math.floor(cy), Math.floor(cz))].solid && voxels.get(Math.floor(cx), Math.floor(cy - 1.5), Math.floor(cz)) !== undefined) { best = { dx, dz, dist, h }; break; }
    }
    return best ?? { dx: f.x * 0.6 + r.x * 0.8, dz: f.z * 0.6 + r.z * 0.8, dist: 6.5, h: 1.8 };
  }
  function buildPetals() {
    if (!counts.petals) return;
    const geo = new THREE.PlaneGeometry(0.14, 0.1);
    petals = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: true }), counts.petals);
    petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    petals.frustumCulled = false;
    const cols = [0xffc2d8, 0xffa8c8, 0xffdce8, 0xf890b8].map((c) => new THREE.Color(c));
    petals.userData.p = [];
    for (let i = 0; i < counts.petals; i++) {
      petals.setColorAt(i, cols[i % cols.length]);
      petals.userData.p.push({ x: (Math.random() - 0.5) * 30, y: Math.random() * 12, z: (Math.random() - 0.5) * 30, s: 0.5 + Math.random() * 0.7, ph: Math.random() * TAU, sp: 0.6 + Math.random() * 0.8 });
    }
    petals.instanceColor.needsUpdate = true;
    group.add(petals);
  }
  function buildFlies() {
    if (!counts.flies) return;
    const geo = new THREE.PlaneGeometry(0.22, 0.12);
    flies = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), counts.flies);
    flies.instanceMatrix.setUsage(THREE.DynamicDrawUsage); flies.frustumCulled = false;
    const cols = [0xffd23c, 0xff8a3c, 0x7ab8ff, 0xffffff, 0xd88aff].map((c) => new THREE.Color(c));
    flies.userData.p = [];
    for (let i = 0; i < counts.flies; i++) {
      flies.setColorAt(i, cols[i % cols.length]);
      flies.userData.p.push({ cx: (Math.random() - 0.5) * 14, cz: (Math.random() - 0.5) * 14, cy: 1 + Math.random() * 1.6, rad: 1.5 + Math.random() * 3, w: 0.3 + Math.random() * 0.4, ph: Math.random() * TAU });
    }
    flies.instanceColor.needsUpdate = true;
    group.add(flies);
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const camPos = new THREE.Vector3(), look = new THREE.Vector3();
  let story = 0;

  function update(dt, { tint, windX = 0.5, windZ = 0.15, fade = 1 } = {}) {
    state.time += dt;
    if (!state.built) { build(); }
    if (!state.built) return false;
    const t = state.time, { f, r } = L, a = state.anchor;
    wind.x = windX; wind.z = windZ;
    // characters: look at the scenery, then at each other, then the scenery again (13 s loop)
    const loop = t % 13, together = loop > 5.2 && loop < 8.6;
    const sceneryLook = [0.2 * Math.sin(t * 0.37), 0.05 + 0.05 * Math.sin(t * 0.23)];
    // male sits on the character's left, so "toward the other one" is to his right (negative yaw); the female looks left (positive)
    male.update(dt, { sitting: true, onGround: true, lookTarget: together ? [-0.75, 0.0] : sceneryLook });
    female.update(dt, { sitting: true, onGround: true, lookTarget: together ? [0.75, 0.0] : [-sceneryLook[0], sceneryLook[1]] });
    if (tint) { male.setTint(...tint); female.setTint(...tint); if (petals) petals.material.color.setRGB(...tint); }

    // petals drift with the wind and wrap around the focus point
    if (petals) {
      const P = petals.userData.p;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        p.y -= dt * 0.35 * p.s; p.x += (windX * 0.6 + Math.sin(t * p.sp + p.ph) * 0.5) * dt; p.z += (windZ * 0.6 + Math.cos(t * p.sp * 0.8 + p.ph) * 0.4) * dt;
        if (p.y < 0) { p.y = 12; p.x = (Math.random() - 0.5) * 30; p.z = (Math.random() - 0.5) * 30; }
        if (p.x > 15) p.x -= 30; else if (p.x < -15) p.x += 30; if (p.z > 15) p.z -= 30; else if (p.z < -15) p.z += 30;
        e.set(t * p.sp + p.ph, t * 0.7 * p.sp, p.ph);
        q.setFromEuler(e); v.set(a.x + p.x, spot.h + 1 + p.y, a.z + p.z);
        m4.compose(v, q, sc.set(p.s, p.s, p.s)); petals.setMatrixAt(i, m4);
      }
      petals.instanceMatrix.needsUpdate = true;
    }
    if (flies) {
      const P = flies.userData.p;
      for (let i = 0; i < P.length; i++) {
        const p = P[i], ang = t * p.w + p.ph, flap = Math.abs(Math.cos(t * 11 + p.ph));
        v.set(a.x + p.cx + Math.cos(ang) * p.rad, spot.h + 1 + p.cy + Math.sin(t * 1.3 + p.ph) * 0.35, a.z + p.cz + Math.sin(ang * 1.3) * p.rad);
        e.set(-0.5, -ang, 0); q.setFromEuler(e);
        m4.compose(v, q, sc.set(0.25 + 0.75 * flap, 1, 1)); flies.setMatrixAt(i, m4);
      }
      flies.instanceMatrix.needsUpdate = true;
    }

    // camera: 3/4 view from the side with a very slow drift (a few centimetres to ~half a metre, never fast)
    const sway = Math.sin(t * 0.11), sway2 = Math.sin(t * 0.07 + 1);
    const C = state.cam, d = C.dist + sway * 0.45;
    camPos.set(a.x + C.dx * d + r.x * sway2 * 0.25, a.y + C.h + sway2 * 0.12 + (1 - fade) * 0.8, a.z + C.dz * d + r.z * sway2 * 0.25);
    look.set(a.x + Math.sin(t * 0.09) * 0.15, a.y + 0.25, a.z);
    camera.position.copy(camPos); camera.lookAt(look);
    return true;
  }

  /** Live preview of the player's choice: the character of that kind gets the chosen hair / skin. */
  function setSelection(sel) {
    if (!state.built || !sel) return;
    const old = sel.kind === 'female' ? female : male;
    const next = createCharacter(sel);
    next.root.position.copy(old.root.position); next.root.rotation.copy(old.root.rotation);
    group.add(next.root); old.dispose();
    if (sel.kind === 'female') female = next; else male = next;
  }

  return {
    spot, update, build, setSelection,
    get ready() { return state.built; },
    get characters() { return { male, female }; },
    stats() { return { petals: counts.petals, butterflies: counts.flies, built: state.built, drawCalls: [male, female].filter(Boolean).length * 9 + (petals ? 1 : 0) + (flies ? 1 : 0) }; },
    dispose() {
      male?.dispose(); female?.dispose();
      for (const m of [petals, flies]) if (m) { m.geometry.dispose(); m.material.dispose(); m.dispose?.(); }
      group.removeFromParent();
    },
  };
}
