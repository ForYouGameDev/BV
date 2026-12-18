/** Entry point: screens, renderer and the frame loop. */
import * as THREE from 'three';
import { CHUNK, RENDER_DISTANCE } from './src/core/config.js';
import { createDesktopInput } from './src/core/input.js';
import { createTouchInput } from './src/mobile/touch.js';
import { createAtlasCanvas } from './src/blocks/atlas.js';
import { createVoxels } from './src/world/voxels.js';
import { createStreamer } from './src/world/streamer.js';
import { createPlayer, look, updatePlayer } from './src/player/player.js';
import { breakBlock, placeBlock, target } from './src/player/interaction.js';
import { createHud } from './src/ui/hud.js';
import { createSound } from './src/audio/sound.js';
import { BLOCKS } from './src/blocks/registry.js';
import { createGenerator } from './src/terrain/generator.js';
import { createQuality } from './src/core/quality.js';
import { createAmbience } from './src/audio/ambience.js';
import { createEnvironment } from './src/environment/environment.js';
import { createTestPanel } from './src/ui/testpanel.js';
import { createDragons } from './src/dragons/dragons.js';

const $ = (id) => document.getElementById(id);
const SKY = 0x8ec9f0;
const REPEAT_SECONDS = 0.22;

// Lighting is baked into vertex colours, so colours pass through unconverted.
THREE.ColorManagement.enabled = false;

const storage = {
  get(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};

const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;


const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 40, 90);
const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 3000);
camera.rotation.order = 'YXZ';

const atlasCanvas = createAtlasCanvas();
const atlas = new THREE.CanvasTexture(atlasCanvas);
atlas.magFilter = atlas.minFilter = THREE.NearestFilter;
atlas.generateMipmaps = false;
atlas.flipY = false;

/** Wireframe cube around the targeted block. */
function createOutline() {
  const c = [];
  for (const a of [0, 1]) {
    for (const b of [0, 1]) c.push(0, a, b, 1, a, b, a, 0, b, a, 1, b, a, b, 0, a, b, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.map((v) => v * 1.004 - 0.002)), 3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x101418 }));
  lines.visible = false;
  scene.add(lines);
  return lines;
}
const outline = createOutline();

const sound = createSound();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock(), true);
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('button') && !e.target.closest('#touch')) sound.play('ui_click');
}, true);
const quality = createQuality(storage, matchMedia('(pointer: coarse)').matches);
const ambience = createAmbience(sound, storage);
const applyScale = () => {
  renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio, 1.5) * quality.values.scale));
  renderer.setSize(innerWidth, innerHeight, false);
};
let stride = 0, wasGround = true, inWater = false, env = null, dragons = null, lastPrompt = '';

const hud = createHud({ hotbar: $('hotbar'), toast: $('toast'), debug: $('debug') }, atlasCanvas);
let session = null;    // { voxels, worker, streamer, player, seed }
let state = 'menu';    // menu | loading | playing | paused
let radius = quality.values.radius;
let breakWait = 0, placeWait = 0;

