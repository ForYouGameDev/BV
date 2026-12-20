/**
 * Procedural cloud layers: flat noise sheets high above the world, lit from the sun's side.
 * Cheap enough for phones: no ray marching. Quality sets the number of layers and noise detail.
 */
import * as THREE from 'three';

const VERTEX = /* glsl */`
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FRAGMENT = /* glsl */`
precision highp float;
varying vec3 vWorld;
uniform vec2 uOffset; uniform vec2 uWind;
uniform float uScale, uCover, uSharp, uAlpha, uType, uFlash;
uniform vec3 uLit, uShade, uFog, uSunDir;
float hash(vec2 p){ p = fract(p*vec2(127.1, 311.7)); p += dot(p, p+34.23); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<OCT;i++){ s+=a*noise(p); p=p*2.03+vec2(17.3,9.1); a*=0.5; } return s; }
float shape(vec2 p){ return fbm(p)*0.82 + noise(p*0.23+3.7)*0.35 - 0.12; }
void main() {
  vec2 p = (vWorld.xz + uOffset) * uScale;
  if (uType > 0.5 && uType < 1.5) {          // thin high clouds are stretched along the wind
    vec2 w = normalize(uWind + vec2(1e-4)); vec2 n = vec2(-w.y, w.x);
    p = vec2(dot(p, w) * 0.35, dot(p, n) * 1.15);
  }
  float d = shape(p);
  float dens = smoothstep(1.0 - uCover, 1.0 - uCover + uSharp, d);
  if (dens < 0.004) discard;

  float shade = 0.0;
  #if LIGHT > 0
    vec2 sdir = normalize(uSunDir.xz + vec2(1e-4)) * (0.12 + 0.1 * (1.0 - uSunDir.y));
    float d2 = shape(p + sdir);
    shade = clamp((d2 - d) * 2.8 + 0.25, 0.0, 1.0);
    #if LIGHT > 1
      shade = (shade + clamp((shape(p + sdir * 2.2) - d) * 2.0 + 0.2, 0.0, 1.0)) * 0.5;
    #endif
  #endif
  float core = smoothstep(0.0, 0.8, dens);
  float dark = clamp(shade * 0.7 + core * 0.3, 0.0, 1.0);
  vec3 col = mix(uLit, uShade, dark);
  col += uLit * pow(1.0 - dens, 3.0) * 0.25 * (1.0 - uType * 0.5);   // bright thin edges
  col += vec3(0.5, 0.55, 0.7) * uFlash * (0.4 + 0.6 * core);

  float dist = length(vWorld.xz - cameraPosition.xz);
  float haze = smoothstep(400.0, 2400.0, dist);
  col = mix(col, uFog, haze * 0.75);
  float a = dens * uAlpha * (1.0 - smoothstep(1800.0, 2900.0, dist));
  a *= smoothstep(0.0, 18.0, abs(cameraPosition.y - vWorld.y));      // no popping when flying through a layer
  gl_FragColor = vec4(col, a);
}`;

export const LAYERS = [
  { name: 'cumulus', alt: 150, scale: 1 / 240, type: 0, alpha: 0.96, sharp: 0.22, speed: 1, minQuality: 0, order: -10 },
  { name: 'cirrus', alt: 330, scale: 1 / 520, type: 1, alpha: 0.55, sharp: 0.45, speed: 1.6, minQuality: 1, order: -12 },
  { name: 'formations', alt: 230, scale: 1 / 900, type: 2, alpha: 0.8, sharp: 0.3, speed: 0.6, minQuality: 2, order: -11 },
];
const OCTAVES = [3, 4, 5, 6];
const LIGHT = [0, 1, 1, 2];

export function createClouds(scene, quality = 1) {
  const layers = [];
  const geometry = new THREE.PlaneGeometry(9000, 9000);
  geometry.rotateX(-Math.PI / 2);

  for (const cfg of LAYERS) {
    if (quality < cfg.minQuality) continue;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      defines: { OCT: OCTAVES[quality], LIGHT: cfg.type === 1 ? 0 : LIGHT[quality] },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: {
        uOffset: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector2(1, 0) },
        uScale: { value: cfg.scale }, uCover: { value: 0.3 }, uSharp: { value: cfg.sharp }, uAlpha: { value: cfg.alpha },
        uType: { value: cfg.type }, uFlash: { value: 0 },
        uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.6, 0.65, 0.75) },
        uFog: { value: new THREE.Color(0.7, 0.8, 0.95) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = cfg.alt;
    mesh.renderOrder = cfg.order;
    mesh.frustumCulled = false;
    scene.add(mesh);
    layers.push({ cfg, mesh, offset: new THREE.Vector2(Math.random() * 1000, Math.random() * 1000) });
  }

  return {
    layerCount: layers.length,
    /**
     * s: { camera, cover, windX, windZ, lit, shade, fog, sunDir, flash }  (wind in m/s)
     */
    update(dt, s) {
      for (const { cfg, mesh, offset } of layers) {
        // Clouds drift with the wind, slower than the wind itself.
        offset.x -= s.windX * dt * 0.55 * cfg.speed;
        offset.y -= s.windZ * dt * 0.55 * cfg.speed;
        mesh.position.x = s.camera.position.x;
        mesh.position.z = s.camera.position.z;
        const u = mesh.material.uniforms;
        u.uOffset.value.copy(offset);
        u.uWind.value.set(s.windX, s.windZ);
        u.uCover.value = cfg.type === 1 ? 0.25 + s.cover * 0.55 : cfg.type === 2 ? Math.max(0, s.cover * 1.05 - 0.05) : 0.18 + s.cover * 0.82;
        u.uLit.value.setRGB(...s.lit); u.uShade.value.setRGB(...s.shade); u.uFog.value.setRGB(...s.fog);
        u.uSunDir.value.set(...s.sunDir);
        u.uFlash.value = s.flash;
      }
    },
    dispose() {
      for (const { mesh } of layers) { scene.remove(mesh); mesh.material.dispose(); }
      geometry.dispose();
    },
  };
}
