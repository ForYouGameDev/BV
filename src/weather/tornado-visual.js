/**
 * Tornado drawing: a swaying, rotating funnel made of two shader layers, a dark rotating
 * storm cloud above it, debris and dust spiralling around it, and wind streaks.
 * Everything moves on the GPU. Positions follow the same maths as tornado-physics.js.
 */
import * as THREE from 'three';
import { TORNADO } from './tornado-physics.js';

export const DEBRIS = [150, 350, 700, 1200];
export const DUST = [30, 50, 80, 120];

const NOISE3 = /* glsl */`
float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y), f.z); }
`;
// The funnel bends in a slow S shape. Debris uses the same function so it stays attached.
const SHAPE = /* glsl */`
uniform float uTime, uHeight, uBase, uTop, uSway;
vec2 sway(float h) { return vec2(sin(uTime * 0.55 + h * 3.1), cos(uTime * 0.43 + h * 2.4)) * uSway * h * h; }
float funnelR(float h) { return uBase + (uTop - uBase) * pow(h, 1.7); }
`;
const FOG = /* glsl */`
uniform vec3 uFogColor; uniform float uFogNear, uFogFar;
vec3 applyFog(vec3 col, float depth, float strength) { return mix(col, uFogColor, smoothstep(uFogNear, uFogFar, depth) * strength); }
`;

const FUNNEL_VERTEX = /* glsl */`
${SHAPE}
varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW; varying float vH; varying float vDepth;
void main() {
  float h = uv.y;
  float r = funnelR(h);
  vec3 p = vec3(position.x * r, h * uHeight, position.z * r);
  p.xz += sway(h);
  vLocal = p; vH = h;
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * vec3(position.x, 0.3, position.z));
  vec4 mv = viewMatrix * vec4(vWorld, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FUNNEL_FRAGMENT = /* glsl */`
