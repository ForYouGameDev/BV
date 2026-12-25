/**
 * Swimming: a small state machine with camera-directed 3D movement, surface buoyancy and a shore-exit assist.
 *
 * Why players used to get stuck: the old code gave a swimmer at most +3.5 m/s while the feet were still inside the
 * water. A beach edge is one block (1 m) above the water surface and a floating body has its feet ~1.5 m under it, so
 * the swimmer had to rise ~2.5 m. It could rise only ~0.2 m, then gravity pulled it back. There was no ledge logic at all.
 *
 * States (player.swim.state): LAND, ENTERING_WATER, SURFACE_SWIMMING, UNDERWATER_SWIMMING, ASCENDING, DIVING,
 * SHALLOW_WATER, SHORE_EXIT, LAND_RECOVERY. "Swimming" has hysteresis (enter when the water is 1.1 m deep on the body,
 * leave below 0.75 m), so standing on a slope never flickers between walking and swimming.
 */
import { BLOCKS, ID } from '../blocks/registry.js';
import { collides, moveAndCollide } from './physics.js';

export const SWIM = {
  LAND: 'LAND', ENTERING: 'ENTERING_WATER', SURFACE: 'SURFACE_SWIMMING', UNDER: 'UNDERWATER_SWIMMING', ASCENDING: 'ASCENDING',
  DIVING: 'DIVING', SHALLOW: 'SHALLOW_WATER', EXIT: 'SHORE_EXIT', RECOVERY: 'LAND_RECOVERY',
};
export const SWIM_DEFAULTS = { speed: 1, camera: 1 };   // user multipliers (settings)
const BASE = { surface: 2.7, under: 3.0, boost: 1.7, vertical: 2.6 };

const wet = (v, x, y, z) => v.get(Math.floor(x), Math.floor(y), Math.floor(z)) === ID.water;
const solid = (v, x, y, z) => BLOCKS[v.get(x, y, z)].solid;

/** y of the top of the water column that contains (x, y, z), or null if that cell is not water. */
export function surfaceY(voxels, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z);
  let by = Math.floor(y);
  if (voxels.get(bx, by, bz) !== ID.water) return null;
  while (voxels.get(bx, by + 1, bz) === ID.water && by < 250) by++;
  return by + 1;
}

/** How deep the water is on this body (metres above the feet), whether the eye is under, and the surface height. */
export function probe(player, voxels) {
  const { pos } = player;
  let surface = surfaceY(voxels, pos.x, pos.y + 0.05, pos.z);
  if (surface === null) surface = surfaceY(voxels, pos.x, pos.y + 0.6, pos.z);
  const depth = surface === null ? 0 : Math.max(0, surface - pos.y);
  const headWet = wet(voxels, pos.x, pos.y + player.eye, pos.z);
  return { surface, depth, headWet };
}

/**
 * Looks for a standable ledge just ahead (dir is a unit horizontal vector). A ledge is a solid block with two free
 * blocks above it and room for the 0.6 m wide body. Returns { top, x, z } or null.
 */
export function findLedge(player, voxels, dir, surface) {
  const { pos } = player;
  for (const reach of [0.5, 0.75]) {
    const px = pos.x + dir.x * reach, pz = pos.z + dir.z * reach;
    const bx = Math.floor(px), bz = Math.floor(pz);
    for (let ly = Math.floor(pos.y); ly <= Math.floor(pos.y) + 3; ly++) {
      if (!solid(voxels, bx, ly, bz) || solid(voxels, bx, ly + 1, bz) || solid(voxels, bx, ly + 2, bz)) continue;
      const top = ly + 1;
      if (top - pos.y > 3.0) continue;                                          // too high to pull up
      if (surface !== null && top < surface - 0.05) continue;                  // an under-water step, not a shore
      if (surface !== null && top > surface + 1.25) continue;                  // a wall, not a ledge
      if (collides(voxels, { x: px, y: top + 0.01, z: pz }, 1.8)) continue;    // no room to stand
      return { top, x: px, z: pz };
    }
  }
  return null;
}

