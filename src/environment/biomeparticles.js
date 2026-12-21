/**
 * Biome particles: falling petals and leaves, pollen, glowing spores, ash, embers, dust, sparkles, fireflies.
 * One pooled THREE.Points object with a fixed maximum, animated entirely on the GPU: particles live in a box
 * that follows the camera and wrap around, so nothing is ever created or destroyed while playing.
 * The visible count scales with the graphics settings; changing biome fades the old kind out and the new one in.
 */
import * as THREE from 'three';

export const MAX_PARTICLES = 360;
const BOX = [30, 16, 30];

/** color/color2: two tints mixed per particle. fall: m/s down (negative rises). drift: sideways sway. */
export const KINDS = {
  petals: { color: [1.0, 0.7, 0.82], color2: [1.0, 0.95, 0.97], size: 0.2, fall: 0.8, drift: 1.4, alpha: 0.9, glow: 0, count: 1 },
  leaves: { color: [0.95, 0.5, 0.12], color2: [0.8, 0.18, 0.1], size: 0.24, fall: 1.1, drift: 1.8, alpha: 0.95, glow: 0, count: 0.9 },
  pollen: { color: [1.0, 0.95, 0.55], color2: [1.0, 1.0, 0.85], size: 0.09, fall: -0.04, drift: 0.9, alpha: 0.55, glow: 1, count: 0.8 },
  spores: { color: [0.75, 0.4, 1.0], color2: [1.0, 0.6, 0.95], size: 0.13, fall: -0.16, drift: 0.7, alpha: 0.85, glow: 1, count: 0.9 },
  spores_blue: { color: [0.3, 0.8, 1.0], color2: [0.7, 1.0, 0.95], size: 0.13, fall: -0.14, drift: 0.7, alpha: 0.85, glow: 1, count: 0.9 },
  ash: { color: [0.32, 0.31, 0.33], color2: [0.55, 0.52, 0.5], size: 0.12, fall: 0.8, drift: 0.7, alpha: 0.8, glow: 0, count: 1 },
  embers: { color: [1.0, 0.45, 0.1], color2: [1.0, 0.8, 0.3], size: 0.1, fall: -0.9, drift: 0.9, alpha: 0.95, glow: 1, count: 0.7 },
  embers_soft: { color: [0.85, 0.55, 1.0], color2: [1.0, 0.85, 0.4], size: 0.09, fall: -0.3, drift: 0.8, alpha: 0.8, glow: 1, count: 0.35 },
  snow_dust: { color: [1, 1, 1], color2: [0.85, 0.93, 1], size: 0.08, fall: 0.45, drift: 2.2, alpha: 0.8, glow: 0, count: 0.8 },
  dust: { color: [0.85, 0.72, 0.5], color2: [0.95, 0.85, 0.65], size: 0.09, fall: 0.02, drift: 3, alpha: 0.35, glow: 0, count: 0.8 },
  sand: { color: [0.92, 0.78, 0.5], color2: [0.98, 0.9, 0.7], size: 0.09, fall: 0.1, drift: 4, alpha: 0.45, glow: 0, count: 1 },
  sparkle: { color: [0.85, 0.95, 1.0], color2: [0.8, 0.7, 1.0], size: 0.1, fall: -0.05, drift: 0.6, alpha: 0.85, glow: 1, count: 0.6 },
  fireflies: { color: [0.85, 1.0, 0.3], color2: [1.0, 0.9, 0.4], size: 0.17, fall: 0, drift: 1.6, alpha: 1, glow: 1, count: 0.35, blink: 1, night: 1 },
  drops: { color: [0.75, 0.88, 1.0], color2: [0.85, 0.95, 1.0], size: 0.06, fall: 5, drift: 0.2, alpha: 0.45, glow: 0, count: 0.7 },
  sea_spray: { color: [1, 1, 1], color2: [0.88, 0.96, 1], size: 0.07, fall: 0.2, drift: 2.4, alpha: 0.5, glow: 0, count: 0.6 },
  none: { color: [1, 1, 1], color2: [1, 1, 1], size: 0.1, fall: 0, drift: 0, alpha: 0, glow: 0, count: 0 },
};
/** At night some daytime biomes show fireflies instead. */
export const NIGHT_KIND = { cherry: 'fireflies', flower: 'fireflies', meadow: 'fireflies', autumn: 'fireflies', mystic: 'fireflies', mushroom: 'spores', persian: 'fireflies', highlands: 'fireflies', rainforest: 'fireflies' };

