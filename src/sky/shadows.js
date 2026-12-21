/**
 * Sun and moon shadows for the voxel world, built to cost very little.
 *
 *  - One depth map from the light's point of view covers the area around the player
 *    (24 / 40 / 64 m for Low / Medium / High). Only the terrain mesh casts shadows (layer 1);
 *    flowers, water, dragons and the player do not.
 *  - The map is NOT redrawn every frame. It is redrawn only when
 *      * the light has moved a few degrees (sun and moon move slowly), or
 *      * the player has walked a third of the way to the edge of the map, or
 *      * chunks changed (new chunks, or building/breaking), with a short delay so many changes become one redraw.
 *    Redraws are also skipped while frames are slow.
 *  - When the light direction changes, the new map is drawn into a second target and the two are cross-faded
 *    over a few seconds, so shadows glide instead of jumping. If the clock jumps (time set by hand) it just snaps.
 *  - The map position is snapped to whole texels in light space, so shadow edges do not crawl while you walk.
 *  - At dusk the sun shadow fades out, the direction changes while it is invisible, and the moon shadow fades in.
 *    Shadows are weaker when it is overcast and are off underground.
 * The shader side (sampling and darkening) lives in streamer.js and reads `uniforms`.
 */
import * as THREE from 'three';

export const SHADOW_LAYER = 1;
const MIN_ELEVATION = 0.25;           // light never gets lower than ~14 degrees, so shadows are never endless streaks

/** tier 0 = off. size: depth map pixels, reach: metres from the player, step: degrees of sun movement per redraw. */
export const TIERS = [
  null,
  { size: 512, reach: 24, taps: 4, soft: 1.0, step: 2.6, minDir: 6, fade: 3.0, recentre: 1.5 },
  { size: 1024, reach: 40, taps: 9, soft: 1.0, step: 1.8, minDir: 4, fade: 2.5, recentre: 1.0 },
  { size: 2048, reach: 64, taps: 9, soft: 1.3, step: 1.2, minDir: 3, fade: 2.5, recentre: 0.8 },
];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Direction towards the light, lifted to a minimum elevation. */
function liftDir(d, out) {
  out.set(d[0], d[1], d[2]).normalize();
  if (out.y < MIN_ELEVATION) {
    const h = Math.hypot(out.x, out.z) || 1, k = Math.sqrt(1 - MIN_ELEVATION * MIN_ELEVATION) / h;
    out.set(out.x * k, MIN_ELEVATION, out.z * k);
  }
  return out;
}