/** Gentle ocean current (m/s) that deep water gets; creatures and plants use the same field. Very weak on purpose. */
export function currentAt(x, y, z, t = 0) {
  const a = Math.sin(x * 0.011 + t * 0.05) + Math.cos(z * 0.013 - t * 0.04);
  return { x: Math.cos(a) * 0.22, y: 0, z: Math.sin(a) * 0.22 };
}

function ensure(player) {
  return (player.swim ??= { state: SWIM.LAND, swimming: false, t: 0, enteredAt: -1, exit: null, cooldown: 0, headWet: false, depth: 0, surface: null, events: [], ledgeSince: 0 });
}

/**
 * Runs the swimming part of a frame. Returns true when it moved the player (caller must then skip walking physics).
 * input: { forward, strafe, jump, crouch, sprint }. opts: { speed, camera, time }.
 */
export function updateSwim(player, input, voxels, dt, opts = {}) {
  const s = ensure(player), { pos, vel } = player;
  const info = probe(player, voxels);
  s.depth = info.depth; s.surface = info.surface; s.t += dt; s.cooldown = Math.max(0, s.cooldown - dt);
  const was = s.swimming, wasHead = s.headWet;
  s.headWet = info.headWet;
  const lim = s.exit ? 0.1 : s.cooldown > 0 ? 1.4 : was ? 0.75 : 1.1;
  s.swimming = (info.depth > lim || Boolean(s.exit)) && !player.flying;

  if (!s.swimming) {
    if (s.exit) { s.exit = null; s.cooldown = 0.35; }
    if (was) { s.cooldown = 0.35; }
    s.state = info.depth > 0.05 ? SWIM.SHALLOW : s.cooldown > 0 ? SWIM.RECOVERY : SWIM.LAND;
    player.inWater = info.depth > 0.05;
    if (was) s.events.push('leave');
    return false;
  }

  player.inWater = true;
  if (!was) { s.enteredAt = s.t; s.events.push(vel.y < -5 ? 'splash_big' : 'enter'); player.onGround = false; }
  if (info.headWet !== wasHead) s.events.push(info.headWet ? 'submerge' : 'surface');

  // ---- wish direction: the camera decides (looking down while swimming forward dives)
  const sens = opts.speed ?? 1;
  const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
  const fwd = { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) };
  const right = { x: Math.cos(player.yaw), z: -Math.sin(player.yaw) };
  const f = input.forward ?? 0, st = input.strafe ?? 0;
  const len = Math.max(1, Math.hypot(f, st));
  const base = (info.headWet ? BASE.under : BASE.surface) * sens * (input.sprint ? BASE.boost : 1);
  // vertical share of forward motion follows the pitch under water; at the surface only a clear downward look dives
  const pitchUse = info.headWet ? sp : (sp < -0.45 && f > 0 ? sp : (sp > 0.5 && f > 0 ? Math.min(0.3, sp * 0.3) : 0));
  let wx = (fwd.x * cp * f + right.x * st) / len * base, wz = (fwd.z * cp * f + right.z * st) / len * base;
  let wy = (f / len) * pitchUse * base;
  const asc = Boolean(input.jump), dive = Boolean(input.crouch);
  wy += ((asc ? 1 : 0) - (dive ? 1 : 0)) * BASE.vertical * sens;

  // ---- shore exit assist: only when the player pushes toward a ledge that is above the water
  const hLen = Math.hypot(wx, wz);
  if (!s.exit && hLen > 0.3 && info.surface !== null) {
    const ledge = findLedge(player, voxels, { x: wx / hLen, z: wz / hLen }, info.surface);
    if (ledge && info.depth > 0.5) { s.exit = { ...ledge, dir: { x: wx / hLen, z: wz / hLen }, t: 0 }; s.events.push('exit_start'); }
  }
  if (s.exit) {
    const e = s.exit; e.t += dt;
    if (hLen < 0.3 || e.t > 1.6) { s.exit = null; s.cooldown = 0.35; s.state = SWIM.RECOVERY; }
    else {
      const rise = Math.max(1.8, Math.min(6, (e.top + 0.05 - pos.y) * 7));
      const above = pos.y >= e.top - 0.02;
      vel.y += ((above ? -1.2 : rise) - vel.y) * Math.min(1, dt * 14);
      const push = above || pos.y > e.top - 0.8 ? 2.4 : 0.9;
      vel.x += (e.dir.x * push - vel.x) * Math.min(1, dt * 10); vel.z += (e.dir.z * push - vel.z) * Math.min(1, dt * 10);
      const hit = moveAndCollide(voxels, pos, { x: vel.x * dt, y: vel.y * dt, z: vel.z * dt }, player.height, false);
      if (hit.x) vel.x = 0; if (hit.z) vel.z = 0; if (hit.y) vel.y = 0;
      player.onGround = hit.y && vel.y <= 0 && above;
      s.state = SWIM.EXIT;
      if (player.onGround) { s.exit = null; s.cooldown = 0.45; s.state = SWIM.RECOVERY; s.events.push('exit_done'); }
      return true;
    }
  }

  // ---- buoyancy at the surface: eye just above the water unless the player moves vertically
  const floatFeet = info.surface - 1.45;
  const verticalInput = asc || dive || Math.abs(wy) > 0.25;
  const pushUp = s.blocked && hLen > 0.3;                                      // pushing into a slope / wall: glide up and over it
  if (!pushUp && (!verticalInput && !info.headWet || (!verticalInput && info.surface - (pos.y + player.eye) < 0.25 && info.depth > 1.2 && pitchUse === 0))) {
    wy = Math.max(-1.6, Math.min(1.6, (floatFeet - pos.y) * 3));
  } else if (!verticalInput) wy = s.blocked && hLen > 0.3 ? 1.8 : -0.12;       // idle: slow sink; pushing into a slope or wall: glide up and over it
  else if (asc && !info.headWet && pos.y > floatFeet + 0.35) wy = Math.max(wy, 3.2);   // leap out of the water to climb or hop

  // ---- currents: only in open deep water, small
  if (info.headWet && info.depth > 5) { const c = currentAt(pos.x, pos.y, pos.z, opts.time ?? 0); wx += c.x * 0.5; wz += c.z * 0.5; }

  const k = Math.min(1, dt * (hLen > 0.1 || verticalInput ? 4.5 : 2.2));      // water inertia
  vel.x += (wx - vel.x) * k; vel.z += (wz - vel.z) * k; vel.y += (wy - vel.y) * Math.min(1, dt * 5);
  const d = player.drift, g = 0.35;                                           // wind barely pushes swimmers
  const hit = moveAndCollide(voxels, pos, { x: (vel.x + d.x * g) * dt, y: (vel.y + d.y * g) * dt, z: (vel.z + d.z * g) * dt }, player.height, false);
  s.blocked = (hit.x || hit.z) && hLen > 0.3;
  if (hit.x) vel.x = 0; if (hit.z) vel.z = 0; if (hit.y) { if (vel.y < 0) player.onGround = true; vel.y = 0; } else player.onGround = false;

  s.state = s.t - s.enteredAt < 0.35 ? SWIM.ENTERING : asc ? SWIM.ASCENDING : dive || (pitchUse < -0.3 && f > 0) ? SWIM.DIVING : info.headWet ? SWIM.UNDER : SWIM.SURFACE;
  return true;
}

/** Depth zones from the real water column under the camera (metres below the surface). The world is only 96 blocks tall, so the zones are compressed. */
export const ZONES = [
  { id: 'surface', name: 'Surface zone', from: 0, light: 1 },
  { id: 'sunlight', name: 'Sunlight zone', from: 6, light: 0.7 },
  { id: 'twilight', name: 'Twilight zone', from: 13, light: 0.38 },
  { id: 'midnight', name: 'Midnight zone', from: 20, light: 0.16 },
  { id: 'abyssal', name: 'Abyssal zone', from: 26, light: 0.07 },
  { id: 'hadal', name: 'Hadal zone', from: 32, light: 0.03 },
];
export function zoneAt(depth) { let z = ZONES[0]; for (const c of ZONES) if (depth >= c.from) z = c; return z; }
