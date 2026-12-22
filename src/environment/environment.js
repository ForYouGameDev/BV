/**
 * Environment: owns the world clock, weather, sky, clouds, precipitation, wind particles,
 * lightning, the tornado, and the procedural audio, and keeps them consistent every frame.
 */
import * as THREE from 'three';
import { BLOCKS } from '../blocks/registry.js';
import { CHUNK } from '../core/config.js';
import { clamp, mix, mixV, skyState, smooth } from '../sky/timeofday.js';
import { STAR_COUNT, createSky } from '../sky/sky.js';
import { createClouds } from '../sky/clouds.js';
import { createWeather } from '../weather/weather.js';
import { createPrecip } from '../weather/precip.js';
import { createWindFx } from '../weather/windfx.js';
import { createLightning } from '../weather/lightning.js';
import { TORNADO, createTornado, stepTornado, vortexWind } from '../weather/tornado-physics.js';
import { createTornadoVisual } from '../weather/tornado-visual.js';

const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const SHELTER_HEIGHT = 40;

export function createEnvironment({ scene, camera, renderer, streamer, sound, ambience, seed, quality, heightAt }) {
  const clock = { hours: 8, dayCount: 0, running: true, dayMinutes: 20, speed: 1 };
  const settings = {
    moonBrightness: 1, sunSize: 0.03, sunGlow: 1, meteors: false, aurora: 0,
    show: { rain: true, snow: true, streaks: true, motes: true, leaves: true }, alwaysLeaves: false,
    tornadoPush: true, pushStrength: 0.55, windPush: 0.5, autoTornado: true,
  };
  const weather = createWeather({ seed });
  const rng = Math.random;

  let q = { ...quality.values };
  let sky = createSky(scene, { stars: STAR_COUNT[q.cloud] });
  let clouds = createClouds(scene, q.cloud);
  let precip = createPrecip(scene, q);
  let windfx = createWindFx(scene, q.weather, q.density);
  let tornadoVisual = createTornadoVisual(scene, q.weather, q.density);
  const lightning = createLightning(scene);

  let tornado = null, tornadoFromWeather = false, tornadoGround = 30;
  let flash = 0, wet = 0, shelter = 0, shelterTimer = 0, time = 0, groundRef = 30;
  let state = skyState(clock.hours, 0);
  let lastDrift = { x: 0, y: 0, z: 0 }, tornadoDistance = Infinity;
  const tint = [1, 1, 1], fogColor = [0.7, 0.8, 0.95], viewFogColor = [0.7, 0.8, 0.95], fwd = new THREE.Vector3();
  const viewFog = { near: 40, far: 90 };
  // Set by the biome system: fog colour tint, how strongly it applies, a distance multiplier and extra low mist.
  let biomeAudio = null;
  const atmosphere = { color: [1, 1, 1], mix: 0, farScale: 1, mist: 0 };

  function applyQuality(next) {
    const old = q;
    q = { ...next };
    if (q.cloud !== old.cloud) {
      clouds.dispose(); clouds = createClouds(scene, q.cloud);
      sky.setStarCount(STAR_COUNT[q.cloud]);
    }
    if (q.weather !== old.weather || q.density !== old.density) {
      precip.dispose(); precip = createPrecip(scene, q);
      windfx.dispose(); windfx = createWindFx(scene, q.weather, q.density);
      tornadoVisual.dispose(); tornadoVisual = createTornadoVisual(scene, q.weather, q.density);
    }
  }
  const stopListening = quality.onChange(applyQuality);

  function spawnTornado({ distance = 150, intensity = 1, speed = 5, player, lifetime = Infinity, fromWeather = false } = {}) {
    const yaw = player?.yaw ?? 0, px = player?.pos.x ?? camera.position.x, pz = player?.pos.z ?? camera.position.z;
    const x = px - Math.sin(yaw) * distance, z = pz - Math.cos(yaw) * distance;   // straight ahead
    tornado = createTornado({ x, z, heading: yaw + Math.PI / 2 + (rng() - 0.5), speed, target: intensity, lifetime });
    tornadoFromWeather = fromWeather;
    tornadoGround = heightAt(Math.floor(x), Math.floor(z)) + 1;
    return tornado;
  }
  function removeTornado() { if (tornado) tornado.dying = true; tornadoFromWeather = false; }

  function handleLightning(e, player) {
    const cx = camera.position.x, cz = camera.position.z;
    const x = e.x ?? cx + Math.cos(e.azimuth) * e.distance, z = e.z ?? cz + Math.sin(e.azimuth) * e.distance;
    const dx = x - cx, dz = z - cz, dist = Math.max(20, Math.hypot(dx, dz));
    lightning.strike({
      x, z, topY: TORNADO.height + rng() * 25, groundY: heightAt(Math.floor(x), Math.floor(z)) + 1,
      amp: clamp(1.15 / (1 + dist / 450), 0.08, 1),
    });
    const yaw = player?.yaw ?? 0;
    const right = [Math.cos(yaw), -Math.sin(yaw)];
    ambience.thunder(dist, { pan: clamp((dx * right[0] + dz * right[1]) / dist) });
  }

  function checkShelter(player, voxels) {
    const x = Math.floor(player.pos.x), z = Math.floor(player.pos.z), y0 = Math.floor(player.pos.y + player.height);
    for (let y = y0; y < y0 + SHELTER_HEIGHT; y++) if (BLOCKS[voxels.get(x, y, z)].opaque && voxels.get(x, y, z) !== 0) return 1;
    return 0;
  }

  function update(dt, player, voxels) {
    time += dt;
    if (clock.running) {
      clock.hours += dt * (24 / (clock.dayMinutes * 60)) * clock.speed;
      while (clock.hours >= 24) { clock.hours -= 24; clock.dayCount++; }
      while (clock.hours < 0) { clock.hours += 24; clock.dayCount = Math.max(0, clock.dayCount - 1); }
    }
    weather.update(dt, { hours: clock.hours });
    const w = weather.values;
    for (const e of weather.drainEvents()) handleLightning(e, player);

    // Tornado: weather can bring one, the panel can summon one.
    if (settings.autoTornado && w.tornado > 0.5 && !tornado?.active) spawnTornado({ distance: 170, speed: 5, player, fromWeather: true });
    if (tornado?.active && tornadoFromWeather && w.tornado < 0.15) tornado.dying = true;
    if (tornado) {
      stepTornado(tornado, dt, rng);
      if (!tornado.active) tornado = null;
    }
    if (tornado) {
      tornadoGround += (heightAt(Math.floor(tornado.x), Math.floor(tornado.z)) + 1 - tornadoGround) * Math.min(1, dt * 2);
      tornadoDistance = Math.hypot(tornado.x - camera.position.x, tornado.z - camera.position.z);
      // Lightning flickers inside the storm cloud.
      if (tornado.intensity > 0.5 && rng() < dt * 0.12) handleLightning({ x: tornado.x + (rng() - 0.5) * 120, z: tornado.z + (rng() - 0.5) * 120 }, player);
    } else tornadoDistance = Infinity;

    // Sky colours, tinted grey and darkened by cloud and fog.
    state = skyState(clock.hours, clock.dayCount, { moonBrightness: settings.moonBrightness });
    const grey = clamp(0.9 * w.dark + 0.35 * w.fog, 0, 0.95), dim = 1 - 0.5 * w.dark;
    const greyOf = (c, k) => [lum(c) * k[0], lum(c) * k[1], lum(c) * k[2]];
    const zenith = mixV(state.zenith, greyOf(state.zenith, [0.85, 0.9, 1]), grey).map((c) => c * dim);
    const horizon = mixV(state.horizon, greyOf(state.horizon, [1, 1.02, 1.08]), grey * 0.9).map((c) => c * (1 - 0.35 * w.dark));
    const fogBlend = clamp(w.fog * 0.5 + w.groundFog * 0.15);
    mixV(horizon, greyOf(horizon, [1.05, 1.07, 1.1]).map((c) => c * 1.05), fogBlend).forEach((c, i) => { fogColor[i] = c; });
    if (atmosphere.mix > 0.001) {   // biome haze: tinted by the time of day and fading in heavy storms
      const dayK = 0.28 + 0.72 * state.day, k = atmosphere.mix * (1 - 0.5 * w.dark);
      for (let i = 0; i < 3; i++) fogColor[i] += (atmosphere.color[i] * dayK - fogColor[i]) * k;
    }

    // Lightning light and approximate sunlight breaking through moving clouds.
    flash = lightning.update(dt);
    const partly = clamp(w.cover * (1 - w.cover) * 4);
    const sunlight = 1 - 0.25 * partly * (0.5 + 0.5 * Math.sin(time * 0.15 + 1.3) * Math.sin(time * 0.37)) * state.day;
    wet += (clamp(w.rain * 1.2) - wet) * Math.min(1, dt / (w.rain > wet ? 20 : 60));
    for (let i = 0; i < 3; i++) {
      tint[i] = clamp(state.tint[i] * sunlight * (1 - 0.42 * w.dark * (0.4 + 0.6 * state.day)) * (1 - 0.2 * wet) + flash * 0.5, 0, 1.2);
    }
    streamer.setTint(tint[0], tint[1], tint[2]);

    // Fog: distance fog thickens with weather; low mist hugs the ground.
    const view = quality.values.radius * CHUNK + (quality.values.farDist ?? 0), f = clamp(w.fog);
    viewFog.far = Math.max(22, view * 0.98 * (1 - 0.78 * f ** 0.8) * atmosphere.farScale);
    viewFog.near = viewFog.far * (0.55 - 0.5 * f);
    // Looking toward the sun the haze is warmer and brighter, exactly like the sky just above the horizon.
    camera.getWorldDirection(fwd);
    const hl = Math.hypot(fwd.x, fwd.z) || 1, sElev = Math.cos(Math.asin(clamp(state.sunDir[1], -1, 1)));
    const sd = Math.max(0, (fwd.x / hl) * state.sunDir[0] + (fwd.z / hl) * state.sunDir[2]);
    const sunLow = 1 + 1.8 * Math.exp(-Math.abs(state.sunDir[1]) * 5);
    const open = 1 - smooth(0.6, 1, w.cover) * (0.4 + 0.6 * w.dark);
    const glowK = (sd ** 6 * 0.18 + sd ** 32 * 0.35 * sunLow * settings.sunGlow) * smooth(-0.05, 0.02, state.sunDir[1]) * (0.35 + 0.65 * open) * sElev * (1 - 0.8 * f);
    for (let i = 0; i < 3; i++) viewFogColor[i] = fogColor[i] + state.sunColor[i] * glowK;
    scene.fog.color.setRGB(viewFogColor[0] + flash * 0.4, viewFogColor[1] + flash * 0.4, viewFogColor[2] + flash * 0.45);
    scene.fog.near = viewFog.near; scene.fog.far = viewFog.far;
    scene.background.copy(scene.fog.color);
    groundRef += (player.pos.y - groundRef) * Math.min(1, dt * 0.8);
    streamer.fogUniforms.uGroundFog.value = Math.max(w.groundFog, atmosphere.mist);
    streamer.fogUniforms.uFogTop.value = groundRef + 14;

    // Wind in metres per second, plus the extra push from a nearby tornado.
    const windX = Math.cos(w.windDir) * w.wind, windZ = Math.sin(w.windDir) * w.wind;
    const px = (renderer.domElement.height / 2) / Math.tan(camera.fov * Math.PI / 360);

    const coverBlock = smooth(0.6, 1, w.cover) * (0.4 + 0.6 * w.dark);
    sky.update(dt, {
      time, hours: clock.hours, sunDir: state.sunDir, moonDir: state.moonDir, zenith, horizon: fogColor, fog: clamp(w.fog + w.groundFog * 0.25),
      ground: fogColor, sunColor: state.sunColor, sunSize: settings.sunSize, sunGlow: settings.sunGlow,
      sunVis: smooth(-0.05, 0.02, state.sunDir[1]), moonBright: settings.moonBrightness, moonPhase: state.phase,
      moonVis: state.moonVisible, night: state.night, starAlpha: state.starAlpha, flash,
      coverBlock, aurora: settings.aurora, meteors: settings.meteors, pixelRatio: renderer.getPixelRatio(),
    });

    const nightLit = [0.10, 0.12, 0.18].map((c) => c * (0.6 + state.moonLight));
    const dayLit = state.sunColor.map((c) => Math.min(1, c * (0.75 + 0.25 * state.sunIntensity) + 0.15));
    let lit = mixV(nightLit, dayLit, state.day);
    lit = mixV(lit, [lum(lit), lum(lit), lum(lit)], w.dark * 0.7).map((c) => c * (1 - 0.55 * w.dark));
    const shade = lit.map((c, i) => c * [0.55, 0.6, 0.75][i] + [0.02, 0.03, 0.05][i] * state.day);
    clouds.update(dt, { camera, cover: w.cover, windX, windZ, lit, shade, fog: fogColor, sunDir: state.sunDir, flash });

    // Under a roof there is no rain, but you can still hear it.
    shelterTimer -= dt;
    if (shelterTimer <= 0) { shelterTimer = 0.25; shelter += ((checkShelter(player, voxels)) - shelter) * 0.6; }
    const light = tint.map((c) => clamp(c, 0.12, 1));
    precip.update(dt, { camera, rain: w.rain, snow: w.snow, windX, windZ, shelter, light, px, show: settings.show });
    windfx.update(dt, {
      camera, windX, windZ, light, px, show: settings.show, alwaysLeaves: settings.alwaysLeaves,
      sunLit: state.sunColor.map((c) => c * state.day), daylight: state.day * (1 - 0.6 * w.dark) * (1 - w.rain),
    });
    if (tornado) {
      tornadoVisual.update(tornado, {
        dt, groundY: tornadoGround, light, flash, px,
        fog: { color: fogColor, near: view * 0.4, far: view * 3 },
      });
    } else tornadoVisual.update({ active: false }, { dt });

    // Wind pushes the player: lightly in storms, hard near a tornado.
    const drift = { x: 0, y: 0, z: 0 };
    if (settings.tornadoPush && tornado) {
      const v = vortexWind(tornado, player.pos.x, player.pos.y, player.pos.z);
      drift.x += v.x * settings.pushStrength; drift.y += v.y * settings.pushStrength; drift.z += v.z * settings.pushStrength;
    }
    const strong = smooth(12, 30, w.wind) * settings.windPush;
    drift.x += windX * 0.06 * strong; drift.z += windZ * 0.06 * strong;
    const mag = Math.hypot(drift.x, drift.z);
    if (mag > 22) { drift.x *= 22 / mag; drift.z *= 22 / mag; }
    lastDrift = drift;

    const tornadoLevel = tornado ? clamp(1 - tornadoDistance / 320) ** 1.3 * tornado.intensity : 0;
    ambience.update(dt, {
      rain: w.rain, snow: w.snow, windSpeed: w.wind + (tornado ? 14 * tornadoLevel : 0), tornado: tornadoLevel,
      birds: state.day * (1 - clamp(w.rain * 2)) * (1 - w.fog * 0.5), night: state.night * (1 - w.rain * 0.4),
      storm: Math.max(w.lightning, w.tornado), shelter, biome: biomeAudio,
    });
    return drift;
  }

  const api = {
    clock, settings, weather, atmosphere,
    setBiomeAudio(levels) { biomeAudio = levels; },
    get state() { return state; },
    get flash() { return flash; },
    get wet() { return wet; },
    get shelter() { return shelter; },
    get tornado() { return tornado; },
    get tornadoDistance() { return tornadoDistance; },
    get drift() { return lastDrift; },
    get fog() { return { ...viewFog }; },
    get tint() { return tint; },
    update, spawnTornado, removeTornado,
    setTime(hours) { clock.hours = ((hours % 24) + 24) % 24; },
    strike(distance = 250, player) {
      handleLightning({ distance, azimuth: (player?.yaw ?? 0) * -1 + Math.PI }, player);
    },
    stats: () => ({
      precip: precip.counts(), wind: windfx.counts(), tornado: tornadoVisual.counts(),
      cloudLayers: clouds.layerCount, stars: sky.starCount(), bolts: lightning.activeBolts(),
    }),
    sky: () => sky,
    serialize() {
      return {
        v: 1, hours: clock.hours, dayCount: clock.dayCount, dayMinutes: clock.dayMinutes, running: clock.running,
        weather: weather.serialize(),
        settings: { moonBrightness: settings.moonBrightness, sunSize: settings.sunSize, sunGlow: settings.sunGlow, meteors: settings.meteors, aurora: settings.aurora, pushStrength: settings.pushStrength, windPush: settings.windPush },
      };
    },
    restore(data) {
      if (!data || typeof data !== 'object') return;
      const num = (v, d) => (Number.isFinite(v) ? v : d);
      clock.hours = ((num(data.hours, 8) % 24) + 24) % 24;
      clock.dayCount = Math.max(0, Math.floor(num(data.dayCount, 0)));
      clock.dayMinutes = clamp(num(data.dayMinutes, 20), 1, 120);
      clock.running = data.running ?? true;
      weather.restore(data.weather);
      for (const k of ['moonBrightness', 'sunSize', 'sunGlow', 'aurora', 'pushStrength', 'windPush']) settings[k] = num(data.settings?.[k], settings[k]);
      settings.meteors = Boolean(data.settings?.meteors);
    },
    dispose() {
      stopListening();
      sky.dispose(); clouds.dispose(); precip.dispose(); windfx.dispose(); tornadoVisual.dispose(); lightning.dispose();
    },
  };
  return api;
}
