/** Lightning bolts (jagged glowing lines) and the flash of light they cast over the whole scene. */
import * as THREE from 'three';

const MAX_SEGMENTS = 320;
const pulse = (age) => Math.max(
  Math.exp(-age / 0.06),
  age > 0.13 ? 0.7 * Math.exp(-(age - 0.13) / 0.07) : 0,
  age > 0.3 ? 0.45 * Math.exp(-(age - 0.3) / 0.1) : 0,
);

function jagged(from, to, rnd, iterations = 5, spread = 0.18) {
  let points = [from, to];
  let amount = from.distanceTo(to) * spread;
  for (let i = 0; i < iterations; i++) {
    const next = [];
    for (let k = 0; k < points.length - 1; k++) {
      const a = points[k], b = points[k + 1];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.x += (rnd() - 0.5) * amount; mid.z += (rnd() - 0.5) * amount;
      next.push(a, mid);
    }
    next.push(points[points.length - 1]);
    points = next;
    amount *= 0.55;
  }
  return points;
}

export function createLightning(scene) {
  const bolts = [0, 1, 2].map(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_SEGMENTS * 6), 3));
    geometry.setDrawRange(0, 0);
    const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
      color: 0xd8e6ff, transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));
    line.frustumCulled = false;
    line.renderOrder = 7;
    scene.add(line);
    return { line, age: 99, amp: 0 };
  });
  let next = 0;
  const rnd = Math.random;

  return {
    activeBolts: () => bolts.filter((b) => b.age < 0.9).length,
    /** Strike at world (x, z) from cloud height topY down to groundY. amp is the flash strength 0-1. */
    strike({ x, z, topY = 135, groundY = 30, amp = 1 }) {
      const bolt = bolts[next++ % bolts.length];
      const main = jagged(new THREE.Vector3(x, topY, z), new THREE.Vector3(x + (rnd() - 0.5) * 20, groundY, z + (rnd() - 0.5) * 20), rnd);
      const lines = [main];
      for (let b = 0; b < 3; b++) {   // side branches
        const start = main[Math.floor(rnd() * main.length * 0.7) + 2] ?? main[3];
        const end = start.clone().add(new THREE.Vector3((rnd() - 0.5) * 70, -20 - rnd() * 45, (rnd() - 0.5) * 70));
        lines.push(jagged(start, end, rnd, 3, 0.25));
      }
      const pos = bolt.line.geometry.attributes.position;
      let n = 0;
      // Three slightly offset copies make the 1 pixel line look thicker.
      for (const [ox, oz] of [[0, 0], [0.5, 0], [0, 0.5]]) {
        for (const pts of lines) {
          for (let i = 0; i < pts.length - 1 && n < MAX_SEGMENTS; i++, n++) {
            pos.setXYZ(n * 2, pts[i].x + ox, pts[i].y, pts[i].z + oz);
            pos.setXYZ(n * 2 + 1, pts[i + 1].x + ox, pts[i + 1].y, pts[i + 1].z + oz);
          }
        }
      }
      pos.needsUpdate = true;
      bolt.line.geometry.setDrawRange(0, n * 2);
      bolt.age = 0;
      bolt.amp = amp;
    },
    /** Returns the current flash level, 0 to 1. */
    update(dt) {
      let flash = 0;
      for (const bolt of bolts) {
        bolt.age += dt;
        const p = bolt.age < 0.9 ? pulse(bolt.age) : 0;
        bolt.line.material.opacity = Math.min(1, p * 1.4);
        bolt.line.visible = p > 0.01;
        flash = Math.max(flash, p * bolt.amp);
      }
      return flash;
    },
    dispose() {
      for (const { line } of bolts) { scene.remove(line); line.geometry.dispose(); line.material.dispose(); }
    },
  };
}
