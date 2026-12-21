/**
 * Dragon behaviour with no rendering: wild AI, taming, companion behaviour and riding flight.
 * The world is injected: { ground(x, z, fromY) -> top surface y, solid(x, y, z), loaded(x, z) }.
 */
import { DRAGONS } from './types.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const turnToward = (a, b, step) => a + clamp(wrap(b - a), -step, step);
const approach = (v, target, rate, dt) => v + (target - v) * Math.min(1, rate * dt);

/**
 * COORDINATE CONVENTION (flight):
 *  - model forward = -z; yaw forward = (-sin yaw, -cos yaw); yaw > 0 = turn LEFT, yaw < 0 = turn RIGHT.
 *  - input.strafe: +1 = RIGHT (D / stick right), -1 = LEFT. input.forward: +1 = up/W.
 *  - bank > 0 = LEFT wing down (three.js rotation.z > 0 on a -z facing model), bank < 0 = right wing down.
 *  - the dragon always banks INTO the turn, so sign(bank) == sign(yaw rate) and left input gives bank > 0.
 */
export const TAME_STEPS = 3;       // feeding presses needed
export const TAME_DECAY = 0.08;    // progress lost per second after the grace period
export const TAME_GRACE = 5;
export const TAME_RANGE = 7;

let nextId = 1;
export function createDragonState(type, x, y, z, { yaw = 0, tamed = false, id } = {}) {
  const def = DRAGONS[type];
  return {
    id: id ?? nextId++, type, x, y, z, yaw, pitch: 0, bank: 0, speed: 0, vy: 0,
    mode: 'ground', tamed, tameProgress: tamed ? 1 : 0, riding: false, lastTame: -9,
    home: { x, z }, ai: { act: 'idle', t: 1 + Math.random() * 3, tx: x, tz: z, alt: 30, ang: 0, r: 35, land: { x, z } },
    anim: { phase: 0, amp: 0, fold: 1, walk: 0, walkAmp: 0, headYaw: 0, headPitch: 0, jaw: 0 },
    def,
  };
}
export const dragonIdCounter = (n) => { nextId = Math.max(nextId, n); };

// -- movement helpers -------------------------------------------------------------------

function snapToGround(d, world, dt, rate = 12) {
  const g = world.ground(d.x, d.z, d.y + 3) + d.def.stand;
  d.y = approach(d.y, g, rate, dt);
}

/** Moves along the heading, sliding along or stopping at solid blocks. Returns true if it hit something. */
function advance(d, world, dx, dy, dz) {
  const r = d.def.radius * 0.7;
  const len = Math.hypot(dx, dz) || 1;
  const nx = d.x + dx, ny = d.y + dy, nz = d.z + dz;
  const ahead = world.solid(d.x + (dx / len) * r + dx, d.y, d.z + (dz / len) * r + dz);
  if (!world.solid(nx, ny, nz) && !ahead) { d.x = nx; d.y = ny; d.z = nz; return false; }
  if (!world.solid(d.x, ny, d.z)) d.y = ny;        // slide up or down
  return true;
}

/** Flies toward a point. alt is the wanted height, speedTarget in m/s. */
function steer(d, dt, tx, tz, alt, speedTarget, { descend = false } = {}) {
  const want = Math.atan2(-(tx - d.x), -(tz - d.z));      // yaw convention: forward = (-sin, -cos)
  const turn = d.def.turn * (0.5 + 0.5 * clamp(d.speed / d.def.cruise, 0, 1)) * dt;
  const before = d.yaw;
  d.yaw = turnToward(d.yaw, want, turn);
  d.bank = approach(d.bank, clamp(wrap(d.yaw - before) / Math.max(dt, 1e-3) * 0.45, -0.75, 0.75), 4, dt);   // turning left (yaw up) = bank left (+)
  const wantPitch = descend ? -0.38 : clamp((alt - d.y) * 0.08, -0.5, 0.6);
  d.pitch = approach(d.pitch, wantPitch, 1.8, dt);
  d.speed = approach(d.speed, speedTarget, 0.9, dt);
}

function flyForward(d, world, dt) {
  const cp = Math.cos(d.pitch);
  const dirX = -Math.sin(d.yaw) * cp, dirY = Math.sin(d.pitch), dirZ = -Math.cos(d.yaw) * cp;
  const sag = Math.max(0, 1 - d.speed / d.def.stall) * 14;               // too slow: it sinks
  d.vy = approach(d.vy, -sag, 2, dt);
  const hit = advance(d, world, dirX * d.speed * dt, (dirY * d.speed + d.vy) * dt, dirZ * d.speed * dt);
  if (hit) d.speed *= 0.6;
  const floor = world.ground(d.x, d.z, d.y + 3) + d.def.stand;
  if (d.y <= floor) {
    d.y = floor; d.vy = 0;
    return true;      // touching the ground
  }
  return false;
}

