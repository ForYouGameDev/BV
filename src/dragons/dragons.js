/** Dragon manager: owns models, runs the simulation, handles taming, mounting and the riding camera. */
import { lodEvery, isDrawn } from './lod.js';
import * as THREE from 'three';
import { BLOCKS } from '../blocks/registry.js';
import { HEIGHT } from '../core/config.js';
import { DRAGONS, TYPE_ORDER } from './types.js';
import { buildDragon } from './model.js';
import { createDragonState, stepDragon, tryTame, decayTaming, mount, dismount, serializeDragon, restoreDragon, dragonIdCounter, clamp, TAME_RANGE, TAME_STEPS } from './sim.js';

const MAX_DRAGONS = 12;
const TAU = Math.PI * 2;

export function createDragons({ scene, camera, voxels, rng = Math.random }) {
  const list = [];
  let clock = 0, mounted = null, camState = null, baseFov = camera.fov;
  let entityDistance = 300, frameNo = 0;
  const lod = { near: 0, mid: 0, far: 0, hidden: 0 };
  const tint = [1, 1, 1];
  const events = [];     // sound and effect events, drained by the game each frame
  const emit = (name, d, extra = {}) => events.push({ name, type: d.type, x: d.x, y: d.y + 0.6 * d.def.scale, z: d.z, scale: d.def.scale, speed: d.speed, ...extra });
  function track(d, playerDist) {
    const a = d.anim, fx = (d.fx ??= { flaps: Math.floor(a.phase / TAU), steps: Math.floor(a.walk * 2 / Math.PI), mode: d.mode, growl: clock + 5 + rng() * 12, call: clock + 6 + rng() * 14, noticed: -99 });
    if (d.mode !== fx.mode) { emit(d.mode === 'air' ? 'dragon_takeoff' : 'dragon_land', d); fx.mode = d.mode; }
    const flaps = Math.floor(a.phase / TAU);
    if (flaps !== fx.flaps) { fx.flaps = flaps; if (d.mode === 'air' && a.amp > 0.25) emit('dragon_wing_flap', d, { amp: a.amp }); }
    const steps = Math.floor(a.walk * 2 / Math.PI);
    if (steps !== fx.steps) { fx.steps = steps; if (d.mode === 'ground' && a.walkAmp > 0.25) emit('dragon_step', d); }
    if (d.riding) return;
    if (clock >= fx.growl) { fx.growl = clock + 10 + rng() * 18; if (d.mode === 'ground' && playerDist < 45) emit('dragon_growl', d); }
    if (clock >= fx.call) { fx.call = clock + 12 + rng() * 20; if (d.mode === 'air' && playerDist < 160) emit('dragon_screech', d); }
    if (!d.tamed && d.mode === 'ground' && playerDist < 30 && clock - fx.noticed > 60) { fx.noticed = clock; emit('dragon_roar', d); }
  }

  const world = {
    loaded: (x, z) => voxels.isLoaded(x, z),
    solid: (x, y, z) => { const id = voxels.get(Math.floor(x), Math.floor(y), Math.floor(z)); return BLOCKS[id].solid; },
    ground(x, z, fromY) {
      const fx = Math.floor(x), fz = Math.floor(z);
      for (let y = Math.min(HEIGHT - 1, Math.floor(fromY)); y >= 0; y--) {
        const b = BLOCKS[voxels.get(fx, y, fz)];
        if (b.solid || b.liquid) return y + 1;
      }
      return 0;
    },
  };

  function addModel(d) {
    const model = buildDragon(d.def);
    model.setSaddle(d.tamed);
    model.group.rotation.order = 'YXZ';
    model.setTint(...tint);
    scene.add(model.group);
    d.model = model; d.t = rng() * 10;
    list.push(d);
    place(d);
    return d;
  }
  function place(d) {
    const g = d.model.group;
    g.position.set(d.x, d.y, d.z);
    g.rotation.set(d.pitch * 0.9, d.yaw, d.bank);
    d.model.pose({ t: d.t, ...d.anim });
  }
  function removeModel(d) { scene.remove(d.model.group); d.model.dispose(); }

  const api = {
    list: () => list,
    get count() { return list.length; },
    get time() { return clock; },
    get mounted() { return mounted; },
    types: TYPE_ORDER,
    /** Sound events since the last call: { name, type, x, y, z, scale, speed, amp }. */
    drainEvents() { return events.splice(0); },

    spawn(type, { x, z, y, tamed = false, yaw = 0, air = false } = {}) {
      if (!DRAGONS[type]) throw new Error(`unknown dragon ${type}`);
      if (list.length >= MAX_DRAGONS) removeModel(list.shift());
      const ground = world.ground(x, z, (y ?? 120) + 3);
      const d = createDragonState(type, x, y ?? ground + DRAGONS[type].stand, z, { yaw, tamed });
      if (air) { d.y = Math.max(d.y, ground + 25); d.mode = 'air'; d.speed = d.def.cruise; d.ai.act = 'circle'; d.ai.t = 30; d.ai.alt = 25; }
      return addModel(d);
    },
    /** Puts a dragon a few blocks in front of the player. */
    spawnAhead(type, player, { distance = 12, tamed = false, air = false } = {}) {
      const x = player.pos.x - Math.sin(player.yaw) * distance, z = player.pos.z - Math.cos(player.yaw) * distance;
      return api.spawn(type, { x, z, tamed, air, yaw: player.yaw + Math.PI });
    },
    remove(id) {
      const i = list.findIndex((d) => d.id === id); if (i < 0) return;
      if (list[i] === mounted) mounted = null;
      removeModel(list[i]); list.splice(i, 1);
    },
    clear() { mounted = null; for (const d of list) removeModel(d); list.length = 0; },

    nearest(player, range = 10) {
      let best = null, bd = range;
      for (const d of list) { const dist = Math.hypot(d.x - player.pos.x, d.z - player.pos.z); if (dist < bd && Math.abs(d.y - player.pos.y) < 14) { best = d; bd = dist; } }
      return best;
    },

    /** Text for the on-screen hint, or '' when nothing is near. */
    prompt(player) {
      if (mounted) return mounted.mode === 'ground' ? 'E: dismount · Space: take off' : 'Space/C: climb or dive · Shift: boost · look to steer';
      const d = api.nearest(player, TAME_RANGE + 1); if (!d) return '';
      if (d.tamed) return `E: ride ${d.def.name}`;
      if (d.mode !== 'ground') return `${d.def.name} is flying: wait for it to land`;
      return `E: feed ${d.def.name} to tame (${Math.round(d.tameProgress * TAME_STEPS)}/${TAME_STEPS})`;
    },

    /** The E key / Interact button. Returns a message for the HUD. */
    interact(player) {
      const p = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
      if (mounted) {
        if (mounted.mode !== 'ground') return 'Land first (look down, slow down) to dismount';
        const d = mounted; dismount(d); mounted = null; d.model.setRider(false); emit('dragon_dismount', d);
        player.pos.x = d.x + Math.cos(d.yaw) * 2.2 * d.def.scale; player.pos.z = d.z - Math.sin(d.yaw) * 2.2 * d.def.scale;
        player.pos.y = world.ground(player.pos.x, player.pos.z, d.y + 3) + 0.01; player.vel.x = player.vel.y = player.vel.z = 0;
        camera.fov = baseFov; camera.updateProjectionMatrix(); camState = null;
        return `Dismounted ${d.def.name}`;
      }
      const d = api.nearest(player, TAME_RANGE + 1); if (!d) return '';
      if (!d.tamed) {
        const r = tryTame(d, p, clock);
        if (r.reason === 'far') return 'Move closer';
        if (r.reason === 'flying') return `${d.def.name} must be on the ground`;
        if (r.reason === 'wait') return 'Give it a moment';
        d.model.setSaddle(d.tamed);
        emit('dragon_feed', d);
        if (r.tamed) { emit('dragon_tamed', d); emit('dragon_roar', d); }
        return r.tamed ? `${d.def.name} tamed! Press E to ride` : `${d.def.name} trusts you more (${Math.round(r.progress * TAME_STEPS)}/${TAME_STEPS})`;
      }
      if (!mount(d, p)) return 'Too far to mount';
      mounted = d; d.model.setRider(true); d.speed = 0; emit('dragon_mount', d);
      camState = null; player.flying = false;
      return `Riding ${d.def.name}`;
    },

    /** Tames the nearest wild dragon immediately (test panel). */
    tameNearest(player) { const d = api.nearest(player, 40); if (!d) return null; if (!d.tamed) { emit('dragon_tamed', d); emit('dragon_roar', d); } d.tamed = true; d.tameProgress = 1; d.model.setSaddle(true); return d; },

    /** Dragons farther than this many blocks are not drawn and update less often. */
    setViewDistance(m) { entityDistance = Math.max(64, m); },
    lodStats: () => ({ ...lod, total: list.length }),

    update(dt, player, input, extra = {}) {
      clock += dt;
      const pl = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
      const look = { yaw: player.yaw, pitch: player.pitch };
      // Level of detail: dragons near the player (or the one being ridden) update every frame;
      // farther ones update every 2nd / 5th / 10th frame with the accumulated time, so they keep
      // moving at the right speed. Beyond entityDistance they are not drawn at all.
      lod.near = lod.mid = lod.far = lod.hidden = 0;
      frameNo++;
      for (const d of list) {
        const dist = Math.hypot(d.x - pl.x, d.z - pl.z);
        const important = d === mounted || (d.tamed && dist < 120);
        const every = lodEvery(dist, { important, entityDistance });
        d.lodAcc = (d.lodAcc ?? 0) + dt;
        const visible = isDrawn(dist, important, entityDistance);
        if (d.model.group.visible !== visible) d.model.group.visible = visible;
        if (every > 1 && (frameNo + d.id) % every !== 0) { (every === 2 ? lod.mid++ : every === 5 ? lod.far++ : lod.hidden++); continue; }
        const step = Math.min(0.25, d.lodAcc); d.lodAcc = 0;
        if (every === 1) lod.near++;
        decayTaming(d, step, clock);
        d.t += step;
        if (d.anim.jaw > 0) d.anim.jaw = Math.max(0, d.anim.jaw - step * 1.5);
        stepDragon(d, step, { world, rng, player: pl, input: d === mounted ? input : null, look, bankScale: extra.bankScale ?? 1 });
        track(d, dist);
        if (visible) place(d);
      }
      if (mounted) {
        const d = mounted, g = d.model.group;
        // The rider sits in the saddle: the player follows it.
        g.updateMatrixWorld(true);
        const seat = new THREE.Vector3(); d.model.saddle.getWorldPosition(seat);
        player.pos.x = seat.x; player.pos.y = seat.y - 0.9; player.pos.z = seat.z;
        player.vel.x = player.vel.y = player.vel.z = 0; player.onGround = false;
      }
    },

    /** Cinematic follow camera while riding. Returns true if it moved the camera. */
    rideCamera(dt, player, voxelsRef = voxels) {
      if (!mounted) return false;
      const d = mounted, s = d.def.scale, speed01 = clamp(d.speed / d.def.speed, 0, 1.6);
      const dist = (7.5 + speed01 * 4.5) * s, lift = (2.6 + 1.4 * speed01) * s;
      const cp = Math.cos(player.pitch * 0.6), view = new THREE.Vector3(-Math.sin(player.yaw) * cp, Math.sin(player.pitch * 0.6), -Math.cos(player.yaw) * cp);
      const focus = new THREE.Vector3(d.x, d.y + 0.9 * s, d.z);
      const want = focus.clone().addScaledVector(view, -dist); want.y += lift;
      // Pull the camera in front of terrain between it and the dragon.
      const dir = want.clone().sub(focus), len = dir.length(); dir.divideScalar(len || 1);
      let safe = len;
      for (let t = 1.5; t < len; t += 0.7) {
        const x = focus.x + dir.x * t, y = focus.y + dir.y * t, z = focus.z + dir.z * t;
        if (BLOCKS[voxelsRef.get(Math.floor(x), Math.floor(y), Math.floor(z))].solid) { safe = Math.max(1.5, t - 0.8); break; }
      }
      want.copy(focus).addScaledVector(dir, safe);
      if (!camState) camState = { pos: want.clone(), look: focus.clone() };
      const k = 1 - Math.exp(-dt * 5);
      camState.pos.lerp(want, k);
      camState.look.lerp(focus.clone().addScaledVector(view, 6 * s), 1 - Math.exp(-dt * 7));
      camera.position.copy(camState.pos);
      camera.lookAt(camState.look);
      camera.rotateZ(d.bank * 0.25);   // roll WITH the dragon (same sign as model rotation.z), never against it
      const wantFov = baseFov + clamp(speed01 - 0.4, 0, 1.3) * 12;
      if (Math.abs(camera.fov - wantFov) > 0.05) { camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-dt * 3)); camera.updateProjectionMatrix(); }
      return true;
    },

    setTint(r, g, b) { tint[0] = r; tint[1] = g; tint[2] = b; for (const d of list) d.model.setTint(r, g, b); },
    setBaseFov(v) { baseFov = v; },

    serialize: () => list.map(serializeDragon),
    restore(items) {
      api.clear();
      for (const s of items) { const d = restoreDragon(s); dragonIdCounter(d.id + 1); addModel(d); d.model.setSaddle(d.tamed); }
    },
    dispose() { api.clear(); },
  };
  return api;
}
