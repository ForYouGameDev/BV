/**
 * Animal behaviour with no rendering. The world is injected:
 *   world.loaded(x, z)                -> bool
 *   world.col(x, z, fromY)            -> { top, water }   top = y of the standing surface, water = water surface y (0 = none)
 *   world.findWater(x, z, r)          -> {x, z} of a shore spot within r, or null
 *   world.habitat(species, x, z)      -> bool  (is this spot still the animal's biome / water kind?)
 * Same yaw convention as the dragons: forward = (-sin yaw, -cos yaw), yaw > 0 turns LEFT, bank > 0 = left wing down.
 *
 * States: idle, wander, eat, drink, sleep, rest, follow, flee, investigate, attack, defend, return, socialize.
 * There is no player health in the game yet, so "attack" is a lunge that stops short of the player and then backs off.
 */
import { BY_ID } from './species.js';

export const STATES = ['idle', 'wander', 'eat', 'drink', 'sleep', 'rest', 'follow', 'flee', 'investigate', 'attack', 'defend', 'return', 'socialize'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const approach = (v, t, rate, dt) => v + (t - v) * Math.min(1, rate * dt);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
export const LEASH = 55;               // metres from home before an animal walks back

let nextId = 1;
export const animalIdCounter = (n) => { nextId = Math.max(nextId, n); };

export function createAnimal(sp, x, y, z, rng, { home, group = 0, leader = false, id } = {}) {
  const alt = sp.fly === 'soar' ? 16 + rng() * 14 : sp.fly === 'float' ? (sp.id === 'skywhale' ? 22 : 1 + rng() * 2.5) : sp.fly === 'flutter' ? 1 + rng() * 2.5 : 0;
  return {
    id: id ?? nextId++, sp, x, y, z, yaw: rng() * Math.PI * 2, pitch: 0, bank: 0, vy: 0,
    state: 'idle', timer: 1 + rng() * 4, t: 0, speed: 0, target: null,
    mode: sp.fly === 'soar' || sp.fly === 'flutter' || sp.fly === 'float' ? 'air' : 'ground',
    home: home ?? { x, z }, group, leader, hunger: rng() * 0.6, thirst: rng() * 0.6, cool: 0, stance: null, alt,
    orbit: rng() * 6.28, orbitR: 14 + rng() * 22, dir: rng() < 0.5 ? 1 : -1,
    leap: 8 + rng() * 25, blocked: 0, seed: rng(), lastState: 'idle',
    anim: { walk: 0, amp: 0, head: 0, sleep: 0, flap: 0, flapAmp: 0, tailPhase: 0, lunge: 0 },
  };
}

/** Walk, fly or swim one step toward a point. Returns false when the way is blocked. */
function goTo(a, ctx, tx, tz, speed, dt, ty = null) {
  const { world } = ctx, sp = a.sp;
  const want = yawTo(tx - a.x, tz - a.z), diff = wrap(want - a.yaw);
  const turn = (sp.arch === 'fish' || sp.arch === 'jelly' ? 2.2 : 5) * dt;
  a.yaw += clamp(diff, -turn, turn);
  a.bank = approach(a.bank, clamp(diff * 0.5, -0.45, 0.45), 3, dt);       // left turn (diff>0) = bank left (+)
  const align = Math.max(0, Math.cos(diff));
  const v = speed * (0.25 + 0.75 * align);
  const nx = a.x - Math.sin(a.yaw) * v * dt, nz = a.z - Math.cos(a.yaw) * v * dt;
  if (!world.loaded(nx, nz)) { a.blocked++; return false; }
  const fy = a.mode === 'ground' && !sp.water ? a.y + 1.6 : a.y + 4;
  const c = world.col(nx, nz, fy), here = world.col(a.x, a.z, fy);
  if (sp.water) {                                              // swimmers stay inside deep water
    if (!c.water || c.water - c.top < 2.2) { a.blocked++; return false; }
    a.x = nx; a.z = nz;
    const lo = c.top + 0.7, hi = c.water - 0.7;
    const goal = clamp(ty ?? a.y, lo, Math.max(lo, hi));
    a.vy = approach(a.vy, clamp((goal - a.y) * 1.5, -1.5, 1.5), 3, dt);
    a.y = clamp(a.y + a.vy * dt, lo - 0.3, Math.max(lo, hi) + 0.3);
    a.pitch = approach(a.pitch, clamp(a.vy / Math.max(0.5, v), -0.5, 0.5), 4, dt);
    return true;
  }
  if (a.mode === 'air') {
    a.x = nx; a.z = nz;
    const g = Math.max(c.top, c.water || 0);
    const goal = ty ?? (g + a.alt);
    a.vy = approach(a.vy, clamp((goal - a.y) * 1.2, -4, 4), 2.5, dt);
    a.y += a.vy * dt;
    if (a.y < g + 0.6 && sp.fly !== 'float') a.y = g + 0.6;
    a.pitch = approach(a.pitch, clamp(a.vy * 0.08, -0.5, 0.5), 3, dt);
    return true;
  }
  const wet = c.water && c.water > c.top + 0.3;
  if (wet && !sp.swim && sp.id !== 'crocodile') { a.blocked++; return false; }
  if (c.top - here.top > 1.15 || here.top - c.top > 3.2) { a.blocked++; return false; }
  a.x = nx; a.z = nz; a.blocked = 0;
  return true;
}

function settle(a, ctx, dt) {
  if (a.mode !== 'ground' || a.sp.water) return;
  const c = ctx.world.col(a.x, a.z, a.y + 1.6);
  const top = c.water && a.sp.swim ? Math.max(c.top, c.water - 0.35) : c.top;
  a.y = approach(a.y, top, 12, dt);
  if (Math.abs(a.y - top) > 3) a.y = top;
}

function pickWanderTarget(a, ctx, radius) {
  const { rng, world } = ctx, sp = a.sp;
  for (let i = 0; i < 5; i++) {
    const ang = rng() * Math.PI * 2, d = 3 + rng() * radius;
    const x = a.x - Math.sin(ang) * d, z = a.z - Math.cos(ang) * d;
    if (!world.loaded(x, z)) continue;
    const c = world.col(x, z, sp.water || a.mode === 'air' ? a.y + 6 : a.y + 2);
    if (sp.water) { if (c.water && c.water - c.top > 2.5) return { x, z, y: c.top + 1 + rng() * (c.water - c.top - 2) }; continue; }
    if (a.mode === 'ground' && c.water && !sp.swim && sp.id !== 'crocodile') continue;
    if (world.habitat && !world.habitat(sp, x, z)) continue;
    if (Math.hypot(x - a.home.x, z - a.home.z) > LEASH) continue;
    return { x, z };
  }
  return null;
}

function set(a, state, timer, target = a.target) {
  if (a.state !== state) { a.lastState = a.state; a.state = state; a.t = 0; }
  a.timer = timer; a.target = target;
}

export function stepAnimal(a, dt, ctx) {
  const sp = a.sp, { rng, player, night = 0 } = ctx;
  if (!ctx.world.loaded(a.x, a.z)) return;
  a.t += dt; a.timer -= dt; a.cool -= dt;
  a.hunger += dt / 320; a.thirst += dt / 260;
  const dp = Math.hypot(player.x - a.x, player.z - a.z), dy = Math.abs(player.y - a.y);
  const near = dp < 60 && dy < 40;
  const asleepTime = (sp.active === 'day' && night > 0.65) || (sp.active === 'night' && night < 0.3);
  let moving = false, speed = sp.speed;

  // ---- decide -------------------------------------------------------------------------------
  const playerThreat = near && sp.fear > 0 && dp < sp.fear * (player.sprint ? 1.3 : 1);
  const hunter = a.state !== 'flee' ? ctx.predatorNear?.(a) : null;
  if (a.state === 'flee') {
    if (a.timer <= 0 && dp > sp.fear * 1.4 + 3) set(a, sp.fly === 'bird' && a.mode === 'air' ? 'wander' : 'return', 4, { x: a.home.x, z: a.home.z });
  } else if (playerThreat || hunter) {
    if (sp.aggr > 0 && !hunter && a.cool <= 0 && a.stance == null) { a.stance = rng() < sp.aggr ? 'stand' : 'flee'; a.cool = 25; }
    if (a.stance === 'stand' && !hunter) set(a, sp.diet === 'carn' ? 'investigate' : 'defend', 5, { x: player.x, z: player.z });
    else {
      set(a, 'flee', 3 + rng() * 3, null);
      const from = hunter ?? player; a.flee = { x: from.x, z: from.z };
      if (sp.fly === 'bird' && a.mode === 'ground') { a.mode = 'air'; a.alt = 8 + rng() * 6; a.takeoff = 1.5; }
    }
  } else if (sp.aggr > 0 && sp.diet === 'carn' && near && dp < 16 && a.cool <= 0 && a.stance == null && !asleepTime) {
    a.stance = rng() < sp.aggr ? 'stand' : 'ignore'; a.cool = 25;
    if (a.stance === 'stand') set(a, 'investigate', 6, { x: player.x, z: player.z });
  }
  if (a.cool <= 0 && a.state !== 'attack' && a.state !== 'investigate' && a.state !== 'defend') a.stance = null;

  switch (a.state) {
    case 'flee': {
      const f = a.flee ?? player;
      const ang = yawTo(a.x - f.x, a.z - f.z);
      const tx = a.x - Math.sin(ang) * 12, tz = a.z - Math.cos(ang) * 12;
      speed = a.mode === 'air' ? (sp.flySpeed ?? 7) : sp.run;
      if (!goTo(a, ctx, tx, tz, speed, dt, sp.water ? a.y - 1.5 : null)) a.yaw += (a.seed < 0.5 ? 1 : -1) * 7 * dt;
      moving = true; break;
    }
    case 'investigate': case 'attack': {
      const tgt = a.target;
      const tx = tgt?.x ?? player.x, tz = tgt?.z ?? player.z, d = Math.hypot(tx - a.x, tz - a.z);
      if (a.state === 'investigate') {
        const chase = tgt?.id ? sp.run * 1.2 : sp.speed * 1.3;          // chasing prey: full sprint
        if (d > 6) { goTo(a, ctx, tx, tz, chase, dt, tgt?.y); moving = true; speed = chase; }
        else a.yaw += clamp(wrap(yawTo(tx - a.x, tz - a.z) - a.yaw), -3 * dt, 3 * dt);
        if (d < 8 && a.stance === 'stand' && (tgt?.id || (a.timer < 4 && sp.aggr > 0.2))) set(a, 'attack', 1.6, a.target);
        if (a.timer <= 0) { a.cool = 20; set(a, 'return', 5, { x: a.home.x, z: a.home.z }); }
      } else {
        a.anim.lunge = Math.min(1, a.anim.lunge + dt * 4);
        if (d > 2.2) { const v = tgt?.id ? sp.run * 1.2 : sp.run; goTo(a, ctx, tx, tz, v, dt, tgt?.y); moving = true; speed = v; }
        if (tgt?.id && d <= 3 && ctx.onCatch) ctx.onCatch(a, tgt);
        if (a.timer <= 0 || d <= 2.4) { a.cool = 20; a.stance = null; set(a, 'return', 6, { x: a.home.x, z: a.home.z }); }
      }
      break;
    }
    case 'defend': {
      a.yaw += clamp(wrap(yawTo(player.x - a.x, player.z - a.z) - a.yaw), -4 * dt, 4 * dt);
      a.anim.lunge = approach(a.anim.lunge, dp < 8 ? 1 : 0, 6, dt);
      if (dp < 5 && a.timer > 1.2 && dp > 2.5) { goTo(a, ctx, player.x, player.z, sp.run * 0.8, dt); moving = true; speed = sp.run * 0.8; }
      if (dp > 14 || a.timer <= 0) { a.cool = 25; set(a, 'return', 5, { x: a.home.x, z: a.home.z }); }
      break;
    }
    case 'sleep': if (!asleepTime || dp < 7) set(a, 'idle', 1 + rng() * 3); break;
    case 'eat': if (a.timer <= 0) { a.hunger = 0; set(a, 'idle', 1 + rng() * 3); } break;
    case 'drink': {
      const t = a.target;
      if (!a.drinking) {
        if (t && Math.hypot(t.x - a.x, t.z - a.z) > 1.6 && a.timer > 0) { if (!goTo(a, ctx, t.x, t.z, sp.speed, dt)) set(a, 'idle', 2); moving = true; }
        else { a.drinking = true; a.timer = 5; }
      } else if (a.timer <= 0) { a.drinking = false; a.thirst = 0; set(a, 'idle', 2); }
      break;
    }
    case 'rest': if (a.timer <= 0) set(a, 'idle', 1 + rng() * 3); break;
    case 'socialize': {
      const m = ctx.mateNear?.(a);
      if (m) a.yaw += clamp(wrap(yawTo(m.x - a.x, m.z - a.z) - a.yaw), -2 * dt, 2 * dt);
      if (a.timer <= 0) set(a, 'idle', 2 + rng() * 3);
      break;
    }
    case 'follow': case 'return': case 'wander': {
      const t = a.target;
      if (!t || a.timer <= 0) { set(a, 'idle', 1.5 + rng() * 4); break; }
      const d = Math.hypot(t.x - a.x, t.z - a.z);
      if (d < 1.2) { set(a, 'idle', 1 + rng() * 4); break; }
      speed = a.state === 'return' ? sp.speed * 1.2 : sp.speed;
      const fast = a.mode === 'air' && sp.flySpeed ? sp.flySpeed * (sp.fly === 'bird' ? 1 : 0.8) : speed;
      if (!goTo(a, ctx, t.x, t.z, fast, dt, t.y) && a.blocked > 4) { a.blocked = 0; set(a, 'idle', 0.5); }
      moving = true; break;
    }
    default: break;
  }

  // ---- idle: pick the next thing ------------------------------------------------------------
  if (a.state === 'idle' && a.timer <= 0) {
    const leader = ctx.leaderOf?.(a);
    const homeD = Math.hypot(a.x - a.home.x, a.z - a.home.z);
    const freeFly = sp.fly === 'soar' || sp.fly === 'float' || sp.fly === 'flutter';
    if (asleepTime && !freeFly && !sp.water && a.mode === 'ground') set(a, 'sleep', 30 + rng() * 40);
    else if (sp.fly === 'bird' && a.mode === 'air') { a.mode = 'ground'; a.alt = 0; set(a, 'idle', 3); }
    else if (homeD > LEASH * 0.8 || (ctx.world.habitat && !sp.water && !ctx.world.habitat(sp, a.x, a.z))) set(a, 'return', 14, { x: a.home.x, z: a.home.z });
    else if (leader && Math.hypot(leader.x - a.x, leader.z - a.z) > 7) set(a, 'follow', 9, { x: leader.x + (a.seed - 0.5) * 6, z: leader.z + (a.seed - 0.5) * 6, y: leader.y });
    else if (a.thirst > 1 && !sp.water && !freeFly) {
      const w = ctx.world.findWater?.(a.x, a.z, 24);
      if (w) set(a, 'drink', 20, w); else a.thirst = 0.5;
    } else if (a.hunger > 0.8 && sp.diet !== 'none' && sp.diet !== 'carn' && a.mode === 'ground' && !sp.water && !freeFly) set(a, 'eat', 6 + rng() * 5);
    else {
      const r = rng(), mate = ctx.mateNear?.(a);
      if (mate && r < 0.18 && a.mode === 'ground' && !sp.water) set(a, 'socialize', 3 + rng() * 3);
      else if (r < 0.2 && a.mode === 'ground' && !sp.water && !freeFly) set(a, 'rest', 3 + rng() * 5);
      else {
        const air = a.mode === 'air' || sp.water || sp.fly === 'float';
        const t = pickWanderTarget(a, ctx, air ? 18 : 12);
        if (sp.fly === 'bird' && a.mode === 'ground' && rng() < 0.22) { a.mode = 'air'; a.alt = 6 + rng() * 6; set(a, 'wander', 10 + rng() * 8, pickWanderTarget(a, ctx, 25) ?? t); }
        else if (t) set(a, 'wander', 14, t);
        else set(a, 'idle', 2);
      }
    }
  }

  // ---- special movement ---------------------------------------------------------------------
  if (sp.fly === 'soar') {                                  // circle above home, never lands
    a.orbit += a.dir * (sp.flySpeed * 0.8 / a.orbitR) * dt;
    const tx = a.home.x + Math.cos(a.orbit) * a.orbitR, tz = a.home.z + Math.sin(a.orbit) * a.orbitR;
    const g = ctx.world.col(a.x, a.z, a.y + 4), goal = Math.max(g.top, g.water || 0) + a.alt;
    const want = yawTo(tx - a.x, tz - a.z), diff = wrap(want - a.yaw);
    const before = a.yaw;
    a.yaw += clamp(diff, -2.2 * dt, 2.2 * dt);
    a.bank = approach(a.bank, clamp(wrap(a.yaw - before) / dt * 0.6, -0.5, 0.5), 3, dt);   // yaw up (left turn) = bank left (+)
    a.x -= Math.sin(a.yaw) * sp.flySpeed * dt; a.z -= Math.cos(a.yaw) * sp.flySpeed * dt; a.y = approach(a.y, goal, 0.8, dt);
    moving = true; speed = sp.flySpeed;
    a.state = 'wander';
  } else if (sp.fly === 'float' || sp.fly === 'flutter') {
    if (a.state === 'wander' && sp.fly === 'flutter') a.yaw += Math.sin(a.t * 3 + a.seed * 9) * 1.5 * dt;
    const g = ctx.world.col(a.x, a.z, a.y + 6), base = Math.max(g.top, g.water || 0);
    const bob = sp.fly === 'flutter' ? Math.sin(a.t * 2 + a.seed * 7) * 0.6 : 0;
    a.y = approach(a.y, sp.id === 'skywhale' ? a.home.y : base + a.alt + bob, 1.4, dt);
    moving = a.state !== 'idle';
    if (sp.fly === 'float' && a.mode === 'air') a.speed = approach(a.speed, moving ? speed : 0, 4, dt);
  }
  if (sp.water && sp.leaps && a.state !== 'flee') {         // dolphins leap clear of the surface now and then
    a.leap -= dt;
    const c = ctx.world.col(a.x, a.z, a.y + 6);
    if (a.leap <= 0 && c.water && c.water - a.y < 10) { a.vy = clamp(Math.sqrt(40 * (c.water - a.y + 2.2)), 8, 16); a.leap = 14 + rng() * 25; a.leaping = true; }
    if (a.leaping) {
      a.vy -= 20 * dt; a.y += a.vy * dt; a.pitch = clamp(a.vy * 0.09, -0.9, 0.9);
      a.x -= Math.sin(a.yaw) * sp.speed * 1.5 * dt; a.z -= Math.cos(a.yaw) * sp.speed * 1.5 * dt;
      if (a.y < (c.water || 0) - 0.8 && a.vy < 0) { a.leaping = false; a.vy = 0; }
    }
  }
  if (a.takeoff > 0) a.takeoff -= dt;
  settle(a, ctx, dt);
  if (a.mode === 'ground' && !sp.water) a.bank = approach(a.bank, 0, 5, dt);
  a.speed = approach(a.speed, moving ? speed : 0, 6, dt);
  animate(a, dt, moving, sp);
}

function animate(a, dt, moving, sp) {
  const m = a.anim, air = a.mode === 'air' || sp.fly === 'soar' || sp.fly === 'float';
  m.walk += a.speed * dt * (sp.arch === 'fish' || sp.arch === 'jelly' ? 3.2 : sp.hop ? 2.6 : 2.2);
  m.amp = approach(m.amp, clamp(a.speed / Math.max(0.5, sp.speed), 0, 1.4) * (moving ? 1 : 0), 6, dt);
  const headTarget = (a.state === 'eat' || (a.state === 'drink' && a.drinking)) ? 1 : a.state === 'sleep' ? 0.6 : 0;
  m.head = approach(m.head, headTarget, 4, dt);
  m.sleep = approach(m.sleep, a.state === 'sleep' ? 1 : 0, 2, dt);
  m.flapAmp = approach(m.flapAmp, air ? (sp.fly === 'soar' && a.state !== 'flee' ? 0.15 : 1) : 0, 5, dt);
  m.flap += dt * (sp.fly === 'flutter' ? 22 : sp.fly === 'soar' ? 4 : 14);
  m.tailPhase += dt * (1.5 + a.speed);
  if (a.state !== 'attack' && a.state !== 'defend') m.lunge = approach(m.lunge, 0, 3, dt);
}

export function serializeAnimal(a) { return { id: a.id, s: a.sp.id, x: +a.x.toFixed(1), y: +a.y.toFixed(1), z: +a.z.toFixed(1), yaw: +a.yaw.toFixed(2) }; }
export function restoreAnimal(o, rng) { const sp = BY_ID[o.s]; if (!sp) return null; const a = createAnimal(sp, o.x, o.y, o.z, rng, { id: o.id }); a.yaw = o.yaw ?? 0; return a; }
