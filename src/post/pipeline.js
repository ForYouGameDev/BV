/**
 * Post-processing pipeline for the existing renderer (Three.js r186, WebGL2, linear output).
 *   scene -> RT (half float when supported, so emissive blocks above 1.0 survive) -> [bloom: threshold, blur H, blur V] -> final pass
 *   final pass = (AA-lite, sharpen, chromatic aberration) + bloom -> colour grade -> soft tone shoulder -> vignette -> grain / dither.
 * Nothing is allocated per frame; targets are resized only when the drawing buffer changes; with every effect off the original
 * direct renderer.render() path is used (identical to before). The HUD is DOM, so it is never touched.
 */
import * as THREE from 'three';
import { resolveGrade } from './presets.js';
import { needsPost, degrade } from './settings.js';

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const THRESH = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform float uThreshold; uniform vec2 uUv, uUvMax;
void main() { vec3 c = texture2D(tSrc, min(vUv * uUv, uUvMax)).rgb; float l = max(c.r, max(c.g, c.b));
  float k = clamp((l - uThreshold) / max(0.25, uThreshold * 0.5), 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);   // soft knee: only what is brighter than the threshold glows
  gl_FragColor = vec4(c * k * min(l, 4.0) / max(l, 0.001), 1.0); }`;

const BLUR = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main() { vec3 s = texture2D(tSrc, vUv).rgb * 0.2270270270;
  s += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
  s += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(s, 1.0); }`;