const VERT = /* glsl */`
uniform float uTime, uSize, uPx, uFall, uDrift, uBlink, uNight, uFade;
uniform vec3 uCam, uBox; uniform vec2 uWind; uniform vec3 uColA, uColB;
attribute vec4 aSeed;
varying vec3 vCol; varying float vAlpha;
void main() {
  vec3 base = aSeed.xyz * uBox;
  base.y -= uFall * uTime;
  base.xz += uWind + vec2(sin(uTime * 0.8 + aSeed.w * 40.0), cos(uTime * 0.6 + aSeed.w * 25.0)) * uDrift * 0.5;
  vec3 q = base - uCam;
  q = mod(q + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec4 mv = viewMatrix * vec4(uCam + q, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(0.5, -mv.z);
  gl_PointSize = clamp(uSize * uPx / d, 1.5, 22.0);
  vCol = mix(uColA, uColB, fract(aSeed.w * 7.31));
  float edge = 1.0 - smoothstep(0.35, 0.5, length(q.xz) / uBox.x) ;   // fade at the box edge so wrapping is invisible
  float blink = mix(1.0, pow(0.5 + 0.5 * sin(uTime * (1.2 + aSeed.w * 2.0) + aSeed.w * 60.0), 2.0), uBlink);
  vAlpha = edge * blink * uFade;
}`;
const FRAG = /* glsl */`
uniform float uAlpha;
varying vec3 vCol; varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0;
  float a = (1.0 - smoothstep(0.55, 1.0, r)) * vAlpha * uAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol, a);
}`;

export function createBiomeParticles(scene) {
  const geometry = new THREE.BufferGeometry();
  const seeds = new Float32Array(MAX_PARTICLES * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);   // positions are computed in the shader
  const uniforms = {
    uTime: { value: 0 }, uSize: { value: 0.1 }, uPx: { value: 600 }, uFall: { value: 0 }, uDrift: { value: 1 }, uBlink: { value: 0 }, uNight: { value: 0 }, uFade: { value: 0 },
    uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...BOX) }, uWind: { value: new THREE.Vector2() },
    uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() }, uAlpha: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; points.renderOrder = 6;
  scene.add(points);

  const windOff = new THREE.Vector2();
  let shown = 'none', wanted = 'none', fade = 0, count = 0, budget = 1;
  const apply = (name) => {
    const k = KINDS[name] ?? KINDS.none;
    uniforms.uSize.value = k.size; uniforms.uFall.value = k.fall; uniforms.uDrift.value = k.drift; uniforms.uBlink.value = k.blink ?? 0; uniforms.uAlpha.value = k.alpha;
    uniforms.uColA.value.setRGB(...k.color); uniforms.uColB.value.setRGB(...k.color2);
    material.blending = k.glow ? THREE.AdditiveBlending : THREE.NormalBlending; material.needsUpdate = true;
    count = Math.round(MAX_PARTICLES * k.count * budget);
    geometry.setDrawRange(0, count);
  };

  return {
    /** budget: 0..2 multiplier from the graphics settings (0 turns biome particles off). */
    setBudget(b) { budget = Math.max(0, Math.min(2, b)); apply(shown); },
    /** kind: a KINDS name. night 0..1 and wind (m/s along x, z) come from the environment. */
    update(dt, { camera, kind, night = 0, windX = 0, windZ = 0, pxScale = 600, enabled = true }) {
      const target = !enabled || budget <= 0 ? 'none' : (KINDS[kind]?.night && night < 0.35 ? 'none' : kind);
      if (target !== wanted) wanted = target;
      if (wanted !== shown) { fade = Math.max(0, fade - dt * 1.4); if (fade <= 0) { shown = wanted; apply(shown); } }
      else fade = Math.min(1, fade + dt * 0.9);
      uniforms.uFade.value = shown === 'none' ? 0 : fade * (KINDS[shown].night ? Math.min(1, (night - 0.3) * 2.5) : 1);
      uniforms.uTime.value += dt; uniforms.uNight.value = night; uniforms.uPx.value = pxScale;
      uniforms.uCam.value.copy(camera.position);
      // Wind carries particles. Adding up the movement each frame keeps them smooth when the wind speed or direction changes.
      windOff.x += Math.max(-8, Math.min(8, windX * 0.35)) * 0.5 * dt; windOff.y += Math.max(-8, Math.min(8, windZ * 0.35)) * 0.5 * dt;
      windOff.x %= 3000; windOff.y %= 3000;
      uniforms.uWind.value.copy(windOff);
      points.visible = uniforms.uFade.value > 0.01 && count > 0;
    },
    stats: () => ({ kind: shown, active: points.visible ? count : 0, max: MAX_PARTICLES }),
    dispose() { scene.remove(points); geometry.dispose(); material.dispose(); },
  };
}