function land(d) { d.mode = 'ground'; d.speed = 0; d.pitch = 0; d.vy = 0; d.bank = 0; }
function takeoff(d, lift = 8) { d.mode = 'air'; d.speed = Math.max(d.speed, 0.45 * d.def.speed); d.vy = lift; d.pitch = 0.45; }

function walkTo(d, world, dt, tx, tz, speed) {
  const want = Math.atan2(-(tx - d.x), -(tz - d.z));
  d.yaw = turnToward(d.yaw, want, 1.8 * dt);
  d.speed = approach(d.speed, speed, 4, dt);
  const nx = d.x - Math.sin(d.yaw) * d.speed * dt, nz = d.z - Math.cos(d.yaw) * d.speed * dt;
  const here = world.ground(d.x, d.z, d.y + 3), there = world.ground(nx, nz, d.y + 3);
  if (there - here <= 1.2 && world.loaded(nx, nz)) { d.x = nx; d.z = nz; } else d.speed = 0;    // stops at cliffs and walls
  snapToGround(d, world, dt);
}

// -- wild ------------------------------------------------------------------------------

function stepWild(d, dt, ctx) {
  const { world, player, rng } = ctx, a = d.ai;
  a.t -= dt;
  const near = player ? Math.hypot(player.x - d.x, player.z - d.z) : Infinity;
  if (d.mode === 'ground') {
    if (a.act === 'idle') {
      d.speed = approach(d.speed, 0, 5, dt);
      snapToGround(d, world, dt);
      if (a.t <= 0) {
        const roll = rng();
        if (roll < 0.62) { a.act = 'walk'; const ang = rng() * 6.283, r = 3 + rng() * 9; a.tx = d.home.x + Math.cos(ang) * r; a.tz = d.home.z + Math.sin(ang) * r; a.t = 9; }
        else if (roll < 0.85) a.t = 3 + rng() * 5;
        else { a.act = 'circle'; a.t = 25 + rng() * 30; a.alt = 22 + rng() * 22; a.r = 28 + rng() * 30; a.ang = rng() * 6.283; takeoff(d); }
      }
    } else if (a.act === 'walk') {
      walkTo(d, world, dt, a.tx, a.tz, 2.4);
      if (Math.hypot(a.tx - d.x, a.tz - d.z) < 1 || a.t <= 0) { a.act = 'idle'; a.t = 2 + rng() * 5; }
    }
    if (near < 14 && a.act === 'idle') {    // turns its head toward a visitor
      const want = wrap(Math.atan2(-(player.x - d.x), -(player.z - d.z)) - d.yaw);
      d.anim.headYaw = approach(d.anim.headYaw, clamp(want, -0.9, 0.9), 3, dt);
    }
  } else {
    if (a.act === 'circle') {
      a.ang += (Math.max(d.speed, 6) / a.r) * dt;
      const px = d.home.x + Math.cos(a.ang) * a.r, pz = d.home.z + Math.sin(a.ang) * a.r;
      steer(d, dt, px + Math.cos(a.ang + 1.57) * 8, pz + Math.sin(a.ang + 1.57) * 8, world.ground(d.x, d.z, d.y + 3) + a.alt, d.def.cruise);
      if (a.t <= 0) { a.act = 'land'; const ang = rng() * 6.283; a.land = { x: d.home.x + Math.cos(ang) * 6, z: d.home.z + Math.sin(ang) * 6 }; }
    } else if (a.act === 'land') {
      const dist = Math.hypot(a.land.x - d.x, a.land.z - d.z);
      steer(d, dt, a.land.x, a.land.z, d.y, dist > 25 ? d.def.cruise : Math.max(d.def.stall * 1.2, d.def.cruise * 0.6), { descend: dist < 25 });
    }
    const touching = flyForward(d, world, dt);
    if (touching && (a.act === 'land' || d.speed < d.def.stall * 1.3)) { land(d); a.act = 'idle'; a.t = 3 + rng() * 4; }
    else if (touching && a.act === 'circle') d.pitch = Math.max(d.pitch, 0.25);
  }
}