export function createShadows({ renderer, scene }) {
  const uniforms = {
    uShTrees: { value: 0 }, uShStrength: { value: 0 }, uShMix: { value: 0 }, uShTexel: { value: 1 / 1024 }, uShTexelWorld: { value: 0.08 }, uShSoft: { value: 1 }, uShTaps: { value: 4 },
    uShDir: { value: new THREE.Vector3(0.3, 0.8, 0.5) }, uShTint: { value: new THREE.Vector3(0.55, 0.6, 0.76) },
    uShTex0: { value: null }, uShTex1: { value: null }, uShMat0: { value: new THREE.Matrix4() }, uShMat1: { value: new THREE.Matrix4() },
  };
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.layers.set(SHADOW_LAYER);

  let darkness = 0.6, tier = 0, userTier = 0, applied = -1, cfg = null, targets = [null, null], cur = 0;
  let mats = [new THREE.Matrix4(), new THREE.Matrix4()], dirs = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)];
  let centres = [new THREE.Vector3(), new THREE.Vector3()];
  let mix = 0, transitioning = false;
  let strength = 0, body = 'sun', lit = 'sun', time = 0, lastDirChange = -99, lastRender = -99, dirtyAt = -1, dirtyFast = false, needFirst = true;
  const target = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const stats = { tier: 0, renders: 0, dirRenders: 0, lastMs: 0, avgMs: 0, active: false, body: 'sun', strength: 0, transitioning: false };

  function freeTargets() { for (const t of targets) t?.dispose(); targets = [null, null]; uniforms.uShTex0.value = uniforms.uShTex1.value = null; }
  function allocate() {
    freeTargets();
    for (let i = 0; i < 2; i++) {
      const depth = new THREE.DepthTexture(cfg.size, cfg.size);
      depth.minFilter = depth.magFilter = THREE.NearestFilter;
      targets[i] = new THREE.WebGLRenderTarget(cfg.size, cfg.size, { depthTexture: depth, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    }
    cur = 0; needFirst = true; transitioning = false; mix = 0;
    uniforms.uShTexel.value = 1 / cfg.size; uniforms.uShTexelWorld.value = (2 * cfg.reach) / cfg.size;
    uniforms.uShSoft.value = cfg.soft; uniforms.uShTaps.value = cfg.taps;
  }

  /** Draws the depth map for direction `dir` around `centre` into targets[idx]. */
  function render(idx, dir, centre) {
    const t0 = performance.now();
    const R = cfg.reach, texel = (2 * R) / cfg.size;
    const up = Math.abs(dir.y) > 0.95 ? tmp.set(0, 0, 1) : tmp.set(0, 1, 0);
    cam.up.copy(up);
    cam.position.copy(dir).multiplyScalar(200);     // fixed origin: the texel grid is anchored to the world, not to the player
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const c = tmp2.copy(centre).applyMatrix4(cam.matrixWorldInverse);
    const sx = Math.round(c.x / texel) * texel, sy = Math.round(c.y / texel) * texel;
    cam.left = sx - R; cam.right = sx + R; cam.bottom = sy - R; cam.top = sy + R;
    cam.near = -c.z - 140; cam.far = -c.z + 140;     // generous depth range around the player (the world is 96 blocks tall)
    cam.updateProjectionMatrix();
    mats[idx].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    dirs[idx].copy(dir); centres[idx].copy(centre);

    const prevTarget = renderer.getRenderTarget(), prevBg = scene.background, prevFog = scene.fog, prevOverride = scene.overrideMaterial;
    const prevAuto = renderer.autoClear;
    scene.background = null; scene.fog = null; scene.overrideMaterial = depthMat;
    renderer.setRenderTarget(targets[idx]);
    renderer.autoClear = true;
    renderer.clear(false, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
    scene.background = prevBg; scene.fog = prevFog; scene.overrideMaterial = prevOverride;

    const ms = performance.now() - t0;
    stats.renders++; stats.lastMs = ms; stats.avgMs = stats.avgMs ? stats.avgMs * 0.8 + ms * 0.2 : ms;
    lastRender = time; dirtyAt = -1; dirtyFast = false;
  }

  function bind() {
    uniforms.uShTex0.value = targets[cur]?.depthTexture ?? null;
    uniforms.uShMat0.value.copy(mats[cur]);
    const nx = 1 - cur;
    uniforms.uShTex1.value = transitioning ? targets[nx].depthTexture : uniforms.uShTex0.value;
    uniforms.uShMat1.value.copy(transitioning ? mats[nx] : mats[cur]);
    uniforms.uShMix.value = transitioning ? mix : 0;
  }

  return {
    uniforms, stats, layer: SHADOW_LAYER,
    get tier() { return tier; },
    /** What the player chose (0 off .. 3 high). Automatic optimisation may use less; see update(). */
    setUserTier(t) { userTier = Math.max(0, Math.min(3, Math.round(t))); },
    get userTier() { return userTier; },
    /** How dark shadows are, 0.1 (light) to 1 (full). */
    /** Should leaves, logs and mushroom caps get shadows too? Off: shadows fall on the ground and buildings only. */
    setTreeShadows(on) { uniforms.uShTrees.value = on ? 1 : 0; },
    setDarkness(d) { darkness = Math.max(0.1, Math.min(1, d)); },
    /** A chunk mesh near the player changed. `edit` = the player built or broke something (redraw sooner). */
    markDirty(x, z, edit = false, px = 0, pz = 0) {
      if (!cfg) return;
      if (Math.hypot(x - px, z - pz) > cfg.reach + 20) return;
      if (dirtyAt < 0) dirtyAt = time;
      if (edit) dirtyFast = true;
    },
    /**
     * state: sky state (sunDir, moonDir, sunIntensity, moonLight); weather: { cover, dark };
     * focus: player position; frameDt: last real frame time, used to skip redraws while frames are slow.
     */
    update(dt, { state, weather, focus, underground = false, adaptiveLevel = 0, frameDt = dt }) {
      time += dt;
      // Automatic optimisation: one tier lower from level 3, shadows off from level 5.
      const effective = adaptiveLevel >= 5 ? 0 : adaptiveLevel >= 3 ? Math.max(0, userTier - 1) : userTier;
      if (applied !== effective) {
        applied = effective; tier = effective; cfg = TIERS[effective]; stats.tier = effective;
        if (!cfg) { freeTargets(); uniforms.uShStrength.value = 0; strength = 0; stats.active = false; } else allocate();
      }
      if (!cfg) return;

      // Which light? The sun while it matters, the moon once the sun is gone (with some overlap to avoid flicker).
      const sunS = smooth(0.0, 0.3, state.sunDir[1]);
      if (body === 'sun' && sunS < 0.02 && state.moonLight > 0.03) body = 'moon';
      else if (body === 'moon' && sunS > 0.06) body = 'sun';
      const base = body === 'sun' ? sunS : 0.42 * smooth(0.02, 0.35, state.moonDir[1]) * clamp(state.moonLight * 1.6);
      const sky = 1 - smooth(0.45, 1.0, weather.cover) * (0.55 + 0.45 * weather.dark);   // overcast: soft, weak shadows
      // The light we draw shadows for only changes once its shadow has faded out completely, so there is never a visible jump.
      if (lit !== body && strength < 0.03) lit = body;
      const goal = underground || lit !== body ? 0 : base * sky * darkness;
      strength += (goal - strength) * Math.min(1, dt / 1.2);
      if (strength < 0.004 && goal === 0) strength = 0;
      if (goal > 0 && goal < 0.004) strength = goal;
      uniforms.uShStrength.value = strength;
      stats.strength = strength; stats.body = lit;
      uniforms.uShTint.value.set(...(lit === 'sun' ? [0.56, 0.62, 0.78] : [0.45, 0.5, 0.7]));
      if (strength <= 0) { stats.active = false; return; }
      stats.active = true;

      liftDir(lit === 'sun' ? state.sunDir : state.moonDir, target);
      const slow = frameDt > 0.05;          // frames are slow: do not add a depth pass right now
      const centre = tmp.set(Math.round(focus.x), 40, Math.round(focus.z)).clone();

      if (needFirst) { render(cur, target, centre); needFirst = false; lastDirChange = time; bind(); uniforms.uShDir.value.copy(target); return; }

      if (transitioning) {
        mix += dt / cfg.fade;
        if (mix >= 1) { cur = 1 - cur; transitioning = false; mix = 0; }
      }
      if (transitioning) {
        // The light direction used for "is this face turned towards the light" glides together with the shadows.
        const e = mix * mix * (3 - 2 * mix);
        uniforms.uShDir.value.copy(dirs[cur]).lerp(dirs[1 - cur], e).normalize();
        bind();
        return;
      }
      uniforms.uShDir.value.copy(dirs[cur]);

      const angle = Math.acos(clamp(dirs[cur].dot(target), -1, 1)) * 57.2958;
      if (strength < 0.03 && angle > 1) {                       // invisible right now (dusk, dawn, deep night): just jump
        render(cur, target, centre); lastDirChange = time; bind(); uniforms.uShDir.value.copy(target); return;
      }
      if (angle > 25) { render(cur, target, centre); lastDirChange = time; bind(); uniforms.uShDir.value.copy(target); return; }  // clock was set: snap
      if (!slow && angle > cfg.step && time - lastDirChange >= cfg.minDir) {
        render(1 - cur, target, centre);                          // new direction into the idle map, then cross-fade
        stats.dirRenders++; lastDirChange = time; transitioning = true; mix = 0; bind(); return;
      }
      // Same direction: refresh in place (player walked away from the centre, or chunks changed).
      const far = Math.hypot(focus.x - centres[cur].x, focus.z - centres[cur].z) > cfg.reach * 0.33;
      const dirty = dirtyAt >= 0 && time - dirtyAt > (dirtyFast ? 0.12 : 0.6) && time - lastRender > (dirtyFast ? 0.25 : 1.0);
      if (!slow && ((far && time - lastRender > cfg.recentre) || dirty)) {
        render(cur, dirs[cur], far ? centre : centres[cur]);
        bind();
      }
    },
    dispose() { freeTargets(); depthMat.dispose(); },
  };
}
