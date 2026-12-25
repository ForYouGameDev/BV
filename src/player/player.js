/** First-person movement: walking, sprinting, crouching, jumping, swimming. */
import { BLOCKS, ID } from '../blocks/registry.js';
import { collides, moveAndCollide } from './physics.js';
import { updateSwim, SWIM_DEFAULTS } from './swim.js';

const SPEED = { walk: 4.3, sprint: 6.4, crouch: 1.6 };
const GRAVITY = 28;
const JUMP = 8.6;

export function createPlayer(spawn) {
  return {
    pos: { ...spawn }, spawn: { ...spawn },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0, pitch: 0,
    onGround: false, crouching: false, height: 1.8, eye: 1.62,
    flying: false, flySpeed: 10,          // test flight: Jump goes up, Crouch goes down
    drift: { x: 0, y: 0, z: 0 },           // wind and tornado push in m/s, set by the environment
  };
}

export function lookDirection({ yaw, pitch }) {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

export function look(player, dx, dy) {
  player.yaw -= dx;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - dy));
}

/** input: { forward, strafe, jump, sprint, crouch }. While flying, jump rises and crouch descends. */
export function updatePlayer(player, input, voxels, dt, opts = {}) {
  const { pos, vel } = player;
  if (!voxels.isLoaded(Math.floor(pos.x), Math.floor(pos.z))) return;

  // Only stand up again if there is head room.
  const crouchKey = input.crouch && !player.flying;
  player.crouching = crouchKey || (player.crouching && !player.flying && collides(voxels, pos, 1.8));
  player.height = player.crouching ? 1.5 : 1.8;
  const eyeTarget = player.crouching ? 1.32 : 1.62;
  player.eye += (eyeTarget - player.eye) * Math.min(1, dt * 14);

  // Swimming (state machine, buoyancy, shore-exit assist) lives in swim.js; it returns true when it moved the player.
  if (!player.flying && updateSwim(player, input, voxels, dt, { ...SWIM_DEFAULTS, ...opts.swim })) {
    if (pos.y < -20) { Object.assign(pos, player.spawn); vel.x = vel.y = vel.z = 0; }
    return;
  }
  // Wading in shallow water: walk, a little slower.
  const inWater = Boolean(player.swim && player.swim.depth > 0.05);
  const speed = player.flying ? player.flySpeed * (input.sprint ? 2.5 : 1)
    : (player.crouching ? SPEED.crouch : input.sprint && input.forward > 0 ? SPEED.sprint : SPEED.walk) * (inWater ? 0.75 : 1);

  const length = Math.max(1, Math.hypot(input.forward, input.strafe));
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  const targetX = (-sin * input.forward + cos * input.strafe) / length * speed;
  const targetZ = (-cos * input.forward - sin * input.strafe) / length * speed;
  // Ice is slippery: you keep your speed and turn slowly.
  const slick = player.onGround && !player.flying && BLOCKS[voxels.get(Math.floor(pos.x), Math.floor(pos.y - 0.05), Math.floor(pos.z))]?.slippery;
  const grip = Math.min(1, dt * (player.flying ? 6 : slick ? 1.4 : player.onGround ? 14 : 5));
  vel.x += (targetX - vel.x) * grip;
  vel.z += (targetZ - vel.z) * grip;

  if (player.flying) {
    const rise = ((input.jump ? 1 : 0) - (input.crouch ? 1 : 0)) * speed * (input.sprint ? 0.6 : 1);
    vel.y += (rise - vel.y) * Math.min(1, dt * 6);
  } else {
    vel.y = Math.max(-50, vel.y - GRAVITY * dt);
    if (input.jump && player.onGround) vel.y = JUMP;
  }

  const grounded = player.onGround && !player.flying ? 0.6 : 1;   // wind grips you less when you are flying
  const d = player.drift;
  const hit = moveAndCollide(voxels, pos, { x: (vel.x + d.x * grounded) * dt, y: (vel.y + d.y) * dt, z: (vel.z + d.z * grounded) * dt },
    player.height, player.crouching && player.onGround && vel.y <= 0);
  player.onGround = hit.y && vel.y + d.y <= 0;
  if (hit.x) vel.x = 0;
  if (hit.y) vel.y = 0;
  if (hit.z) vel.z = 0;

  if (pos.y < -20) { Object.assign(pos, player.spawn); vel.x = vel.y = vel.z = 0; }
}