// -- tamed, not ridden ----------------------------------------------------------------------

function stepCompanion(d, dt, ctx) {
  const { world, player, rng } = ctx;
  if (!player) return stepWild(d, dt, ctx);
  const dx = player.x - d.x, dz = player.z - d.z, dist = Math.hypot(dx, dz), a = d.ai;
  if (dist > 220) {                         // left far behind: catches up
    d.x = player.x + 6; d.z = player.z + 6; d.y = world.ground(d.x, d.z, player.y + 20) + d.def.stand; land(d); a.act = 'idle';
    return;
  }
  if (d.mode === 'ground') {
    if (dist > 18) { a.act = 'follow'; takeoff(d); }
    else if (dist > 5.5) walkTo(d, world, dt, player.x, player.z, clamp(dist * 0.6, 2, 6));
    else {
      d.speed = approach(d.speed, 0, 5, dt); snapToGround(d, world, dt);
      d.anim.headYaw = approach(d.anim.headYaw, clamp(wrap(Math.atan2(-dx, -dz) - d.yaw), -0.9, 0.9), 3, dt);
    }
  } else {
    const closing = dist < 9;
    steer(d, dt, player.x, player.z, player.y + 6, closing ? d.def.stall * 1.3 : clamp(6 + dist * 0.8, d.def.stall * 1.3, d.def.speed), { descend: closing && d.y - world.ground(d.x, d.z, d.y + 3) < 14 });
    if (flyForward(d, world, dt) && closing) land(d);
    else if (closing && Math.hypot(player.x - d.x, player.z - d.z) < 7 && d.y - world.ground(d.x, d.z, d.y + 3) < d.def.stand + 0.6) land(d);
  }
}

// -- ridden ---------------------------------------------------------------------------------

/** input: { forward, strafe, jump, sprint, crouch }; look: { yaw, pitch } of the rider's camera. */
function stepRidden(d, dt, ctx) {
  const { world, input: i, look } = ctx;
  const def = d.def;
  if (d.mode === 'ground') {
    const moving = Math.abs(i.forward) + Math.abs(i.strafe) > 0.05;
    if (moving) {
      const want = look.yaw - Math.atan2(i.strafe, i.forward);
      d.yaw = turnToward(d.yaw, want, 2.6 * dt);
    } else d.yaw = turnToward(d.yaw, look.yaw, 0.6 * dt * Math.min(1, Math.abs(wrap(look.yaw - d.yaw))));
    d.speed = approach(d.speed, moving ? (i.sprint ? 9 : 5) : 0, 5, dt);
    const nx = d.x - Math.sin(d.yaw) * d.speed * dt, nz = d.z - Math.cos(d.yaw) * d.speed * dt;
    const here = world.ground(d.x, d.z, d.y + 3), there = world.ground(nx, nz, d.y + 3);
    if (there - here <= 1.2 && world.loaded(nx, nz)) { d.x = nx; d.z = nz; } else d.speed = 0;
    snapToGround(d, world, dt);
    d.pitch = approach(d.pitch, 0, 6, dt); d.bank = approach(d.bank, 0, 6, dt);
    if (i.jump) takeoff(d, 9);
    return;
  }
  const throttle = i.glide ? 0.55 : i.forward > 0.2 ? (i.sprint ? def.boost : 1) : i.forward < -0.2 ? 0.2 : 0.55 / 1;
  const target = def.speed * (i.glide ? 0.55 : i.forward > 0.2 ? throttle : i.forward < -0.2 ? 0.2 : 0.55);
  d.speed = approach(d.speed, target, i.forward > 0.2 ? 0.8 : 0.6, dt);
  // Steering: the dragon turns toward where the rider looks; A and D add a banked turn.
  const before = d.yaw;
  const wantYaw = look.yaw - i.strafe * 0.9;
  const turn = def.turn * (0.45 + 0.55 * clamp(d.speed / def.cruise, 0, 1.2)) * dt;
  d.yaw = turnToward(d.yaw, wantYaw, turn);
  d.bank = approach(d.bank, clamp(wrap(d.yaw - before) / Math.max(dt, 1e-3) * 0.5 - i.strafe * 0.35, -0.9, 0.9) * (ctx.bankScale ?? 1), 4, dt);   // left input (strafe<0) = bank left (+)
  const wantPitch = clamp(look.pitch + (i.jump ? 0.35 : 0) - (i.crouch ? 0.4 : 0), -1.2, 1.1);
  d.pitch = approach(d.pitch, wantPitch, 2.0, dt);
  const touching = flyForward(d, world, dt);
  if (d.y > 420) { d.y = 420; d.pitch = Math.min(d.pitch, 0); }
  if (touching && d.speed < def.cruise * 0.8 && d.pitch < 0.15) land(d);
  else if (touching) { d.pitch = Math.max(d.pitch, 0); d.speed *= 1 - 0.8 * dt; }
}

