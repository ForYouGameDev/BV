/** Tornado movement and its wind field. Pure maths: drawing is in tornado-visual.js. */
export const TORNADO = {
  coreRadius: 10,    // distance of the strongest wind from the centre
  influence: 230,    // wind is zero beyond this distance
  height: 125,       // funnel height in blocks
  baseRadius: 2.5, topRadius: 40,
  maxWind: 36,       // peak tangential speed in m/s at intensity 1
  buildUp: 12, fadeOut: 8,   // seconds to form and to dissipate
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createTornado({ x = 0, z = 0, heading = 0, speed = 5, target = 1, lifetime = Infinity } = {}) {
  return { active: true, x, z, heading, speed, intensity: 0, target, age: 0, lifetime, dying: false };
}

/** Advances position and strength. rng() must return 0..1. */
export function stepTornado(t, dt, rng) {
  if (!t.active) return;
  t.age += dt;
  if (t.age > t.lifetime) t.dying = true;
  // The path bends slowly instead of jittering.
  t.heading += (Math.sin(t.age * 0.11 + t.speed) * 0.12 + (rng() - 0.5) * 0.25) * dt;
  t.x += Math.cos(t.heading) * t.speed * dt;
  t.z += Math.sin(t.heading) * t.speed * dt;
  const goal = t.dying ? 0 : t.target;
  const rate = goal > t.intensity ? 1 / TORNADO.buildUp : 1 / TORNADO.fadeOut;
  t.intensity += Math.max(-rate * dt, Math.min(rate * dt, goal - t.intensity));
  if (t.dying && t.intensity <= 0.001) t.active = false;
}

/** Air velocity (m/s) at a point: spinning around the centre, drawn inward, rising near the core. */
export function vortexWind(t, x, y, z) {
  if (!t?.active || t.intensity <= 0) return { x: 0, y: 0, z: 0 };
  const dx = x - t.x, dz = z - t.z, r = Math.hypot(dx, dz) || 1e-6;
  const { coreRadius: rc, influence, maxWind } = TORNADO;
  if (r >= influence) return { x: 0, y: 0, z: 0 };
  const tangential = maxWind * t.intensity * (r < rc ? r / rc : rc / r) * smooth(influence, influence * 0.5, r);
  const inward = -0.4 * tangential;
  const lift = 9 * t.intensity * Math.exp(-((r / (rc * 1.4)) ** 2)) * smooth(TORNADO.height + 20, TORNADO.height - 20, y - 0);
  return {
    x: (-dz / r) * tangential + (dx / r) * inward,
    y: lift,
    z: (dx / r) * tangential + (dz / r) * inward,
  };
}

export const funnelRadius = (h) => TORNADO.baseRadius + (TORNADO.topRadius - TORNADO.baseRadius) * Math.pow(Math.min(1, Math.max(0, h / TORNADO.height)), 1.7);