precision highp float;
uniform float uTime, uSpeed, uAlphaMul, uFlash, uIntensity; uniform vec3 uLight;
varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW; varying float vH; varying float vDepth;
${NOISE3}
${FOG}
void main() {
  float h = vH;
  float ang = uTime * uSpeed * (1.2 - 0.6 * h);          // the base spins faster than the top
  float cs = cos(ang), sn = sin(ang);
  vec2 q = vec2(vLocal.x * cs - vLocal.z * sn, vLocal.x * sn + vLocal.z * cs);
  float n = vnoise3(vec3(q * 0.09, h * 7.0 - uTime * 0.7)) * 0.6 + vnoise3(vec3(q * 0.22, h * 15.0 - uTime * 1.3)) * 0.4;
  vec3 base = mix(vec3(0.34, 0.29, 0.24), vec3(0.11, 0.12, 0.14), smoothstep(0.0, 0.7, h));
  vec3 col = base * (0.55 + 0.9 * n);
  col += uFlash * vec3(0.5, 0.55, 0.7) * (0.4 + n);
  col *= uLight;
  vec3 V = normalize(cameraPosition - vWorld);
  float rim = abs(dot(normalize(vNormalW), V));
  float a = (0.35 + 0.55 * n) * smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.88, 1.0, h) * 0.5) * mix(0.55, 1.0, rim) * uAlphaMul * uIntensity;
  gl_FragColor = vec4(applyFog(col, vDepth, 0.5), clamp(a, 0.0, 1.0));
}`;

const CLOUD_VERTEX = /* glsl */`
varying vec2 vXZ; varying float vDepth;
void main() {
  vXZ = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const CLOUD_FRAGMENT = /* glsl */`
precision highp float;
uniform float uTime, uRadius, uFlash, uIntensity; uniform vec3 uLight;
varying vec2 vXZ; varying float vDepth;
${NOISE3}
${FOG}
void main() {
  float r = length(vXZ) / uRadius;
  float a = atan(vXZ.y, vXZ.x) + r * 4.0 - uTime * 0.15;     // rotating spiral
  float n = vnoise3(vec3(cos(a) * r * 5.0, sin(a) * r * 5.0, uTime * 0.05)) * 0.6
          + vnoise3(vec3(cos(a) * r * 11.0, sin(a) * r * 11.0, uTime * 0.08)) * 0.4;
  float alpha = smoothstep(1.0, 0.45, r) * (0.55 + 0.45 * n) * uIntensity;
  vec3 col = vec3(0.10, 0.11, 0.13) * (0.7 + 0.6 * n) + uFlash * vec3(0.5, 0.55, 0.7) * (0.3 + n);
  gl_FragColor = vec4(applyFog(col * uLight, vDepth, 0.4), clamp(alpha, 0.0, 1.0));
}`;

const DEBRIS_VERTEX = /* glsl */`
attribute vec4 aSeed; uniform float uPx;
${SHAPE}
varying float vKind; varying float vRot; varying float vFade;
void main() {
  float hn = fract(aSeed.z + uTime * 0.045 * (0.6 + 0.8 * fract(aSeed.x * 7.7)));
  float r = funnelR(hn) * (0.55 + 1.1 * aSeed.y) + 1.5;
  float omega = (2.6 - 1.6 * hn) * (0.8 + 0.4 * aSeed.y);
  float th = aSeed.x * 6.2831 + uTime * omega;
  vec3 p = vec3(cos(th) * r, hn * uHeight * 0.92 + sin(uTime * 3.0 + aSeed.x * 30.0) * 0.8, sin(th) * r);
  p.xz += sway(hn);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((0.25 + aSeed.w * 0.45) * uPx / max(-mv.z, 0.1), 2.0, 26.0);
  vKind = fract(aSeed.w * 13.7); vRot = th * 2.0 + aSeed.y * 6.0;
  vFade = smoothstep(0.0, 0.04, hn) * (1.0 - smoothstep(0.85, 1.0, hn));
}`;
const DEBRIS_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uLight; varying float vKind; varying float vRot; varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float cs = cos(vRot), sn = sin(vRot);
  vec2 p = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  vec3 col; float a = vFade;
  if (vKind < 0.35) { if (abs(p.x) > 0.3 || abs(p.y) > 0.12) discard; col = vec3(0.16, 0.13, 0.1); }          // wood chip
  else if (vKind < 0.65) { if (p.x * p.x / 0.18 + p.y * p.y / 0.03 > 1.0) discard; col = vec3(0.28, 0.45, 0.16); }   // green leaf
  else if (vKind < 0.85) { if (p.x * p.x / 0.18 + p.y * p.y / 0.03 > 1.0) discard; col = vec3(0.5, 0.33, 0.14); }    // dry leaf
  else { a *= smoothstep(0.5, 0.1, length(c)) * 0.7; col = vec3(0.36, 0.31, 0.25); }                                   // dust speck
  gl_FragColor = vec4(col * uLight, a);
}`;

const DUST_VERTEX = /* glsl */`
attribute vec4 aSeed; uniform float uPx;
${SHAPE}
varying float vFade;
void main() {
  float life = fract(aSeed.z + uTime * 0.12);
  float r = uBase * 2.0 + life * 30.0 * (0.5 + aSeed.y);
  float th = aSeed.x * 6.2831 + uTime * (1.8 - life);
  vec3 p = vec3(cos(th) * r, life * 28.0 * (0.5 + aSeed.y * 0.8) + 1.0, sin(th) * r);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((14.0 + 28.0 * aSeed.w) * uPx / max(-mv.z, 0.1), 4.0, 220.0);
  vFade = sin(life * 3.14159);
}`;
const DUST_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uLight; uniform float uIntensity; varying float vFade;
void main() {
  float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)) * 0.32 * vFade * uIntensity;
  gl_FragColor = vec4(vec3(0.42, 0.36, 0.29) * uLight, a);
}`;

const STREAK_VERTEX = /* glsl */`
attribute vec3 aSeed; attribute float aU;
${SHAPE}
varying float vAlpha;
void main() {
  float life = fract(aSeed.y + uTime * 0.06 * (0.6 + aSeed.z));
  float hn = clamp(life + aU * 0.03, 0.0, 1.0);
  float r = funnelR(hn) * 1.1 + 1.0;
  float th = aSeed.x * 6.2831 + uTime * (2.6 - 1.6 * hn) + aU * 0.9;
  vec3 p = vec3(cos(th) * r, hn * uHeight, sin(th) * r);
  p.xz += sway(hn);
  vAlpha = sin(aU * 3.14159) * sin(life * 3.14159) * 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const STREAK_FRAGMENT = /* glsl */`