// -- animation values -----------------------------------------------------------------------

function animate(d, dt) {
  const a = d.anim;
  if (d.mode === 'ground') {
    a.fold = approach(a.fold, 1, 4, dt); a.amp = approach(a.amp, 0, 6, dt);
    a.walk += d.speed * dt * 1.1; a.walkAmp = approach(a.walkAmp, clamp(d.speed / 4, 0, 1), 6, dt);
    if (d.anim.headYaw && d.ai.act !== 'idle' && !d.riding) a.headYaw = approach(a.headYaw, 0, 3, dt);
    if (d.riding) a.headYaw = approach(a.headYaw, 0, 3, dt);
  } else {
    a.fold = approach(a.fold, 0, 5, dt); a.walkAmp = approach(a.walkAmp, 0, 6, dt);
    const climbing = d.pitch > 0.12 || d.vy > 1 || d.speed < d.def.cruise * 0.7;
    const diving = d.pitch < -0.3;
    const rate = climbing ? 2.3 : diving ? 0 : 1.2;
    a.amp = approach(a.amp, climbing ? 1 : diving ? 0.05 : 0.55, 3, dt);
    a.phase += rate * (1 + d.speed / 40) * dt * 6.283;
    a.headYaw = approach(a.headYaw, 0, 3, dt);
  }
  a.headPitch = approach(a.headPitch, d.mode === 'air' ? -clamp(d.pitch, -0.4, 0.4) * 0.6 : 0, 3, dt);
}

export function stepDragon(d, dt, ctx) {
  if (!ctx.world.loaded(d.x, d.z)) return;           // nothing moves in unloaded terrain
  if (d.riding) stepRidden(d, dt, ctx);
  else if (d.tamed) stepCompanion(d, dt, ctx);
  else stepWild(d, dt, ctx);
  animate(d, dt);
}

// -- taming -------------------------------------------------------------------------------

/** One feeding press. Progress fades if the player waits. Returns { ok, progress, tamed, reason }. */
export function tryTame(d, player, now) {
  if (d.tamed) return { ok: false, reason: 'already' };
  const dist = Math.hypot(player.x - d.x, player.z - d.z);
  if (dist > TAME_RANGE) return { ok: false, reason: 'far' };
  if (d.mode !== 'ground') return { ok: false, reason: 'flying' };
  if (now - d.lastTame < 0.7) return { ok: false, reason: 'wait' };
  d.lastTame = now;
  d.tameProgress = Math.min(1, d.tameProgress + 1 / TAME_STEPS);
  d.anim.jaw = 1;
  if (d.tameProgress >= 1 - 1e-6) { d.tamed = true; d.ai.act = 'idle'; return { ok: true, progress: 1, tamed: true }; }
  return { ok: true, progress: d.tameProgress, tamed: false };
}
/** Trust fades only after a pause of TAME_GRACE seconds since the last feeding. */
export function decayTaming(d, dt, now) { if (!d.tamed && d.tameProgress > 0 && now - d.lastTame > TAME_GRACE) d.tameProgress = Math.max(0, d.tameProgress - TAME_DECAY * dt); }

export function mount(d, player) {
  if (!d.tamed) return false;
  if (Math.hypot(player.x - d.x, player.z - d.z) > 8) return false;
  d.riding = true; d.ai.act = 'idle'; return true;
}
export function dismount(d) { d.riding = false; }

export const serializeDragon = (d) => ({
  id: d.id, type: d.type, x: d.x, y: d.y, z: d.z, yaw: d.yaw, mode: d.mode, tamed: d.tamed, tameProgress: d.tameProgress, home: d.home,
});
export function restoreDragon(s) {
  const d = createDragonState(s.type, s.x, s.y, s.z, { yaw: s.yaw, tamed: s.tamed, id: s.id });
  d.mode = s.mode === 'air' ? 'air' : 'ground'; if (d.mode === 'air') { d.speed = d.def.cruise; d.ai.act = 'circle'; d.ai.t = 20; }
  d.tameProgress = s.tameProgress ?? d.tameProgress; d.home = { ...s.home };
  return d;
}