function setState(next) {
  state = next;
  document.body.dataset.state = next;
  if (next === 'menu') sound.loop('music_menu', 0.5); else sound.stop('music_menu');
  ambience.setMusicMode(next === 'menu' ? 'menu' : 'game');
  if (next !== 'playing' && inWater) { sound.stop('water'); inWater = false; }
  if (next !== 'playing') {
    desktop.reset();
    touch.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  panel?.refresh();
}

const actions = {
  playing: () => state === 'playing',
  look: (dx, dy) => { if (state === 'playing') look(session.player, dx, dy); },
  select: (i) => hud.select(i),
  cycle: (s) => hud.cycle(s),
  pick: () => {
    const hit = target(session.player, session.voxels);
    if (hit) hud.pick(hit.id);
  },
  pause: () => { if (state === 'playing' && !panel.isOpen()) setState('paused'); },
  escape: () => {
    if (panel.isOpen()) panel.close();
    else if (state === 'playing') setState('paused');
    else if (state === 'paused') { setState('playing'); if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.(); }
  },
  toggleFly: () => { if (state === 'playing' && !dragons?.mounted) setFly(!session.player.flying); },
  interact: () => {
    if (state !== 'playing' || !dragons) return;
    const message = dragons.interact(session.player);
    if (message) hud.message(message);
  },
  togglePanel: () => { if (state === 'playing' || state === 'paused') togglePanel(); },
  togglePause: () => {
    if (state === 'playing') setState('paused');
    else if (state === 'paused') setState('playing');
  },
};
function setFly(on) {
  if (!session?.player) return;
  session.player.flying = on;
  if (on) session.player.vel.y = 0;
  hud.message(on ? 'Flying on' : 'Flying off');
}
function groundPlayer() {
  const p = session?.player; if (!p) return;
  p.pos.y = session.heightAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) + 2;
  p.vel.x = p.vel.y = p.vel.z = 0;
  setFly(false);
}
function togglePanel() {
  panel.toggle();
  if (panel.isOpen() && document.pointerLockElement) document.exitPointerLock();
  else if (!panel.isOpen() && state === 'playing' && matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.();
}
const desktop = createDesktopInput(canvas, actions);
const touch = createTouchInput($('touch'), actions);
const panel = createTestPanel({
  root: $('testpanel'), getEnv: () => env, getSession: () => session, quality, ambience, sound,
  getStats: () => ({ fps, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, chunks: session?.streamer.stats().meshes ?? 0 }),
  actions: { setFly, groundPlayer },
  getDragons: () => dragons,
});
quality.onChange(() => { applyScale(); applyRadius(quality.values.radius); });

function applyRadius(value) {
  radius = Math.max(RENDER_DISTANCE.min, Math.min(RENDER_DISTANCE.max, value));
  if (quality.values.radius !== radius) quality.set('radius', radius);
  $('radius').value = radius;
  $('radius-value').textContent = `${radius} chunks`;
  if (!env) { scene.fog.near = radius * CHUNK * 0.55; scene.fog.far = radius * CHUNK * 0.98; }
  session?.streamer.setRadius(radius);
}

function quit() {
  dragons?.dispose(); dragons = null; env?.dispose(); env = null;
  panel?.close();
  session?.worker.terminate();
  session?.streamer.destroy();
  session = null;
  outline.visible = false;
  setState('menu');
}

function fail(message) {
  quit();
  $('error').textContent = message;
}

function start() {
  const seed = $('seed').value.trim() || String(Math.floor(Math.random() * 1e9));
  storage.set('blockverse.seed', seed);
  $('error').textContent = '';
  setState('loading');

  const voxels = createVoxels();
  const worker = new Worker(new URL('./src/terrain/worker.js', import.meta.url), { type: 'module' });
  const streamer = createStreamer({ scene, voxels, worker, atlas });
  const generator = createGenerator(seed);
  const heightAt = (x, z) => generator.heightAt(x, z);
  session = { voxels, worker, streamer, player: null, seed, heightAt };
  applyRadius(radius);

  worker.onerror = () => fail('Terrain worker failed to start. Please update your browser or Android System WebView.');
  worker.onmessage = ({ data: msg }) => {
    if (msg.type === 'ready') {
      session.player = createPlayer(msg.spawn);
      dragons = createDragons({ scene, camera, voxels });
      env = createEnvironment({ scene, camera, renderer, streamer, sound, ambience, seed, quality, heightAt });
    }
    else streamer.receive(msg);
  };
  worker.postMessage({ type: 'init', seed });
}

/** Runs an action once on press, then repeats while held. */
function repeat(isHeld, wait, dt, fn, sfx) {
  if (!isHeld) return 0;
  if (wait > dt) return wait - dt;
  const keys = fn();
  if (keys) { session.streamer.markDirty(keys); sound.play(sfx); }
  return REPEAT_SECONDS;
}

function resize() {
  applyScale();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now(), frames = 0, fpsTime = 0, fps = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  // Nothing moves behind the menu or pause screen, so skip the work.
  if (!session?.player || !env || state === 'paused') return;
  const { player, voxels, streamer } = session;

  streamer.update(player.pos.x, player.pos.z);
  if (!dragons.mounted) camera.position.set(player.pos.x, player.pos.y + player.eye, player.pos.z);
  player.drift = env.update(dt, player, voxels);
  dragons.setTint(...env.tint);
  if (state === 'loading' && streamer.stats().meshes >= 9) setState('playing');

  if (state === 'playing') {
    const a = desktop.state(), b = touch.state();
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const fallSpeed = player.vel.y;
    const controls = {
      forward: clamp(a.forward + b.forward),
      strafe: clamp(a.strafe + b.strafe),
      jump: a.jump || b.jump,
      sprint: a.sprint || b.sprint,
      crouch: a.crouch || b.crouch,
    };
    if (!dragons.mounted) updatePlayer(player, controls, voxels, dt);
    dragons.update(dt, player, controls);
    if (wasGround && player.vel.y > 5) sound.play('jump', 0.8);
    if (!wasGround && player.onGround && fallSpeed < -9) sound.play('land', Math.min(1, -fallSpeed / 25));
    wasGround = player.onGround;
    const inLiquid = BLOCKS[voxels.get(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z))].liquid;
    if (inLiquid !== inWater) {
      inWater = inLiquid;
      if (inWater) { sound.play('splash'); sound.loop('water', 0.5); } else sound.stop('water');
    }
    if (player.onGround && !player.crouching) {
      stride += Math.hypot(player.vel.x, player.vel.z) * dt;
      if (stride > 2.2) {
        stride = 0;
        const under = BLOCKS[voxels.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z))];
        if (under.solid) sound.play(`step_${under.sound}`, 0.7);
      }
    }
    if (!dragons.mounted) breakWait = repeat(desktop.held.break || touch.held.break, breakWait, dt, () => breakBlock(player, voxels), 'block_break');
    if (!dragons.mounted) placeWait = repeat(desktop.held.place || touch.held.place, placeWait, dt, () => placeBlock(player, voxels, hud.current()), 'block_place');
  }

  if (!dragons.rideCamera(dt, player)) {
    camera.position.set(player.pos.x, player.pos.y + player.eye, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  }
  const prompt = state === 'playing' ? dragons.prompt(player) : '';
  if (prompt !== lastPrompt) {
    lastPrompt = prompt; $('prompt').textContent = prompt;
    $('b-interact').style.display = prompt ? 'block' : 'none';
    $('b-interact').textContent = dragons.mounted ? 'Dismount' : /tame/.test(prompt) ? 'Feed' : /ride/.test(prompt) ? 'Ride' : 'Dragon';
  }
  const hit = dragons.mounted ? null : target(player, voxels);
  outline.visible = Boolean(hit);
  if (hit) outline.position.set(...hit.block);
  renderer.render(scene, camera);

  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    const p = player.pos;
    fps = Math.round(frames / fpsTime);
    const warn = env.tornado && env.tornadoDistance < 260 ? `  ⚠ TORNADO ${Math.round(env.tornadoDistance)} m` : '';
    hud.setDebug(`${fps} FPS · ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)} · ${streamer.stats().meshes} chunks · seed ${session.seed}${warn}`);
    frames = 0;
    fpsTime = 0;
  }
});

