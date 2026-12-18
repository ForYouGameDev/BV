/**
 * Procedural sky dome: atmospheric gradient, sun, moon with phases, stars,
 * optional shooting stars and aurora. No texture images.
 */
import * as THREE from 'three';

const NOISE = /* glsl */`
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
`;

const DOME_VERTEX = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the far plane, so terrain draws over it
}`;

const DOME_FRAGMENT = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uGround, uSunColor;
uniform float uSunSize, uSunGlow, uSunVis, uMoonBright, uMoonPhase, uMoonVis, uMoonSize;
uniform float uNight, uAurora, uTime, uFlash, uCoverBlock, uFog;
uniform vec3 uMeteorA, uMeteorB; uniform float uMeteorT;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float e = d.y;
  float up = clamp(e, 0.0, 1.0);
  // Atmospheric scattering approximation: zenith to horizon gradient plus a thick low haze.
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.42));
  float haze = exp(-max(e, 0.0) * 7.0);
  col = mix(col, uHorizon, haze * 0.35);
  col = mix(col, uHorizon, clamp(uFog, 0.0, 1.0) * exp(-max(e, 0.0) * 2.5));   // thick fog climbs the sky

  float above = smoothstep(-0.03, 0.01, e);
  float open = 1.0 - uCoverBlock;           // overcast skies hide the sun and moon
  float sd = max(dot(d, uSunDir), 0.0);
  float low = 1.0 + 1.8 * exp(-abs(uSunDir.y) * 5.0);   // the glow spreads wider near the horizon
  vec3 glow = uSunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 32.0) * 0.35 * low * uSunGlow + pow(sd, 400.0) * 0.8);
  col += glow * uSunVis * mix(0.35, 1.0, open);
  float cosR = cos(uSunSize);
  float disc = smoothstep(cosR - 0.0006, cosR + 0.0006, dot(d, uSunDir));
  col = mix(col, uSunColor * 2.2, disc * uSunVis * above * open);

  // Moon: a lit disc whose shape follows the phase.
  float md = dot(d, uMoonDir);
  col += vec3(0.5, 0.6, 0.9) * pow(max(md, 0.0), 60.0) * 0.22 * uMoonBright * uMoonVis * open * above;
  if (md > cos(uMoonSize) - 0.01 && uMoonVis > 0.0) {
    vec3 mr = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0001)));
    vec3 mu = cross(mr, uMoonDir);
    vec3 rel = d - uMoonDir * md;
    vec2 uv = vec2(dot(rel, mr), dot(rel, mu)) / sin(uMoonSize);
    float rr = length(uv);
    if (rr < 1.02) {
      vec3 n = vec3(uv, sqrt(max(1.0 - rr * rr, 0.0)));
      float ph = uMoonPhase * 6.28318;
      float lit = smoothstep(-0.04, 0.08, dot(n, vec3(sin(ph), 0.0, -cos(ph))));
      float crat = vnoise(uv * 5.0) * 0.5 + vnoise(uv * 11.0) * 0.25;
      vec3 mc = mix(vec3(0.55, 0.58, 0.66), vec3(0.96, 0.95, 0.88), crat) * lit;
      float edge = 1.0 - smoothstep(0.94, 1.0, rr);
      vec3 moon = mc * uMoonBright * 1.6 + vec3(0.02, 0.025, 0.04) * (1.0 - lit);
      col = mix(col, moon + col * 0.1, edge * uMoonVis * above * open);
    }
  }

  if (uAurora > 0.01 && e > 0.08) {
    float az = atan(d.z, d.x);
    float curtain = sin(az * 5.0 + sin(az * 2.0 + uTime * 0.15) * 2.0 + uTime * 0.08);
    float band = smoothstep(0.12, 0.35, e) * (1.0 - smoothstep(0.55, 0.9, e));
    float ray = pow(max(curtain * 0.5 + 0.5, 0.0), 2.5) * (0.6 + 0.4 * vnoise(vec2(az * 18.0, uTime * 0.3)));
    vec3 ac = mix(vec3(0.1, 1.0, 0.5), vec3(0.6, 0.2, 0.9), smoothstep(0.3, 0.6, e));
    col += ac * ray * band * uAurora * uNight * open * 0.55;
  }

  if (uMeteorT >= 0.0) {
    vec3 head = normalize(uMeteorA + uMeteorB * uMeteorT);
    vec3 tail = normalize(uMeteorA + uMeteorB * max(uMeteorT - 0.12, 0.0));
    vec3 seg = head - tail;
    float len = max(length(seg), 1e-4);
    float tt = clamp(dot(d - tail, seg) / (len * len), 0.0, 1.0);
    float m = smoothstep(0.0025, 0.0, length(d - (tail + seg * tt))) * tt;
    col += vec3(1.0, 0.95, 0.85) * m * uNight * open * (1.0 - uMeteorT * 0.5) * above;
  }

  col = mix(col, uGround, smoothstep(0.0, -0.15, e));
  col += vec3(0.55, 0.6, 0.75) * uFlash * (0.35 + 0.65 * up);
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VERTEX = /* glsl */`
attribute float aSize; attribute float aSeed;
uniform mat3 uRot; uniform float uScale, uTime;
varying float vBright; varying vec3 vTint;
void main() {
  vec3 p = uRot * position;
  vBright = (0.45 + 0.55 * aSeed) * (0.75 + 0.25 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0));
  vBright *= smoothstep(-0.02, 0.12, p.y);
  vTint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), fract(aSeed * 7.3));
  gl_PointSize = aSize * uScale;
  gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(p, 1.0)).xyww;
}`;
const STAR_FRAGMENT = /* glsl */`
precision mediump float;
uniform float uAlpha; varying float vBright; varying vec3 vTint;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vTint, a * a * vBright * uAlpha);
}`;

export const STAR_COUNT = [800, 1800, 3000, 4500];

export function createSky(scene, { stars = 1800 } = {}) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 20),
    new THREE.ShaderMaterial({
      vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
        uFog: { value: 0 }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() }, uSunColor: { value: new THREE.Color() },
        uSunSize: { value: 0.03 }, uSunGlow: { value: 1 }, uSunVis: { value: 1 },
        uMoonBright: { value: 1 }, uMoonPhase: { value: 0.5 }, uMoonVis: { value: 0 }, uMoonSize: { value: 0.035 },
        uNight: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uCoverBlock: { value: 0 },
        uMeteorA: { value: new THREE.Vector3() }, uMeteorB: { value: new THREE.Vector3() }, uMeteorT: { value: -1 },
      },
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 1000;
  scene.add(dome);

  let starPoints = null;
  const starUniforms = { uRot: { value: new THREE.Matrix3() }, uScale: { value: 2 }, uTime: { value: 0 }, uAlpha: { value: 0 } };
  function buildStars(count) {
    if (starPoints) { scene.remove(starPoints); starPoints.geometry.dispose(); starPoints.material.dispose(); }
    const pos = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count);
    let s = 1234567;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < count; i++) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
      pos.set([r * Math.cos(a), z, r * Math.sin(a)], i * 3);
      seed[i] = rnd();
      size[i] = 1 + Math.pow(rnd(), 4) * 2.6;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    starPoints = new THREE.Points(geometry, new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, uniforms: starUniforms,
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    }));
    starPoints.frustumCulled = false;
    starPoints.renderOrder = -20;
    scene.add(starPoints);
    starPoints.userData.count = count;
  }
  buildStars(stars);

  // Shooting stars: one at a time, at random intervals, only when enabled.
  let meteorTimer = 4, meteorAge = -1;
  const rot = new THREE.Matrix4(), tmp = new THREE.Vector3();

  return {
    uniforms: dome.material.uniforms,
    starCount: () => starPoints.userData.count,
    setStarCount(count) { if (count !== starPoints.userData.count) buildStars(count); },
    /**
     * p: { time, hours, sun {dir,color,size,glow,visible}, moon {dir,phase,bright,visible,size}, zenith, horizon,
     *      ground, night, starAlpha, flash, cover, aurora, meteors, pixelRatio }
     */
    update(dt, p) {
      const u = dome.material.uniforms;
      u.uSunDir.value.set(...p.sunDir); u.uMoonDir.value.set(...p.moonDir);
      u.uFog.value = p.fog ?? 0; u.uZenith.value.setRGB(...p.zenith); u.uHorizon.value.setRGB(...p.horizon);
      u.uGround.value.setRGB(...p.ground); u.uSunColor.value.setRGB(...p.sunColor);
      u.uSunSize.value = p.sunSize; u.uSunGlow.value = p.sunGlow; u.uSunVis.value = p.sunVis;
      u.uMoonBright.value = p.moonBright; u.uMoonPhase.value = p.moonPhase; u.uMoonVis.value = p.moonVis;
      u.uNight.value = p.night; u.uAurora.value = p.aurora; u.uTime.value = p.time;
      u.uFlash.value = p.flash; u.uCoverBlock.value = p.coverBlock;

      // Stars turn slowly through the night.
      rot.makeRotationAxis(tmp.set(0.3, 0.9, 0.2).normalize(), p.hours / 24 * Math.PI * 2);
      starUniforms.uRot.value.setFromMatrix4(rot);
      starUniforms.uScale.value = 1.6 * p.pixelRatio;
      starUniforms.uTime.value = p.time;
      starUniforms.uAlpha.value = p.starAlpha * (1 - p.coverBlock * 0.85);
      starPoints.visible = starUniforms.uAlpha.value > 0.004;

      if (p.meteors && p.night > 0.5) {
        meteorTimer -= dt;
        if (meteorAge < 0 && meteorTimer <= 0) {
          meteorAge = 0;
          meteorTimer = 5 + Math.random() * 14;
          const a = Math.random() * Math.PI * 2, el = 0.35 + Math.random() * 0.5;
          u.uMeteorA.value.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
          u.uMeteorB.value.set(Math.random() - 0.5, -0.25 - Math.random() * 0.3, Math.random() - 0.5);
        }
      }
      if (meteorAge >= 0) {
        meteorAge += dt / 0.9;
        if (meteorAge > 1) meteorAge = -1;
      }
      u.uMeteorT.value = meteorAge < 0 ? -1 : meteorAge * 0.6;
    },
    triggerMeteor() { meteorTimer = 0; },
    dispose() {
      scene.remove(dome); dome.geometry.dispose(); dome.material.dispose();
      scene.remove(starPoints); starPoints.geometry.dispose(); starPoints.material.dispose();
    },
  };
}