precision mediump float; uniform vec3 uLight; uniform float uIntensity; varying float vAlpha;
void main() { gl_FragColor = vec4(vec3(0.75, 0.78, 0.82) * uLight, vAlpha * uIntensity); }`;

function seedAttr(count, size, seed = 4242) {
  const out = new Float32Array(count * size);
  let s = seed;
  for (let i = 0; i < out.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = s / 4294967296; }
  return out;
}

export function createTornadoVisual(scene, quality = 1, density = 1) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const shape = () => ({
    uTime: { value: 0 }, uHeight: { value: TORNADO.height }, uBase: { value: TORNADO.baseRadius }, uTop: { value: TORNADO.topRadius },
    uSway: { value: 9 }, uLight: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 0 }, uFlash: { value: 0 },
    uFogColor: { value: new THREE.Color() }, uFogNear: { value: 50 }, uFogFar: { value: 200 }, uPx: { value: 500 },
  });
  const all = [];
  const make = (extra = {}) => { const u = { ...shape(), ...extra }; all.push(u); return u; };
  const meshes = [];
  const add = (obj) => { obj.frustumCulled = false; group.add(obj); meshes.push(obj); return obj; };

  const funnelGeometry = new THREE.CylinderGeometry(1, 1, 1, 56, 48, true);
  const funnel = (baseScale, topScale, speed, alpha, order) => {
    const u = make({ uSpeed: { value: speed }, uAlphaMul: { value: alpha } });
    u.uBase.value = TORNADO.baseRadius * baseScale; u.uTop.value = TORNADO.topRadius * topScale;
    const m = add(new THREE.Mesh(funnelGeometry, new THREE.ShaderMaterial({
      vertexShader: FUNNEL_VERTEX, fragmentShader: FUNNEL_FRAGMENT, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    })));
    m.renderOrder = order;
  };
  funnel(1, 1, 1.9, 1, 3);
  funnel(2, 1.25, 1.2, 0.55, 2);

  const cloudGeometry = new THREE.CircleGeometry(320, 64);
  const cloudU = make({ uRadius: { value: 320 } });
  const cloud = add(new THREE.Mesh(cloudGeometry, new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERTEX, fragmentShader: CLOUD_FRAGMENT, uniforms: cloudU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  })));
  cloud.rotation.x = -Math.PI / 2;
  cloud.position.y = TORNADO.height + 6;
  cloud.renderOrder = 1;

  const debrisCount = Math.max(60, Math.round(DEBRIS[quality] * density));
  const debrisU = make();
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(debrisCount * 3), 3));
  dg.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr(debrisCount, 4), 4));
  add(new THREE.Points(dg, new THREE.ShaderMaterial({
    vertexShader: DEBRIS_VERTEX, fragmentShader: DEBRIS_FRAGMENT, uniforms: debrisU, transparent: true, depthWrite: false, fog: false,
  }))).renderOrder = 4;

  const dustCount = Math.max(15, Math.round(DUST[quality] * density));
  const dustU = make();
  const ug = new THREE.BufferGeometry();
  ug.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3));
  ug.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr(dustCount, 4, 99), 4));
  add(new THREE.Points(ug, new THREE.ShaderMaterial({
    vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT, uniforms: dustU, transparent: true, depthWrite: false, fog: false,
  }))).renderOrder = 4;

  const streakCount = Math.round(40 * (0.5 + quality * 0.5)), SEG = 10;
  const streakU = make();
  const sg = new THREE.BufferGeometry();
  const sSeed = seedAttr(streakCount, 3, 7), aSeed = new Float32Array(streakCount * SEG * 2 * 3), aU = new Float32Array(streakCount * SEG * 2);
  for (let i = 0; i < streakCount; i++) for (let j = 0; j < SEG; j++) for (let k = 0; k < 2; k++) {
    const v = (i * SEG + j) * 2 + k;
    aSeed.set(sSeed.subarray(i * 3, i * 3 + 3), v * 3);
    aU[v] = (j + k) / SEG;
  }
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(streakCount * SEG * 2 * 3), 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 3));
  sg.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  add(new THREE.LineSegments(sg, new THREE.ShaderMaterial({
    vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT, uniforms: streakU, transparent: true, depthWrite: false, fog: false,
  }))).renderOrder = 4;

  let time = 0;
  return {
    counts: () => ({ debris: debrisCount, dust: dustCount, streaks: streakCount }),
    /** t: tornado state; s: { dt, groundY, light [r,g,b], flash, fog {color,near,far}, px } */
    update(t, s) {
      group.visible = t.active && t.intensity > 0.005;
      if (!group.visible) return;
      time += s.dt;
      group.position.set(t.x, s.groundY, t.z);
      for (const u of all) {
        u.uTime.value = time; u.uIntensity.value = Math.min(1, t.intensity * 1.2); u.uFlash.value = s.flash;
        u.uLight.value.setRGB(...s.light); u.uPx.value = s.px;
        u.uFogColor.value.setRGB(...s.fog.color); u.uFogNear.value = s.fog.near; u.uFogFar.value = s.fog.far;
        u.uSway.value = 6 + 8 * t.intensity;
      }
    },
    dispose() {
      scene.remove(group);
      funnelGeometry.dispose(); cloudGeometry.dispose();
      for (const m of meshes) { m.material.dispose(); if (m.geometry !== funnelGeometry && m.geometry !== cloudGeometry) m.geometry.dispose(); }
    },
  };
}