const savedVolume = Number(storage.get('blockverse.volume', 80));
$('volume').value = savedVolume;
sound.setVolume(savedVolume / 100);
$('volume').addEventListener('input', (e) => {
  sound.setVolume(e.target.value / 100);
  storage.set('blockverse.volume', e.target.value);
});
$('seed').value = storage.get('blockverse.seed', '');
$('radius').min = RENDER_DISTANCE.min;
$('radius').max = RENDER_DISTANCE.max;
applyRadius(radius);
$('start').addEventListener('submit', (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  start();
  if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.();
});
$('resume').addEventListener('click', () => {
  setState('playing');
  if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.();
});
$('quit').addEventListener('click', quit);
$('pause').addEventListener('click', actions.pause);
$('test-btn').addEventListener('click', togglePanel);
$('graphics').addEventListener('change', (e) => quality.preset(e.target.value));
quality.onChange((v) => { $('graphics').value = v.preset; });
$('graphics').value = quality.values.preset;
$('radius').addEventListener('input', (e) => applyRadius(Number(e.target.value)));
document.addEventListener('visibilitychange', () => { if (document.hidden) actions.pause(); });

// Android hardware back button (provided by @capacitor/app inside the APK).
globalThis.Capacitor?.Plugins?.App?.addListener('backButton', () => {
  if (state === 'menu') globalThis.Capacitor.Plugins.App.exitApp();
  else if (state === 'loading') quit();
  else actions.togglePause();
});

sound.onUnlock?.(() => $('audio-hint')?.remove());
setState('menu');
$('intro').addEventListener('click', () => $('intro').remove());

// Read-only hook for the automated browser test (tests/smoke.mjs).
if (new URLSearchParams(location.search).has('test')) {
  globalThis.__blockverse = () => ({ state, session, sound, env, dragons, ambience, quality, panel, renderer, scene, camera, block: hud.current() });
}
