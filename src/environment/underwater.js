/**
 * Underwater look: fog replaces the atmosphere when the camera is in water (blends in/out smoothly), darker and
 * shorter-sighted the deeper you are, plus drifting particles and rising air bubbles (one Points object, a few
 * hundred vertices at most). No full-screen post-processing, so it is cheap on phones.
 * Depth zones come from the real water column above the camera (see swim.js ZONES).
 */
import * as THREE from 'three';
import { ID } from '../blocks/registry.js';
import { surfaceY, zoneAt } from '../player/swim.js';

const PARTICLES = { OFF: 0, LOW: 36, MEDIUM: 90, HIGH: 170 };
const SHALLOW = new THREE.Color(0x2f9fb8), DEEP = new THREE.Color(0x061a3a), tmp = new THREE.Color();

export function createUnderwater({ scene, camera, voxels: getVoxels }) {
  let amount = 0, level = 'MEDIUM', enabled = true, viewScale = 1, count = 0, points = null;
  const info = { depth: 0, zone: zoneAt(0), under: false, amount: 0 };
  const spare = { bubbles: [] };

  function build(n) {
    if (points) { points.removeFromParent(); points.geometry.dispose(); points.material.dispose(); points = null; }
    count = n; if (!n) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 24; pos[i * 3 + 1] = (Math.random() - 0.5) * 14; pos[i * 3 + 2] = (Math.random() - 0.5) * 24; seed[i] = Math.random(); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.userData.seed = seed;
    points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfeeff, size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    points.frustumCulled = false; points.visible = false; points.renderOrder = 3; scene.add(points);
  }
  build(PARTICLES[level]);

  return {
    info,
    configure({ effects = true, particles = 'MEDIUM', viewDistance = 1 } = {}) {
      enabled = effects; viewScale = viewDistance;
      if (particles !== level) { level = particles; build(effects ? PARTICLES[level] ?? 0 : 0); }
      else if (!effects && points) points.visible = false;
    },
    /** Call after env.update() every frame. Returns the 0..1 underwater amount. */
    update(dt, { sunLight = 1 } = {}) {
      const voxels = getVoxels();
      const p = camera.position;
      const under = enabled && voxels.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === ID.water;
      amount += ((under ? 1 : 0) - amount) * Math.min(1, dt * 5);
      info.under = under; info.amount = amount;
      if (under) { const s = surfaceY(voxels, p.x, p.y, p.z); info.depth = s === null ? 0 : Math.max(0, s - p.y); info.zone = zoneAt(info.depth); }
      else if (amount < 0.02) { info.depth = 0; info.zone = zoneAt(0); }
      if (amount < 0.005) { if (points) points.visible = false; return 0; }

      const light = info.zone.light, dk = Math.exp(-info.depth * 0.055) * (0.55 + 0.45 * sunLight);
      tmp.copy(SHALLOW).lerp(DEEP, Math.min(1, info.depth / 26)).multiplyScalar(Math.max(0.12, dk));
      const f = scene.fog, bg = scene.background;
      f.color.lerp(tmp, amount); if (bg?.isColor) bg.copy(f.color);
      const far = (34 * light + 14) * viewScale;                          // visibility: ~48 m near the surface, ~16 m in the dark
      f.near += (0.5 - f.near) * amount; f.far += (far - f.far) * amount;

      if (points && count) {
        points.visible = true; points.position.copy(p);
        const a = points.geometry.attributes.position, seed = points.geometry.userData.seed;
        for (let i = 0; i < count; i++) {
          let y = a.getY(i) + dt * (0.15 + seed[i] * 0.5);                 // slow rise, like marine snow in reverse + bubbles
          let x = a.getX(i) + Math.sin(performance.now() * 0.0003 + i) * dt * 0.1;
          if (y > 7) y = -7; a.setXYZ(i, x, y, a.getZ(i));
        }
        a.needsUpdate = true;
        points.material.opacity = 0.55 * amount * Math.max(0.35, light);
      }
      return amount;
    },
    dispose() { build(0); },
  };
}