const FINAL = `precision highp float; varying vec2 vUv;
uniform sampler2D tScene, tBloom; uniform vec2 uTexel, uUv, uUvMax; uniform float uUp; uniform float uBloom, uSharpen, uChroma, uAA, uVignette, uGrain, uTone, uTime;
uniform float uExposure, uBright, uContrast, uSat, uGamma, uTemp, uTint, uHi, uSh; uniform vec3 uWB;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
vec3 grade(vec3 c) {
  c *= exp2(uExposure);
  float l = dot(c, LUM); float sh = 1.0 - smoothstep(0.0, 0.5, l), hi = smoothstep(0.5, 1.0, l);
  c *= 1.0 + uSh * 0.5 * sh + uHi * 0.5 * hi; c += uBright; c = (c - 0.5) * uContrast + 0.5;
  float g = dot(c, LUM); c = mix(vec3(g), c, uSat); c *= uWB;
  c.r += uTemp * 0.08 - uTint * 0.025; c.b += -uTemp * 0.08 - uTint * 0.025; c.g += uTint * 0.05;
  return pow(max(c, vec3(0.0)), vec3(1.0 / uGamma));
}
vec3 S(vec2 uv) { return texture2D(tScene, min(uv * uUv, uUvMax)).rgb; }   // scene may occupy only the lower-left part of the target (dynamic resolution)
void main() {
  vec3 c = S(vUv);
  if (uChroma > 0.0) { vec2 d = (vUv - 0.5) * uChroma * 0.006; c.r = S(vUv + d).r; c.b = S(vUv - d).b; }
  if (uAA > 0.5 || uSharpen > 0.0) {
    vec3 n = S(vUv + vec2(0.0, uTexel.y)), s = S(vUv - vec2(0.0, uTexel.y));
    vec3 e = S(vUv + vec2(uTexel.x, 0.0)), w = S(vUv - vec2(uTexel.x, 0.0));
    float lc = dot(c, LUM), ln = dot(n, LUM), ls = dot(s, LUM), le = dot(e, LUM), lw = dot(w, LUM);
    if (uAA > 0.5) {                                   // FXAA-lite: blur only across strong edges
      float mx = max(max(ln, ls), max(max(le, lw), lc)), mn = min(min(ln, ls), min(min(le, lw), lc));
      if (mx - mn > max(0.05, mx * 0.125)) c = mix(c, (n + s + e + w + c) * 0.2, 0.6);
    }
    if (uSharpen > 0.0) c += (c - (n + s + e + w) * 0.25) * uSharpen * 1.2;
  }
  if (uUp > 0.0) {                                    // contrast-adaptive sharpening after spatial upscaling (CAS-style): thin edges gain contrast, flat areas and strong edges stay untouched
    vec3 n = S(vUv + vec2(0.0, uTexel.y)), s = S(vUv - vec2(0.0, uTexel.y)), e = S(vUv + vec2(uTexel.x, 0.0)), w = S(vUv - vec2(uTexel.x, 0.0));
    vec3 mn = min(min(min(n, s), min(e, w)), c), mx = max(max(max(n, s), max(e, w)), c);
    vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.0001)), 0.0, 1.0));
    vec3 k = -amp * mix(0.125, 0.2, uUp);
    c = clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), mn, mx);   // clamped to the local range: no ringing
  }
  if (uBloom > 0.0) c += texture2D(tBloom, vUv).rgb * uBloom;
  c = grade(c);
  if (uTone > 0.5) { vec3 over = max(c - 0.8, 0.0); c = min(c, vec3(0.8)) + 0.2 * tanh(over / 0.2); }   // identity below 0.8, soft shoulder above
  if (uVignette > 0.0) { float v = length((vUv - 0.5) * vec2(1.0, 0.85)); c *= 1.0 - uVignette * smoothstep(0.35, 0.85, v); }
  c += (hash(vUv * 1000.0) - 0.5) * (uGrain + 1.0 / 255.0);                               // grain, and a 1/255 dither against banding
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export function createPost({ renderer, scene, camera, settings }) {
  let s = settings, level = 0, scale = 1, upOn = false, upSharp = 0.6;
  const gl2 = renderer.capabilities.isWebGL2;
  const halfFloat = gl2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
  const type = halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const rtOpts = (depth) => ({ type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth, generateMipmaps: false });
  let sceneRT = null, bloomA = null, bloomB = null, W = 0, H = 0, bw = 0, bh = 0, bloomDiv = 0;
  const stats = { passes: 0, active: false, halfFloat, rtMB: 0, resizes: 0, scale: 1, upscaling: false };

  const quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
  quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  quad.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const mThresh = mat(THRESH, { tSrc: { value: null }, uThreshold: { value: 1 }, uUv: { value: new THREE.Vector2(1, 1) }, uUvMax: { value: new THREE.Vector2(1, 1) } });
  const mBlur = mat(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  const U = { tScene: { value: null }, tBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uUv: { value: new THREE.Vector2(1, 1) }, uUvMax: { value: new THREE.Vector2(1, 1) }, uUp: { value: 0 }, uBloom: { value: 0 }, uSharpen: { value: 0 }, uChroma: { value: 0 }, uAA: { value: 0 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uTone: { value: 1 }, uTime: { value: 0 },
    uExposure: { value: 0 }, uBright: { value: 0 }, uContrast: { value: 1 }, uSat: { value: 1 }, uGamma: { value: 1 }, uTemp: { value: 0 }, uTint: { value: 0 }, uHi: { value: 0 }, uSh: { value: 0 }, uWB: { value: new THREE.Vector3(1, 1, 1) } };
  const mFinal = mat(FINAL, U);
  const pass = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(qScene, qCam); stats.passes++; };

  function alloc() {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()); const w = Math.max(2, size.x | 0), h = Math.max(2, size.y | 0);
    const div = [4, 3, 2][s.bloomQuality] ?? 3, nbw = Math.max(2, Math.floor(w / (div + 1))), nbh = Math.max(2, Math.floor(h / (div + 1)));
    if (sceneRT && w === W && h === H && (!s.bloom || (bloomA && div === bloomDiv))) return;
    if (!sceneRT || w !== W || h !== H) { sceneRT?.dispose(); sceneRT = new THREE.WebGLRenderTarget(w, h, rtOpts(true)); W = w; H = h; stats.resizes++; }
    if (s.bloom && (!bloomA || div !== bloomDiv || nbw !== bw || nbh !== bh)) { bloomA?.dispose(); bloomB?.dispose(); bloomA = new THREE.WebGLRenderTarget(nbw, nbh, rtOpts(false)); bloomB = new THREE.WebGLRenderTarget(nbw, nbh, rtOpts(false)); bw = nbw; bh = nbh; bloomDiv = div; }
    stats.rtMB = Math.round(((W * H * 8 + (bloomA ? bw * bh * 16 : 0)) / 1048576) * 10) / 10 * (halfFloat ? 1 : 0.5);
  }
  const eff = () => degrade(s, level);

  return {
    stats, get settings() { return s; }, get level() { return level; },
    set(next) { s = next; },
    /** Internal render scale (0.4-1) and the spatial upscaler switch. The scene is drawn into the lower-left part of ONE full-size target: changing the scale never reallocates. */
    setScale(v) { scale = Math.max(0.4, Math.min(1, v)); },
    setUpscale(on, sharp = 0.6) { upOn = Boolean(on); upSharp = Math.max(0, Math.min(1, sharp)); },
    setLevel(l) { level = l; },
    isActive: () => (needsPost(eff()) && level < 4) || (upOn && scale < 0.99),
    /** Renders one frame (post pipeline, or the original direct path when nothing is enabled). */
    render(time = 0) {
      const e = eff(); stats.passes = 0; const up = upOn && scale < 0.99; stats.upscaling = up; stats.scale = up ? scale : 1; stats.active = (needsPost(e) && level < 4) || up;
      if (!stats.active) { if (renderer.getRenderTarget()) renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      alloc();
      const sc = up ? scale : 1, vw = Math.max(2, Math.round(W * sc)), vh = Math.max(2, Math.round(H * sc));
      sceneRT.viewport.set(0, 0, vw, vh); sceneRT.scissor.set(0, 0, vw, vh); sceneRT.scissorTest = false;
      renderer.setRenderTarget(sceneRT); renderer.render(scene, camera); stats.passes++;
      const bloomOn = e.bloom && bloomA;
      if (bloomOn) {
        mThresh.uniforms.tSrc.value = sceneRT.texture; mThresh.uniforms.uThreshold.value = e.bloomThreshold; mThresh.uniforms.uUv.value.set(vw / W, vh / H); mThresh.uniforms.uUvMax.value.set(vw / W - 0.5 / W, vh / H - 0.5 / H); pass(mThresh, bloomA);
        mBlur.uniforms.tSrc.value = bloomA.texture; mBlur.uniforms.uDir.value.set(e.bloomRadius / bw, 0); pass(mBlur, bloomB);
        mBlur.uniforms.tSrc.value = bloomB.texture; mBlur.uniforms.uDir.value.set(0, e.bloomRadius / bh); pass(mBlur, bloomA);
      }
      const g = resolveGrade(e.filter, e.intensity, e);
      U.tScene.value = sceneRT.texture; U.tBloom.value = bloomOn ? bloomA.texture : null; U.uTexel.value.set(1 / vw, 1 / vh); U.uUv.value.set(vw / W, vh / H); U.uUvMax.value.set(vw / W - 0.5 / W, vh / H - 0.5 / H); U.uUp.value = up ? 0.15 + upSharp * 0.85 : 0;
      U.uBloom.value = bloomOn ? e.bloomIntensity : 0; U.uSharpen.value = e.sharpen; U.uChroma.value = e.chroma; U.uAA.value = e.aa ? 1 : 0; U.uVignette.value = e.vignette; U.uGrain.value = e.grain; U.uTone.value = e.tone; U.uTime.value = time % 10;
      U.uExposure.value = g.exposure; U.uBright.value = g.brightness; U.uContrast.value = g.contrast; U.uSat.value = g.saturation; U.uGamma.value = g.gamma; U.uTemp.value = g.temperature; U.uTint.value = g.tint; U.uHi.value = g.highlights; U.uSh.value = g.shadows; U.uWB.value.set(...g.wb);
      pass(mFinal, null);
    },
    /** Drawing buffer size changed (resolution setting / window resize): targets are rebuilt lazily in render(). */
    resize() { /* alloc() compares sizes every frame and only reallocates on a change */ },
    dispose() { sceneRT?.dispose(); bloomA?.dispose(); bloomB?.dispose(); mThresh.dispose(); mBlur.dispose(); mFinal.dispose(); quad.geometry.dispose(); sceneRT = bloomA = bloomB = null; },
  };
}
