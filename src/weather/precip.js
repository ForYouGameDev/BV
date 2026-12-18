/**
 * Rain and snow. All motion is computed on the GPU from a handful of uniforms, so
 * thousands of particles cost almost nothing on the CPU. Particles wrap around the camera.
 */
import * as THREE from 'three';

export const RAIN_COUNT = [1200, 3000, 6000, 10000];
export const SNOW_COUNT = [800, 2000, 4000, 7000];
const BOX = new THREE.Vector3(44, 32, 44);

const COMMON = /* glsl */`
uniform vec3 uCam; uniform vec3 uBox; uniform float uTime, uFall, uDensity, uAlpha; uniform vec2 uDrift, uSlant;
varying float vAlpha;
`;

const RAIN_VERTEX = /* glsl */`
attribute float aEnd; uniform float uLen;
${COMMON}
void main() {
  vec3 b = position;
  if (fract(b.x * 91.7 + b.z * 37.3) > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; return; }
  float speed = 0.85 + 0.3 * fract(b.x * 13.7 + b.z * 7.1);
  vec3 raw = b * uBox;
  raw.y -= uTime * uFall * speed;
  raw.xz += uDrift * speed;
  vec3 rel = mod(raw - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 dir = normalize(vec3(uSlant.x, -uFall, uSlant.y));
  vec3 p = uCam + rel - dir * uLen * (1.0 - aEnd);
  float dist = length(rel);
  vAlpha = uAlpha * mix(0.05, 1.0, aEnd) * (1.0 - smoothstep(0.38 * uBox.x, 0.5 * uBox.x, dist)) * smoothstep(0.6, 2.5, dist);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RAIN_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uColor; varying float vAlpha;
void main() { gl_FragColor = vec4(uColor, vAlpha); }`;

const SNOW_VERTEX = /* glsl */`
uniform float uSize, uPx;
${COMMON}
void main() {
  vec3 b = position;
  if (fract(b.x * 91.7 + b.z * 37.3) > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; gl_PointSize = 0.0; return; }
  float speed = 0.6 + 0.8 * fract(b.x * 11.3 + b.z * 5.7);
  vec3 raw = b * uBox;
  raw.y -= uTime * uFall * speed;
  raw.xz += uDrift * (0.5 + 0.5 * speed);
  raw.x += sin(uTime * 1.3 + b.z * 40.0) * 0.6;       // flakes flutter as they fall
  raw.z += cos(uTime * 1.1 + b.x * 40.0) * 0.6;
  vec3 rel = mod(raw - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uPx / max(dist, 0.1) * (0.6 + 0.8 * fract(b.y * 17.3)), 1.5, 14.0);
  vAlpha = uAlpha * (1.0 - smoothstep(0.38 * uBox.x, 0.5 * uBox.x, length(rel))) * smoothstep(0.4, 1.5, dist);
}`;
const SNOW_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uColor; varying float vAlpha;
void main() {
  float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(uColor, a * vAlpha);
}`;

function randomCloud(count, perItem) {
  const out = new Float32Array(count * perItem * 3);
  let s = 987654321;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < count; i++) {
    const x = rnd(), y = rnd(), z = rnd();
    for (let k = 0; k < perItem; k++) out.set([x, y, z], (i * perItem + k) * 3);
  }
  return out;
}

export function createPrecip(scene, quality = 1) {
  const shared = () => ({
    uCam: { value: new THREE.Vector3() }, uBox: { value: BOX.clone() }, uTime: { value: 0 },
    uDensity: { value: 0 }, uAlpha: { value: 0.4 }, uDrift: { value: new THREE.Vector2() }, uSlant: { value: new THREE.Vector2() },
    uColor: { value: new THREE.Color(0.8, 0.85, 1) },
  });
  let rain = null, snow = null;
  const rainU = { ...shared(), uFall: { value: 24 }, uLen: { value: 1 } };
  const snowU = { ...shared(), uFall: { value: 2.2 }, uSize: { value: 0.075 }, uPx: { value: 500 } };
  let driftX = 0, driftZ = 0, time = 0;

  function build(q, density) {
    dispose();
    const n = Math.max(100, Math.round(RAIN_COUNT[q] * density));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(randomCloud(n, 2), 3));
    const ends = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) ends[i * 2 + 1] = 1;
    geometry.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    rain = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
      vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT, uniforms: rainU, transparent: true, depthWrite: false, fog: false,
    }));
    rain.frustumCulled = false; rain.renderOrder = 5; rain.visible = false;
    scene.add(rain);

    const m = Math.max(100, Math.round(SNOW_COUNT[q] * density));
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(randomCloud(m, 1), 3));
    snow = new THREE.Points(sg, new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX, fragmentShader: SNOW_FRAGMENT, uniforms: snowU, transparent: true, depthWrite: false, fog: false,
    }));
    snow.frustumCulled = false; snow.renderOrder = 5; snow.visible = false;
    scene.add(snow);
  }
  function dispose() {
    for (const o of [rain, snow]) if (o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    rain = snow = null;
  }
  build(quality.weather, quality.density);

  return {
    counts: () => ({ rain: rain.geometry.attributes.position.count / 2, snow: snow.geometry.attributes.position.count }),
    rebuild: (q, density) => build(q, density),
    /** s: { camera, rain, snow, windX, windZ, shelter 0-1, light [r,g,b], px, show { rain, snow } } */
    update(dt, s) {
      time += dt;
      // Drops are carried sideways by the wind; remembering the total keeps them smooth when the wind changes.
      driftX += s.windX * 0.28 * dt; driftZ += s.windZ * 0.28 * dt;
      const open = 1 - s.shelter;
      for (const u of [rainU, snowU]) {
        u.uCam.value.copy(s.camera.position); u.uTime.value = time; u.uDrift.value.set(driftX, driftZ);
      }
      rainU.uSlant.value.set(s.windX * 0.28, s.windZ * 0.28);
      snowU.uSlant.value.set(s.windX * 0.5, s.windZ * 0.5);
      snowU.uDrift.value.set(driftX * 1.8, driftZ * 1.8);
      snowU.uFall.value = 2 + s.snow * 1.2;
      snowU.uPx.value = s.px;

      const r = s.show.rain ? s.rain : 0, sn = s.show.snow ? s.snow : 0;
      rain.visible = r > 0.01 && open > 0.02;
      rainU.uDensity.value = Math.min(1, r * 1.05);
      rainU.uAlpha.value = (0.22 + 0.25 * r) * open;
      rainU.uLen.value = 0.7 + 0.9 * r;
      rainU.uColor.value.setRGB(...s.light.map((c) => c * 0.9));
      snow.visible = sn > 0.01 && open > 0.02;
      snowU.uDensity.value = Math.min(1, sn * 1.05);
      snowU.uAlpha.value = 0.85 * open;
      snowU.uColor.value.setRGB(...s.light.map((c) => Math.min(1, c * 1.1 + 0.05)));
    },
    dispose,
  };
}
