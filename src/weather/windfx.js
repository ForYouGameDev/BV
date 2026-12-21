/**
 * Wind you can see: flowing translucent streaks, drifting pollen, and tumbling leaves.
 * Everything is computed on the GPU, anchored in the world and wrapped around the camera.
 */
import * as THREE from 'three';

export const STREAKS = [150, 400, 800, 1400];
export const MOTES = [100, 300, 600, 1000];
export const LEAVES = [10, 28, 56, 100];
const SEGMENTS = 10;

const COMMON = /* glsl */`
uniform vec3 uCam; uniform vec3 uBox; uniform float uTime, uVis, uPx, uSpeed; uniform vec2 uFlow, uDrift;
varying float vAlpha;
float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
`;

const STREAK_VERTEX = /* glsl */`
attribute vec4 aSeed; attribute float aU;
${COMMON}
void main() {
  float life = fract(aSeed.z + uTime * 0.08 * (0.7 + aSeed.x * 0.6));
  vec2 dir = uFlow; vec2 perp = vec2(-dir.y, dir.x);
  float len = (3.5 + uSpeed * 0.45) * (0.6 + aSeed.y);
  vec3 base = vec3(aSeed.x, aSeed.w, aSeed.y) * uBox;
  base.xz += uDrift * (0.6 + 0.8 * aSeed.x);
  vec3 rel = mod(base - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  float u = aU;
  float wob = sin(u * 8.0 + uTime * (1.5 + aSeed.x * 2.0) + aSeed.y * 30.0) * (0.35 + 0.5 * u) * (0.5 + aSeed.z);
  float wobY = sin(u * 6.2831 + uTime * 1.7 + aSeed.z * 20.0) * 0.35 + 0.3 * sin(uTime * 0.7 + aSeed.x * 10.0);
  vec3 p = uCam + rel + vec3(dir.x * -len * u + perp.x * wob, wobY, dir.y * -len * u + perp.y * wob);
  float dist = length(p - uCam);
  vAlpha = uVis * sin(u * 3.14159) * sin(life * 3.14159) * (1.0 - smoothstep(0.35 * uBox.x, 0.5 * uBox.x, dist)) * smoothstep(1.0, 4.0, dist) * 0.65;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const STREAK_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uColor; varying float vAlpha;
void main() { gl_FragColor = vec4(uColor, vAlpha); }`;

const MOTE_VERTEX = /* glsl */`
uniform float uSize;
${COMMON}
void main() {
  vec3 b = position;
  vec3 raw = b * uBox;
  raw.xz += uDrift * (0.3 + 0.4 * b.y);
  raw.y += sin(uTime * 0.8 + b.x * 50.0) * 0.6;
  raw.x += sin(uTime * 0.5 + b.z * 30.0) * 0.7;
  vec3 rel = mod(raw - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uPx / max(dist, 0.1) * (0.6 + b.y), 1.5, 8.0);
  float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + b.x * 2.0) + b.z * 60.0);
  vAlpha = uVis * twinkle * (1.0 - smoothstep(0.35 * uBox.x, 0.5 * uBox.x, length(rel))) * smoothstep(0.8, 3.0, dist);
}`;
const MOTE_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uColor; varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor, a * a * vAlpha);
}`;

const LEAF_VERTEX = /* glsl */`
uniform float uSize; uniform float uCount;
varying float vKind; varying float vRot;
${COMMON}
void main() {
  vec3 b = position;
  if (b.y > uVis) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; gl_PointSize = 0.0; return; }
  float s = b.x * 97.0 + b.z * 31.0;
  vec3 raw = b * uBox;
  raw.xz += uDrift * (0.9 + 0.4 * h11(s));
  float spin = uTime * (1.4 + h11(s + 3.0)) + s;
  raw.x += cos(spin) * (0.5 + h11(s + 5.0));              // leaves swirl as they travel
  raw.z += sin(spin) * (0.5 + h11(s + 5.0));
  raw.y += sin(uTime * 0.9 + s) * 1.2;
  vec3 rel = mod(raw - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uPx / max(dist, 0.1), 3.0, 30.0);
  vKind = h11(s + 11.0); vRot = uTime * (1.0 + h11(s + 7.0) * 2.0) + s;
  vAlpha = (1.0 - smoothstep(0.35 * uBox.x, 0.5 * uBox.x, length(rel))) * smoothstep(1.0, 4.0, dist);
}`;
const LEAF_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uLight; varying float vKind; varying float vRot; varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float cs = cos(vRot), sn = sin(vRot);
  vec2 p = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  float shape = (p.x * p.x) / 0.18 + (p.y * p.y) / 0.025;       // a long oval
  if (shape > 1.0) discard;
  vec3 col = vKind < 0.4 ? vec3(0.33, 0.58, 0.2) : vKind < 0.65 ? vec3(0.62, 0.7, 0.2) : vKind < 0.85 ? vec3(0.85, 0.5, 0.15) : vec3(0.45, 0.28, 0.14);
  col *= 0.8 + 0.4 * smoothstep(0.0, 1.0, 1.0 - shape);
  col = mix(col, col * 0.6, step(abs(p.y), 0.008) * step(abs(p.x), 0.4));   // centre vein
  gl_FragColor = vec4(col * uLight, vAlpha);
}`;

function seeds(count, size) {
  const out = new Float32Array(count * size);
  let s = 55555;
  for (let i = 0; i < out.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = s / 4294967296; }
  return out;
}

export function createWindFx(scene, quality = 1, density = 1) {
  const common = (box) => ({
    uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uTime: { value: 0 }, uVis: { value: 0 },
    uPx: { value: 500 }, uSpeed: { value: 0 }, uFlow: { value: new THREE.Vector2(1, 0) }, uDrift: { value: new THREE.Vector2() },
    uColor: { value: new THREE.Color(1, 1, 1) },
  });
  const streakU = common(new THREE.Vector3(80, 24, 80));
  const moteU = { ...common(new THREE.Vector3(60, 26, 60)), uSize: { value: 0.05 } };
  const leafU = { ...common(new THREE.Vector3(70, 20, 70)), uSize: { value: 0.28 }, uCount: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } };
  let streaks, motes, leaves, drift = new THREE.Vector2(), time = 0;

  function build(q, d) {
    dispose();
    const n = Math.max(40, Math.round(STREAKS[q] * d));
    const verts = n * SEGMENTS * 2;
    const seed = seeds(n, 4), aSeed = new Float32Array(verts * 4), aU = new Float32Array(verts);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < SEGMENTS; j++) {
        for (let k = 0; k < 2; k++) {
          const v = (i * SEGMENTS + j) * 2 + k;
          aSeed.set(seed.subarray(i * 4, i * 4 + 4), v * 4);
          aU[v] = (j + k) / SEGMENTS;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    streaks = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT, uniforms: streakU, transparent: true, depthWrite: false, fog: false,
    }));

    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(seeds(Math.max(40, Math.round(MOTES[q] * d)), 3), 3));
    motes = new THREE.Points(mg, new THREE.ShaderMaterial({
      vertexShader: MOTE_VERTEX, fragmentShader: MOTE_FRAGMENT, uniforms: moteU, transparent: true, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending,
    }));

    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(seeds(Math.max(6, Math.round(LEAVES[q] * d)), 3), 3));
    leaves = new THREE.Points(lg, new THREE.ShaderMaterial({
      vertexShader: LEAF_VERTEX, fragmentShader: LEAF_FRAGMENT, uniforms: leafU, transparent: true, depthWrite: false, fog: false,
    }));
    for (const o of [streaks, motes, leaves]) { o.frustumCulled = false; o.renderOrder = 6; scene.add(o); }
  }
  function dispose() {
    for (const o of [streaks, motes, leaves]) if (o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    streaks = motes = leaves = null;
  }
  build(quality, density);

  return {
    counts: () => ({
      streaks: streaks.geometry.attributes.aU.count / (SEGMENTS * 2),
      motes: motes.geometry.attributes.position.count, leaves: leaves.geometry.attributes.position.count,
    }),
    rebuild: build,
    /** s: { camera, windX, windZ, speed, light [r,g,b], sunLit [r,g,b], daylight 0-1, px, show { streaks, motes, leaves } } */
    update(dt, s) {
      time += dt;
      drift.x += s.windX * dt * 0.9; drift.y += s.windZ * dt * 0.9;
      const flow = new THREE.Vector2(s.windX, s.windZ);
      const speed = flow.length();
      if (speed > 0.01) flow.divideScalar(speed); else flow.set(1, 0);
      const vis = THREE.MathUtils.smoothstep(speed, 3, 15);
      for (const u of [streakU, moteU, leafU]) {
        u.uCam.value.copy(s.camera.position); u.uTime.value = time; u.uDrift.value.copy(drift);
        u.uPx.value = s.px; u.uSpeed.value = speed; u.uFlow.value.copy(flow);
      }
      streaks.visible = s.show.streaks && vis > 0.02;
      streakU.uVis.value = vis;
      streakU.uColor.value.setRGB(...s.light.map((c) => Math.min(1, c * 0.9 + 0.1)));

      motes.visible = s.show.motes && s.daylight > 0.05;
      moteU.uVis.value = 0.55 * s.daylight * (1 - Math.min(1, speed / 25) * 0.5);
      moteU.uColor.value.setRGB(...s.sunLit.map((c) => c * 0.9));

      leaves.visible = s.show.leaves && (vis > 0.02 || s.alwaysLeaves);
      leafU.uVis.value = Math.max(vis, s.alwaysLeaves ? 0.1 : 0);   // share of leaves that are shown
      leafU.uLight.value.setRGB(...s.light);
    },
    dispose,
  };
}
