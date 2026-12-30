/** Entry point: screens, renderer and the frame loop. */
import * as THREE from 'three';
import { CHUNK, RENDER_DISTANCE } from './src/core/config.js';
import { createDesktopInput } from './src/core/input.js';
import { createTouchInput } from './src/mobile/touch.js';
import { createAtlasCanvas } from './src/blocks/atlas.js';
import { createVoxels } from './src/world/voxels.js';
import { createStreamer } from './src/world/streamer.js';
import { createWorkerPool } from './src/perf/workerpool.js';
import { handle as handleWorld } from './src/terrain/worker.js';
import { createFrameLimiter } from './src/perf/framelimiter.js';
import { createProfiler, percentile } from './src/perf/profiler.js';
import { createDashboard } from './src/perf/dashboard.js';
import { createScheduler } from './src/perf/scheduler.js';
import { createPerfSettings } from './src/perf/settings.js';
import { createAdaptive, recommendPreset, runBenchmark } from './src/perf/adaptive.js';
import { createWorldSave, createIndexedDbAdapter } from './src/storage/saves.js';
import { createWorldIndex, safeRestorePose } from './src/storage/session.js';
import { meshChunk } from './src/world/mesher.js';
import { createPlayer, look, updatePlayer } from './src/player/player.js';
import { breakBlock, placeBlock, target } from './src/player/interaction.js';
import { createHud } from './src/ui/hud.js';
import { ITEMS } from './src/survival/items.js';
import { createPost } from './src/post/pipeline.js';
import { load as loadVisuals, save as saveVisuals, effectiveVisuals, createAdaptive as createVisualAdaptive, clean as cleanVisuals } from './src/post/settings.js';
import { mountVisualsUi } from './src/ui/visuals-ui.js';
import { mountSettings } from './src/ui/settings-ui.js';
import { confirmDialog } from './src/ui/kit.js';
import { createEditor } from './src/build/edit.js';
import { createBuildUi } from './src/ui/build-ui.js';
import { createLightField } from './src/survival/lights.js';
import { createSurvival } from './src/survival/game.js';
import { createSurvivalUi } from './src/ui/survival-ui.js';
import { createSound } from './src/audio/sound.js';
import { BLOCKS, ID } from './src/blocks/registry.js';
import { createGenerator } from './src/terrain/generator.js';
import { createQuality } from './src/core/quality.js';
import { createAmbience } from './src/audio/ambience.js';
import { createEnvironment } from './src/environment/environment.js';
import { createTestPanel } from './src/ui/testpanel.js';
import { createDragons } from './src/dragons/dragons.js';
import { DRAGONS } from './src/dragons/types.js';
import { createWildlife } from './src/wildlife/wildlife.js';
import { createAnimalAudio } from './src/audio/animals.js';
import { createAvatar, loadSelection, saveSelection } from './src/characters/avatar.js';
import { thirdPersonPosition, VIEWS } from './src/player/view.js';
import { createMenuScene } from './src/menu/scene.js';
import { createSeabed } from './src/environment/seabed.js';
import { createUnderwater } from './src/environment/underwater.js';
import { createFarTerrain } from './src/world/farterrain.js';
import { MATERIALS, CATALOG } from './src/audio/catalog.js';
import { BIOMES } from './src/world/biomes/registry.js';
import { createShadows } from './src/sky/shadows.js';
import { createBiomeManager } from './src/world/biomes/manager.js';
import { createDiscovery } from './src/world/biomes/discovery.js';
import { createBiomeParticles } from './src/environment/biomeparticles.js';
import { createBiomeMap } from './src/ui/biomemap.js';
import { analyzeSpace } from './src/audio/space.js';

const $ = (id) => document.getElementById(id);
const SKY = 0x8ec9f0;
const REPEAT_SECONDS = 0.22;

// Lighting is baked into vertex colours, so colours pass through unconverted.
THREE.ColorManagement.enabled = false;

const storage = {
  get(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};

// Dragon controls (separate from player controls; saved on this device).
const dragonCfg = { sens: 1, bank: 1, invertY: false, size: 1, opacity: 1, left: false };
try { Object.assign(dragonCfg, JSON.parse(storage.get('bv.dragonCfg', '{}'))); } catch { /* defaults */ }
function applyDragonCfg() {
  document.documentElement.style.setProperty('--dz', dragonCfg.size);
  document.documentElement.style.setProperty('--dop', dragonCfg.opacity);
  document.body.classList.toggle('dleft', dragonCfg.left);
  for (const el of document.querySelectorAll('[data-d]')) {
    const k = el.dataset.d; if (el.type === 'checkbox') el.checked = !!dragonCfg[k]; else el.value = dragonCfg[k];
  }
  for (const el of document.querySelectorAll('[data-dv]')) el.textContent = Number(dragonCfg[el.dataset.dv]).toFixed(2);
}
let wasRiding = false;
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

const sound = createSound({ storage });
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock(), true);
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('button') && !e.target.closest('#touch')) sound.play('ui_click');
}, true);
const coarse = matchMedia('(pointer: coarse)').matches;
const quality = createQuality(storage, coarse);
// ---- post-processing (colour filters, bloom, ...). Everything off = the original direct render path.
let visuals = loadVisuals(storage);
const effective = () => effectiveVisuals(visuals, quality.values.preset);
const post = createPost({ renderer, scene, camera, settings: effective() });
const visAdaptive = createVisualAdaptive();
const setVisuals = (patch) => { visuals = cleanVisuals({ ...visuals, ...patch }); saveVisuals(storage, visuals); post.set(effective()); if ('upscale' in patch || 'upsharp' in patch) applyScale(); };
const ambience = createAmbience(sound, storage);
const materialOf = (id) => (MATERIALS.includes(BLOCKS[id].sound) ? BLOCKS[id].sound : 'stone');
/** Block sounds play in 3D at the block, so you hear where it happened. */
function blockSound(kind, id, [x, y, z]) {
  if (BLOCKS[id].liquid) { sound.play3d('splash', { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: 0.6 }); return; }
  sound.play3d(`${kind}_${materialOf(id)}`, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
}
function dragonSound(ev) {
  const pitch = 1 / Math.pow(ev.scale, 0.55);
  const name = ev.name === 'dragon_roar' ? `dragon_roar_${ev.type}` : ev.name;
  let volume = 0.4 + 0.6 * Math.min(1.4, ev.scale);
  let rate = pitch;
  if (ev.name === 'dragon_wing_flap') { volume *= 0.5 + 0.5 * (ev.amp ?? 1); rate *= 0.9 + 0.2 * Math.min(1, ev.speed / 30); }
  if (ev.name === 'dragon_screech') rate *= 0.95 + Math.random() * 0.12;
  sound.play3d(name, { x: ev.x, y: ev.y, z: ev.z, volume, rate: ev.name === 'dragon_roar' ? undefined : rate });
}
let swimTimer = 0, lastSpace = null;
/** Works out the room around the player for echo and underwater muffling (4 times a second). */
function updateSpace() {
  if (state !== 'playing' || !session?.player) return;
  const { voxels } = session;
  const solidAt = (x, y, z) => { const b = BLOCKS[voxels.get(x, y, z)]; return b.solid ? (b.opaque === false ? 2 : 1) : 0; };
  const space = analyzeSpace(solidAt, camera.position.x, camera.position.y, camera.position.z);
  sound.setSpace(space); lastSpace = space;
  const head = BLOCKS[voxels.get(Math.floor(camera.position.x), Math.floor(camera.position.y), Math.floor(camera.position.z))];
  const under = Boolean(head.liquid);
  sound.setUnderwater(under);
  if (under) sound.loop('underwater', 0.5); else sound.stop('underwater');
}
const applyScale = () => {
  const base = Math.min(devicePixelRatio, 1.5), sc = quality.values.scale, up = visuals.upscale === 'spatial';
  // spatial upscaling: the canvas stays at display resolution, the 3D scene is drawn smaller inside the post target and upscaled + sharpened there
  renderer.setPixelRatio(Math.max(0.5, up ? base * Math.max(1, sc) : base * sc));
  post.setScale(up ? Math.min(1, sc) : 1); post.setUpscale(up, visuals.upsharp);
  renderer.setSize(innerWidth, innerHeight, false);
};
let seabed = null, animalAudio = null, wildlife = null, farTerrain = null, avatar = null, menuScene = null, underwater = null;
const uwCfg = { effects: true, particles: 'MEDIUM', view: 1, swim: 1, audio: 1, creature: 1, veg: 1 };
try { Object.assign(uwCfg, JSON.parse(storage.get('bv.uw', '{}'))); } catch { /* defaults */ }
const applyUw = () => { storage.set('bv.uw', JSON.stringify(uwCfg)); underwater?.configure({ effects: uwCfg.effects, particles: uwCfg.particles, viewDistance: uwCfg.view }); animalAudio?.setVolume(uwCfg.creature); seabed?.setDensity(uwCfg.veg); seabed?.setEnabled(uwCfg.veg > 0); };
let viewMode = VIEWS.includes(storage.get('bv.view', 'first')) ? storage.get('bv.view', 'first') : 'first';   // 'first' | 'third' | 'front'
let stride = 0, wasGround = true, inWater = false, env = null, dragons = null, lastPrompt = '';

const hud = createHud({ hotbar: $('hotbar'), toast: $('toast'), debug: $('debug') }, atlasCanvas);
hud.onChange(() => session?.save.requestFlush(1500));   // inventory changes are saved soon (debounced)
let editor = null, buildUi = null, survival = null, svUi = null, lightField = null, lightTimer = 0, lightScans = 0, gameMode = 'creative', selectedMode = storage.get('bv.mode', 'creative') === 'survival' ? 'survival' : 'creative';
let session = null;    // { voxels, pool, streamer, player, seed }
let safeTimer = 0;
let shadows = null;
let biomes = null, particles = null, discovery = null, biomeMap = null, plantTime = 0, safeSpot = null;
const SEA_LEVEL = 32;
let state = 'menu';    // menu | loading | playing | paused
let radius = quality.values.radius;
let breakWait = 0, placeWait = 0, eatCool = 0;

// ---- performance: settings, profiler, scheduler, adaptive quality, developer overlay
const perf = createPerfSettings(storage);
const profiler = createProfiler();
const scheduler = createScheduler();
const adaptive = createAdaptive({ perf, quality });
const limiter = createFrameLimiter();
let playingSince = 0, contextLost = false, editStamp = 0;
const gpuName = (() => {
  let name = null;
  return () => {
    if (name) return name;
    try { const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); name = `${gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)} · WebGL${renderer.capabilities.isWebGL2 ? 2 : 1}`; } catch { name = 'unknown'; }
    return name;
  };
})();
const sumNumbers = (o) => (typeof o === 'number' ? o : o && typeof o === 'object' ? Object.values(o).reduce((a, v) => a + sumNumbers(v), 0) : 0);
const dashboard = createDashboard({
  root: $('perf'), profiler,
  collect: () => ({
    info: renderer.info,
    extra: {
      fpsTarget: perf.effectiveFps, streamer: session?.streamer.stats() ?? {}, entities: dragons?.lodStats().total ?? 0,
      particles: Math.round(sumNumbers(env?.stats())), textureBytes: atlasCanvas.width * atlasCanvas.height * 4, geometryBytes: session?.streamer.geometryBytes() ?? 0,
    },
    shown: { fpsCap: perf.effectiveFps, level: adaptive.level, pressure: adaptive.pressure, scale: quality.values.scale.toFixed(2), radius: quality.values.radius, gpu: gpuName() },
  }),
});
function applyPerf() {
  const v = perf.values;
  dashboard.setVisible(v.overlay); dashboard.setGraph(v.graph);
  scheduler.setBackgroundQuality(v.backgroundSim);
  session?.streamer.setBudget(v.chunkBudget);
  dragons?.setViewDistance(v.entityDistance);
  $('p-auto').checked = v.auto; $('p-res').checked = v.adaptiveRes; $('p-battery').checked = v.batterySaver;
  $('p-fps').value = String(v.fpsTarget); $('p-entity').value = v.entityDistance; $('p-entity-value').textContent = `${v.entityDistance} blocks`;
  $('p-bg').value = String(v.backgroundSim);
  $('p-note').textContent = v.batterySaver ? 'Battery saver: 30 FPS cap, lower resolution, shorter view, fewer particles.' : v.auto ? 'Quality is lowered automatically if the game runs slowly, and restored when it is smooth again. Your own settings are not changed.' : 'Automatic quality is off.';
}
perf.onChange(applyPerf);

function setState(next) {
  state = next;
  document.body.dataset.state = next;
  if (next === 'paused') sound.play('pause');
  else if (state === 'paused' && next === 'playing') sound.play('resume');
  if (next === 'menu') sound.loop('music_menu', 0.5); else sound.stop('music_menu');
  if (next !== 'playing') { sound.stop('flight_wind'); sound.stop('underwater'); sound.setUnderwater(false); }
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
  look: (dx, dy) => { if (state === 'playing') { const r = dragons?.mounted; look(session.player, dx * (r ? dragonCfg.sens : 1), dy * (r ? dragonCfg.sens * (dragonCfg.invertY ? -1 : 1) : 1)); } },
  select: (i) => { if (svUi) svUi.select(i); else hud.select(i); if (state === 'playing') sound.play('hotbar_select'); },
  cycle: (s) => { if (svUi) svUi.cycle(s); else hud.cycle(s); if (state === 'playing') sound.play('hotbar_select'); },
  pick: () => {
    const hit = target(session.player, session.voxels);
    if (hit && !svUi) hud.pick(hit.id);
  },
  pause: () => { if (state === 'playing' && !panel.isOpen()) setState('paused'); },
  escape: () => {
    if (svUi?.isOpen()) { svUi.close(); return; }
    if (biomeMap?.isOpen) { biomeMap.close(); return; }
    if (panel.isOpen()) panel.close();
    else if (state === 'playing') setState('paused');
    else if (state === 'paused') { setState('playing'); if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.(); }
  },
  map: () => {
    if (!session?.player) return;
    if (biomeMap.isOpen) { biomeMap.close(); return; }
    if (state === 'playing') { setState('paused'); if (document.pointerLockElement) document.exitPointerLock(); }
    if (state === 'paused') biomeMap.open(session.player);
  },
  toggleView: () => { if (state === 'playing') setView(VIEWS[(VIEWS.indexOf(viewMode) + 1) % VIEWS.length]); },
  toggleFly: () => { if (state === 'playing' && !dragons?.mounted) setFly(!session.player.flying); },
  interact: () => {
    if (state !== 'playing' || !dragons) return;
    const message = dragons.interact(session.player);
    if (message) hud.message(message); else if (svUi) svUi.toggle();
  },
  togglePanel: () => { if (state === 'playing' || state === 'paused') togglePanel(); },
  togglePause: () => {
    if (state === 'playing') setState('paused');
    else if (state === 'paused') setState('playing');
  },
};
/** Water entry/exit, diving and surfacing sounds from the swim state machine. */
function handleSwimEvents(player) {
  const sw = player.swim; if (!sw) return;
  document.body.classList.toggle('swimming', sw.swimming);
  for (const e of sw.events) {
    if (e === 'enter') sound.play('splash', 0.7 * uwCfg.audio); else if (e === 'splash_big') sound.play('splash', 1);
    else if (e === 'submerge') { sound.play('splash', 0.35 * uwCfg.audio); sound.play('swim', 0.5 * uwCfg.audio); }
    else if (e === 'surface') sound.play('splash', 0.3 * uwCfg.audio);
    else if (e === 'exit_start') sound.play('swim', 0.8);
    else if (e === 'exit_done') sound.play('land', 0.5);
  }
  sw.events.length = 0;
}
function setView(v) {
  viewMode = VIEWS.includes(v) ? v : 'first';
  storage.set('bv.view', viewMode);
  const sel = $('view'); if (sel) sel.value = viewMode;
  hud.message(viewMode === 'first' ? 'First person' : viewMode === 'third' ? 'Third person' : 'Third person (front)', 1200);
}
function setFly(on) {
  if (!session?.player) return;
  session.player.flying = on;
  if (on) session.player.vel.y = 0;
  hud.message(on ? 'Flying on' : 'Flying off');
  sound.play(on ? 'fly_on' : 'fly_off');
}
function groundPlayer() {
  const p = session?.player; if (!p) return;
  p.pos.y = session.heightAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) + 2;
  p.vel.x = p.vel.y = p.vel.z = 0;
  setFly(false);
}
function togglePanel() {
  panel.toggle();
  sound.play(panel.isOpen() ? 'ui_open' : 'ui_close');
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
  getWildlife: () => wildlife,
  getFar: () => farTerrain,
  getSpace: () => lastSpace,
  biomeTools: {
    getBiomes: () => biomes, getDiscovery: () => discovery, getParticles: () => particles,
    list: BIOMES.map((b) => ({ id: b.id, name: b.name })),
    teleport: (id) => {
      const p = session?.player, g = session?.generator; if (!p || !g) return;
      const hit = g.findBiome(id, p.pos.x, p.pos.z, 9000, 96);
      if (!hit) { hud.message('No such biome found within 9 km'); return; }
      p.pos.x = hit.x; p.pos.y = hit.y + 1; p.pos.z = hit.z; p.vel.x = p.vel.y = p.vel.z = 0;
      biomes?.snap(hit.x, hit.y, hit.z); safeSpot = { x: hit.x, y: hit.y + 1, z: hit.z };
      hud.message(`Teleported: ${BIOMES.find((b) => b.id === id).name}`, 2000);
    },
  },
  perfTools: { perf, profiler, adaptive, scheduler, dashboard, applyPerf, getSave: () => session?.save, getDragons: () => dragons },
  testSound: (name) => {
    const p = session?.player; if (!p) return sound.play(name);
    const def = CATALOG[name];
    if (def?.spatial) sound.play3d(name, { x: p.pos.x - Math.sin(p.yaw) * 7, y: p.pos.y + 1.2, z: p.pos.z - Math.cos(p.yaw) * 7, volume: 1 });
    else if (def?.loop) { if (sound.isLooping(name)) sound.stop(name); else { sound.loop(name, def.vol); setTimeout(() => sound.stop(name), 3500); } }
    else sound.play(name);
  },
});
quality.onChange(() => { post.set(effective()); applyScale(); applyRadius(quality.values.radius); applyVegetation(); });

function applyVegetation() {
  const q = quality.values;
  session?.streamer.setVegetation({ radius: q.veg, bend: q.vegAnim ? 1 : 0, wind: q.vegAnim ? 0.12 : 0, density: q.plants });
  session?.streamer.setTreeQuality(q.trees);
  shadows?.setUserTier(q.shadows);
  shadows?.setDarkness(q.shadowDark);
  shadows?.setTreeShadows(q.shadowTrees);
  particles?.setBudget(Math.min(2, q.density));
  wildlife?.setAmount(q.animals ?? 0.7);
  farTerrain?.configure(radius, q.farDist ?? 0);
}

function applyRadius(value) {
  radius = Math.max(RENDER_DISTANCE.min, Math.min(RENDER_DISTANCE.max, value));
  if (quality.values.radius !== radius) quality.set('radius', radius);
  $('radius').value = radius;
  $('radius-value').textContent = `${radius} chunks`;
  if (!env) { scene.fog.near = radius * CHUNK * 0.55; scene.fog.far = radius * CHUNK * 0.98; }
  session?.streamer.setRadius(radius);
}

/** Frees the current world (game or menu scene) without changing screens. */
function teardown() {
  buildUi?.dispose(); buildUi = null; editor = null; delete document.body.dataset.uiBuild;
  svUi?.dispose(); svUi = null; lightField = null; survival?.dispose(); survival = null; delete document.body.dataset.ui; document.body.dataset.mode = 'creative';
  menuScene?.dispose(); menuScene = null; document.body.classList.remove('scene-on'); camera.clearViewOffset(); camera.fov = 72; camera.updateProjectionMatrix();
  shadows?.dispose(); shadows = null;
  discovery?.flush(); particles?.dispose(); particles = null; biomes = null; biomeMap?.close();
  dragons?.dispose(); dragons = null; avatar?.dispose(); avatar = null; underwater?.dispose(); underwater = null; seabed?.dispose(); seabed = null; document.body.classList.remove('swimming'); wildlife?.dispose(); wildlife = null; animalAudio = null; farTerrain?.dispose(); farTerrain = null; session?.farPool?.terminate(); env?.dispose(); env = null;
  panel?.close();
  session?.save.close();
  session?.pool.terminate();
  session?.streamer.destroy();
  session = null;
  outline.visible = false;
  adaptive.reset();
}
function quit() {
  teardown();
  renderWorlds();
  setState('menu');
  startMenuWorld();
}
/** The cinematic menu is a real (throw-away) world; it can be switched off for slow phones. */
const menuSceneEnabled = () => storage.get('bv.menuScene', '1') !== '0';
function startMenuWorld() {
  if (session || !menuSceneEnabled()) return;
  try { start({ menu: true }); } catch (err) { console.warn('Menu scene unavailable', err); teardown(); }
}

function fail(message) {
  quit();
  $('error').textContent = message;
}

const worldIndex = createWorldIndex(storage);
const worldIdOf = (seed) => `${seed}#biomes1`;
function start({ menu = false, seed: forcedSeed = null, mode: forcedMode = null } = {}) {
  gameMode = menu ? 'creative' : (forcedMode ?? selectedMode);
  const seed = menu ? 'reworld-menu' : (forcedSeed ?? ($('seed').value.trim() || String(Math.floor(Math.random() * 1e9))));
  if (!menu) { storage.set('blockverse.seed', seed); $('error').textContent = ''; setState('loading'); worldIndex.touch({ world: worldIdOf(seed), seed, mode: gameMode }); }

  const voxels = createVoxels();
  const generator = createGenerator(seed);
  const worldId = menu ? 'menu#1' : worldIdOf(seed);   // new terrain: older saved edits belong to the old world shape, so they are kept but not applied
  discovery = createDiscovery({ storage: menu ? { get: (k, d) => d, set() {} } : storage, world: worldId });
  const init = { type: 'init', seed };
  let inlineReady = false;
  const pool = createWorkerPool({
    size: perf.values.workers || Math.max(1, Math.min(coarse ? 2 : 3, (navigator.hardwareConcurrency ?? 4) - 1)),
    make: () => new Worker(new URL('./src/terrain/worker.js', import.meta.url), { type: 'module' }),
    init,
    // Used only when workers are unavailable or keep crashing: the same code on the main thread.
    inline: (msg) => { if (!inlineReady && msg.type !== 'init') { handleWorld(init); } inlineReady = true; return handleWorld(msg)[0]; },
    onInit: (msg) => {
      if (!session || session.pool !== pool) return;
      session.player = createPlayer(msg.spawn);
      const saved = menu ? null : session.save.meta;
      const pose = saved?.player;
      if (menu) {
        menuScene = createMenuScene({ scene, camera, voxels, generator, streamer: session.streamer, density: Math.min(1.5, quality.values.density), quality: quality.values.preset });
        const sp = menuScene.spot;
        if (sp) { Object.assign(session.player.pos, { x: sp.x + 0.5, y: sp.h + 3, z: sp.z + 0.5 }); }
        session.streamer.setRadius(Math.min(5, radius));
      } else if (pose) {               // already validated by the save system (finite numbers, sane height)
        Object.assign(session.player.pos, { x: pose.x, y: pose.y, z: pose.z });
        session.player.yaw = pose.yaw; session.player.pitch = pose.pitch;
        session.pendingPose = pose;     // moved out of terrain / into a safe swim position once its chunk is loaded
        if (pose.view) { viewMode = pose.view; storage.set('bv.view', viewMode); $('view').value = viewMode; }
        if (pose.flying) session.player.flying = true;
        hud.message(session.save.recovered ? 'Restored from the previous checkpoint' : 'Continuing your world', 3000);
      }
      if (!menu && saved?.mode) gameMode = saved.mode;     // a saved world keeps the mode it was created in
      if (!menu && saved?.inventory) hud.restore(saved.inventory);
      if (!menu) worldIndex.touch({ world: worldIdOf(seed), seed, mode: gameMode });
      document.body.dataset.mode = gameMode;
      if (!menu && gameMode === 'survival') {
        survival = createSurvival({ scene, voxels }); lightField = createLightField(voxels);
        if (saved?.survival) survival.load(saved.survival);
        svUi = createSurvivalUi({
          scene, hotbar: $('hotbar'), atlasCanvas, survival: () => survival, getPlayer: () => session?.player, message: (t, ms) => hud.message(t, ms),
          onChange: () => session?.save.requestFlush(1500),
          onOpen: () => { document.body.dataset.ui = 'inv'; setState('paused'); },
          onClose: () => { delete document.body.dataset.ui; setState('playing'); if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.(); },
          respawn: () => {
            const pl = session.player; survival.respawn(); Object.assign(pl.pos, pl.spawn); pl.vel.x = pl.vel.y = pl.vel.z = 0; safeSpot = { ...pl.spawn };
            delete document.body.dataset.ui; setState('playing'); hud.message('Respawned at spawn', 2000);
          },
        });
        svUi.renderHotbar();
      }
      if (!menu) {
        editor = createEditor({ voxels, markDirty: (k) => session.streamer.markDirty(k), inv: survival ? survival.inv : null });
        buildUi = createBuildUi({
          scene, voxels, getPlayer: () => session?.player, getEditor: () => editor, mode: () => gameMode, message: (t, ms) => hud.message(t, ms),
          getMaterial: () => { const id = survival ? (survival.inv.selectedStack()?.id ?? null) : hud.current(); return id != null && BLOCKS[id] && !BLOCKS[id].liquid && BLOCKS[id].family !== 'door' && id !== ID.air && (!survival || ITEMS[id]?.kind === 'block') ? id : null; },
          onChange: () => session?.save.requestFlush(2500),
        });
        document.body.dataset.uiBuild = '1';
      }
      dragons = createDragons({ scene, camera, voxels });
      if (!menu && saved?.dragons?.length) { try { dragons.restore(saved.dragons.filter((d) => DRAGONS[d.type])); } catch (e) { console.warn('dragon restore failed', e); } }
      avatar = createAvatar({ scene, selection: loadSelection(storage) });
      underwater = createUnderwater({ scene, camera, voxels: () => voxels }); seabed = createSeabed({ scene, generator, seed }); applyUw();
      dragons.setViewDistance(perf.values.entityDistance);
      {
        const key = `bv.wild.${worldId}`; let seen = [];
        try { seen = JSON.parse(storage.get(key, '[]')); } catch { /* none yet */ }
        wildlife = createWildlife({ scene, voxels, generator, seed, discovered: seen,
          onDiscover: (sp, n) => { hud.message(`New animal: ${sp.name} (${sp.rarity}) · ${n}/${wildlife?.total ?? ''}`, 3500); storage.set(key, JSON.stringify(wildlife.discovered())); } });
        animalAudio = createAnimalAudio({ sound, volume: uwCfg.creature });
        wildlife.setAmount(quality.values.animals); wildlife.setDrawDistance(Math.min(160, perf.values.entityDistance));
      }
      env = createEnvironment({ scene, camera, renderer, streamer, sound, ambience, seed, quality, heightAt });
      biomes = createBiomeManager({ generator, discovery, hud, atmosphere: env.atmosphere });
      env.setBiomeAudio(biomes.audio);
      env.weather.setBias((n) => biomes.weatherBias(n));
      particles = createBiomeParticles(scene);
      farTerrain = createFarTerrain({ scene, pool: session.farPool });
      applyVegetation();
      biomes.snap(session.player.pos.x, session.player.pos.y, session.player.pos.z);
      safeSpot = { x: session.player.pos.x, y: session.player.pos.y, z: session.player.pos.z };
      if (saved?.env) { try { env.restore(saved.env); } catch { /* old or damaged clock data: start fresh */ } }
      if (menu) {          // calm, clear, bright morning; no tornadoes behind the menu
        env.clock.running = false; env.setTime(9.2);
        env.weather.setAuto(false); env.weather.setAutoTornado(false); env.weather.set('clear', { instant: true });
      }
    },
  });
  shadows = createShadows({ renderer, scene });
  shadows.setUserTier(quality.values.shadows);
  shadows.setDarkness(quality.values.shadowDark);
  shadows.setTreeShadows(quality.values.shadowTrees);
  const streamer = createStreamer({ scene, voxels, pool, atlas, shadowUniforms: shadows.uniforms, shadowLayer: shadows.layer });
  streamer.onMeshApplied((cx, cz, edit) => { const p = session?.player; if (p) shadows.markDirty(cx * 16 + 8, cz * 16 + 8, edit, p.pos.x, p.pos.z); });
  streamer.setBudget(perf.values.chunkBudget);
  const heightAt = (x, z) => generator.heightAt(x, z);

  // First launch only: time this device and pick a starting profile. Players who already chose
  // their own graphics settings are never changed.
  if (!perf.values.firstRunDone) {
    const hadChoice = storage.get('blockverse.quality', null) !== null;
    if (!hadChoice) {
      // Default is Medium for everyone (user's choice); the benchmark only supplies the "restore recommended" target.
      const cpuMs = runBenchmark({ generator, meshChunk });
      const rec = recommendPreset({ cpuMs, cores: navigator.hardwareConcurrency ?? 4, memoryGB: navigator.deviceMemory ?? 4, coarse, pixels: innerWidth * innerHeight * devicePixelRatio ** 2 });
      storage.set('blockverse.recommended', rec);
      perf.set('auto', true);      // adaptive optimisation may still lower detail temporarily if the game runs slowly
    }
    perf.set('firstRunDone', true);
  }

  const noSave = { meta: null, load: () => Promise.resolve(), close() {}, touch() {}, flush() {} };   // the menu scene is never saved
  const save = menu ? noSave : createWorldSave({
    world: worldId, voxels,
    getMeta: () => {
      const p = session?.player;
      return {
        seed, mode: gameMode, health: survival ? survival.stats.health : null, survival: survival ? survival.serialize() : null,
        player: p ? { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, swimming: Boolean(p.swim?.swimming), flying: p.flying, crouching: p.crouching, view: viewMode } : null,
        inventory: hud.snapshot(), character: loadSelection(storage), dragons: dragons ? dragons.serialize() : [],
        env: env ? env.serialize() : null,
      };
    },
    onStatus: (st) => hud.message(st.ok ? 'Saved again' : st.message),
  });
  voxels.onEdit(() => { editStamp++; });
  // A second, single worker builds far-terrain tiles so they never queue behind chunk generation.
  const farPool = createWorkerPool({
    size: 1,
    make: () => new Worker(new URL('./src/terrain/worker.js', import.meta.url), { type: 'module' }),
    init, inline: (msg) => { if (!inlineReady && msg.type !== 'init') { handleWorld(init); } inlineReady = true; return handleWorld(msg)[0]; },
  });
  session = { voxels, pool, farPool, streamer, player: null, seed, heightAt, save, generator, menu };
  applyRadius(radius);
  // Saved block changes must be known before any chunk is built, so read the save first.
  save.load()
    .catch(() => hud.message('Saved changes could not be read: saving is off for this session'))
    .finally(() => { if (session?.pool === pool) farPool.start(); if (session?.pool === pool && !pool.start()) console.warn('Web Workers unavailable: world runs on the main thread.'); });
}

/** Runs an action once on press, then repeats while held. */
function repeat(isHeld, wait, dt, fn, onDone) {
  if (!isHeld) return 0;
  if (wait > dt) return wait - dt;
  const keys = fn();
  if (keys) { session.streamer.markDirty(keys); onDone(); }
  return REPEAT_SECONDS;
}

/** Menu scene: push the subject away from the UI panel (right on wide screens, up on portrait phones). */
function applyMenuView() {
  if (!session?.menu) { camera.clearViewOffset(); if (camera.fov !== 72 && !dragons?.mounted) { camera.fov = 72; camera.updateProjectionMatrix(); } return; }
  const W = innerWidth, H = innerHeight;
  camera.fov = 40;
  if (W > H) camera.setViewOffset(W, H, -W * 0.15, 0, W, H); else camera.setViewOffset(W, H, 0, H * 0.14, W, H);
}
function resize() {
  applyScale();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyMenuView();
}
addEventListener('resize', resize);
resize();

const eyeView = (p) => {
  const c = Math.cos(p.pitch);
  return { x: camera.position.x, y: camera.position.y, z: camera.position.z, fx: -Math.sin(p.yaw) * c, fy: Math.sin(p.pitch), fz: -Math.cos(p.yaw) * c };
};
let last = performance.now(), frames = 0, fpsTime = 0, fps = 0;
/** Raycast for the block outline only when the view or the world changed (not every frame). */
const aimCache = { x: NaN, y: NaN, z: NaN, yaw: NaN, pitch: NaN, stamp: -1, chunks: -1, hit: null };
function aimedBlock(player, voxels) {
  const c = aimCache, chunks = voxels.chunks.size;
  if (c.x === player.pos.x && c.y === player.pos.y && c.z === player.pos.z && c.yaw === player.yaw && c.pitch === player.pitch && c.stamp === editStamp && c.chunks === chunks) return c.hit;
  c.x = player.pos.x; c.y = player.pos.y; c.z = player.pos.z; c.yaw = player.yaw; c.pitch = player.pitch; c.stamp = editStamp; c.chunks = chunks;
  return (c.hit = target(player, voxels));
}

renderer.setAnimationLoop((now) => {
  // Frame limiter (FPS target / battery saver): skip animation frames that arrive too early.
  // The due time advances by whole frame gaps, so 45 FPS on a 60 Hz screen averages 45.
  if (!limiter.shouldRender(now, perf.effectiveFps)) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  // Nothing moves behind the menu or pause screen, so skip the work.
  if (!session?.player || !env || state === 'paused' || contextLost) return;
  const { player, voxels, streamer } = session;
  profiler.frameStart(now);
  scheduler.tick(dt);
  adaptive.update(dt);
  if (visuals.adaptive && post.isActive()) { visAdaptive.setBudget(Math.max(24, (1000 / Math.max(10, perf.effectiveFps)) * 1.4)); if (visAdaptive.push(dt * 1000, dt)) post.setLevel(visAdaptive.level); } else if (post.level) { visAdaptive.reset(); post.setLevel(0); }

  profiler.begin('streamer');
  streamer.update(player.pos.x, player.pos.z, dt, -Math.sin(player.yaw), -Math.cos(player.yaw), scene.fog.far, eyeView(player));
  profiler.end('streamer');
  if (!dragons.mounted) camera.position.set(player.pos.x, player.pos.y + player.eye, player.pos.z);
  profiler.begin('env');
  player.drift = env.update(dt, player, voxels);
  profiler.end('env');
  profiler.begin('far');
  farTerrain?.update(player.pos.x, player.pos.z, env.tint, dt);
  profiler.end('far');
  profiler.begin('shadows');
  shadows?.update(dt, { state: env.state, weather: env.weather.values, focus: player.pos, underground: biomes?.underground ?? false, adaptiveLevel: adaptive.level, frameDt: dt });
  profiler.end('shadows');
  if (biomes) {
    profiler.begin('biomes');
    biomes.update(dt, player, { night: env.state.night });
    const w = env.weather.values, windX = Math.cos(w.windDir) * w.wind, windZ = Math.sin(w.windDir) * w.wind;
    particles.update(dt, { camera, kind: biomes.particleKind, night: env.state.night, windX, windZ, pxScale: (renderer.domElement.height / 2) / Math.tan(camera.fov * Math.PI / 360), enabled: quality.values.vegAnim > 0 || quality.values.density > 0 });
    plantTime += dt;
    if (quality.values.vegAnim) { streamer.setVegetation({ wind: Math.max(0, Math.min(0.4, 0.06 + w.wind * 0.012)) }); streamer.animatePlants(plantTime, player.pos.x, player.pos.y, player.pos.z); }
    biomeMap?.update(player);
    profiler.end('biomes');
  }
  dragons.setTint(...env.tint); wildlife?.setTint(...env.tint);
  if (session.pendingPose) {
    const pp = session.pendingPose, w = { isLoaded: (x, z) => voxels.isLoaded(x, z), get: (x, y, z) => voxels.get(x, y, z), solid: (id) => BLOCKS[id].solid, water: (id) => BLOCKS[id].liquid && id === ID.water };
    const r = safeRestorePose(pp, w, { height: player.height });
    if (r.ready) { player.pos.x = r.x; player.pos.y = r.y; player.pos.z = r.z; player.vel.x = player.vel.y = player.vel.z = 0; session.pendingPose = null; safeSpot = { x: r.x, y: r.y, z: r.z }; }
  }
  if (state === 'loading' && streamer.stats().meshes >= 9) { setState('playing'); profiler.reset(); playingSince = now; }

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
    if (!dragons.mounted) {
      updatePlayer(player, controls, voxels, dt, { swim: { speed: uwCfg.swim, time: performance.now() / 1000 } });
      handleSwimEvents(player);
    }
    profiler.begin('update');
    const riding = !!dragons.mounted;
    if (riding !== wasRiding) {            // HUD swap: release every held touch/key so nothing sticks
      wasRiding = riding; touch.reset(); desktop.reset();
      document.body.classList.toggle('riding', riding); $('dragon-hud').hidden = !riding;
    }
    wildlife?.update(dt, player, { night: env.state.night });
    if (animalAudio && wildlife) animalAudio.update(dt, wildlife.list(), { x: player.pos.x, y: player.pos.y, z: player.pos.z, night: env.state.night, underwater: underwater?.info?.under ?? false }, performance.now() / 1000);
    dragons.update(dt, player, { ...controls, glide: b.glide && riding }, { bankScale: dragonCfg.bank });
    profiler.end('update');
    if (wasGround && player.vel.y > 5) sound.play('jump', 0.8);
    if (!wasGround && player.onGround && fallSpeed < -9) sound.play(fallSpeed < -18 ? 'land_hard' : 'land', Math.min(1, -fallSpeed / 25));
    wasGround = player.onGround;
    const inLiquid = BLOCKS[voxels.get(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z))].liquid;
    if (inLiquid !== inWater) {
      inWater = inLiquid;
      if (inWater) { sound.play('splash'); sound.loop('water', 0.5); } else sound.stop('water');
    }
    {
      const fx = Math.floor(player.pos.x), fz = Math.floor(player.pos.z);
      const hot = BLOCKS[voxels.get(fx, Math.floor(player.pos.y + 0.2), fz)].hot || BLOCKS[voxels.get(fx, Math.floor(player.pos.y + 1.4), fz)].hot;
      if (hot && survival) { survival.stats.damage(dt * 5, 'lava'); }
      else if (hot && safeSpot) {
        Object.assign(player.pos, safeSpot); player.vel.x = player.vel.y = player.vel.z = 0;
        hud.message('The lava burned you: back to your last safe spot', 2500); sound.play('splash', 0.4);
      } else if (player.onGround && !inLiquid) { safeTimer += dt; if (safeTimer > 0.6) { safeTimer = 0; const under = BLOCKS[voxels.get(fx, Math.floor(player.pos.y - 0.5), fz)]; if (!under.hot) safeSpot = { x: player.pos.x, y: player.pos.y + 0.1, z: player.pos.z }; } }
    }
    swimTimer -= dt;
    if (inWater && swimTimer <= 0 && Math.hypot(player.vel.x, player.vel.z) > 1) { sound.play('swim'); swimTimer = 0.85; }
    if (!dragons.mounted && player.onGround && !player.crouching) {
      stride += Math.hypot(player.vel.x, player.vel.z) * dt;
      if (stride > 2.2) {
        stride = 0;
        const under = BLOCKS[voxels.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z))];
        if (under.solid) sound.play(`step_${under.sound}`, 0.7);
      }
    }
    if (survival) {
      survival.drops.setTint(...env.tint);
      lightTimer -= dt;
      if (lightTimer <= 0) { lightTimer = 0.5; lightField.scan(player.pos.x, player.pos.y + 1, player.pos.z); lightScans++; }
      session.streamer.setLights(lightField.lights, Math.min(1, 0.4 + 0.6 * Math.max(env.state.night, biomes?.underground ? 1 : 0)), performance.now() / 1000);
      if (!dragons.mounted && !svUi.isOpen()) {
        eatCool -= dt;
        const held = desktop.held.break || touch.held.break;
        const keys = survival.mine(dt, held, player);
        if (keys) session.streamer.markDirty(keys);
        if (held && survival.mining.progress > 0 && (survival.mining.swing = (survival.mining.swing ?? 0) - dt) <= 0) { avatar?.swing(); survival.mining.swing = 0.35; }
        placeWait = repeat(desktop.held.place || touch.held.place, placeWait, dt, () => {
          if (eatCool > 0) return null;
          const r = survival.useItem(player, { crouching: player.crouching });
          if (!r) return null;
          if (r.open) { svUi.openPanel(r.open, r.pos); return null; }
          if (r.ate) { eatCool = 1.2; return null; }
          return r.keys;
        }, () => avatar?.swing());
      }
      if (survival.update(dt, player, { inWater, sprinting: Boolean(controls.sprint) })) { svUi.showDeath(`Cause: ${survival.stats.lastCause || 'unknown'}`); document.body.dataset.ui = 'inv'; setState('paused'); }
      for (const ev of survival.events.splice(0)) {
        const nm = ITEMS[ev.id]?.name ?? '';
        if (ev.type === 'collect') { hud.message(`+${ev.n} ${nm}`, 900); sound.play('hotbar_select', 0.35); svUi.renderHotbar(); session.save.requestFlush(2500); }
        else if (ev.type === 'broke') { blockSound('break', ev.id, ev.block); lightTimer = 0; svUi.renderHotbar(); session.save.requestFlush(2500); }
        else if (ev.type === 'placed') { blockSound('place', ev.id, ev.block); svUi.renderHotbar(); lightTimer = 0; session.save.requestFlush(2500); }
        else if (ev.type === 'door') { sound.play(ev.open ? 'ui_open' : 'ui_close', 0.5); session.save.requestFlush(2500); }
        else if (ev.type === 'ate') { hud.message(`Ate ${nm}`, 1000); svUi.renderHotbar(); }
        else if (ev.type === 'tool_broke') { hud.message(`${nm} broke!`, 1800); svUi.renderHotbar(); }
        else if (ev.type === 'tool_worn') svUi.renderHotbar();
      }
      svUi.frame(player);
    } else {
    if (!dragons.mounted) {
      let hit = null;
      breakWait = repeat(desktop.held.break || touch.held.break, breakWait, dt, () => { hit = target(player, voxels); return breakBlock(player, voxels); }, () => { avatar?.swing(); if (hit) blockSound('break', hit.id, hit.block); });
    }
    if (!dragons.mounted) {
      let spot = null;
      placeWait = repeat(desktop.held.place || touch.held.place, placeWait, dt, () => { const h = target(player, voxels); spot = h && h.block.map((c, i) => c + h.normal[i]); return placeBlock(player, voxels, hud.current()); }, () => { avatar?.swing(); if (spot) blockSound('place', hud.current(), spot); });
    }
    }
  }

  buildUi?.frame();

  if (session.menu) {
    const w = env.weather.values;
    if (menuScene?.update(dt, { tint: env.tint, windX: Math.cos(w.windDir) * w.wind * 0.3, windZ: Math.sin(w.windDir) * w.wind * 0.3 }) && !document.body.classList.contains('scene-on')) { document.body.classList.add('scene-on'); applyMenuView(); }
  } else if (!dragons.rideCamera(dt, player)) {
    if (viewMode !== 'first' && state === 'playing') {
      // Third person moves only the camera: aiming and block breaking still ray-cast from the eye.
      const c = thirdPersonPosition(player, voxels, 3.8, viewMode === 'front');
      camera.position.set(c.x, c.y, c.z);
      camera.rotation.set(viewMode === 'front' ? -player.pitch : player.pitch, viewMode === 'front' ? player.yaw + Math.PI : player.yaw, 0);
    } else {
      camera.position.set(player.pos.x, player.pos.y + player.eye, player.pos.z);
      camera.rotation.set(player.pitch, player.yaw, 0);
    }
  }
  if (seabed) { seabed.setTint(...env.tint); seabed.update(dt, player); }
  underwater?.update(dt, { sunLight: 1 - env.state.night * 0.7 });
  if (!session.menu) avatar?.update(dt, player, { visible: viewMode !== 'first' && state === 'playing' && !dragons.mounted, inWater, tint: env.tint });
  camera.updateMatrixWorld();
  sound.setListener(camera);
  for (const ev of dragons.drainEvents()) if (state === 'playing') dragonSound(ev);
  if (state === 'playing') {
    const ride = dragons.mounted, airborne = ride ? ride.mode === 'air' : player.flying;
    if (airborne) {
      const v = ride ? ride.speed : Math.hypot(player.vel.x, player.vel.y, player.vel.z);
      const k = Math.min(1.2, v / 28);
      sound.loop('flight_wind', 0, 1);
      sound.setLoopVolume('flight_wind', 0.65 * k * k, 0.8 + 0.5 * k);
    } else sound.stop('flight_wind');
  }
  const prompt = state === 'playing' ? dragons.prompt(player) : '';
  if (prompt !== lastPrompt) {
    lastPrompt = prompt; $('prompt').textContent = prompt;
    $('b-interact').style.display = prompt ? 'block' : 'none';
    $('b-interact').textContent = dragons.mounted ? 'Dismount' : /tame/.test(prompt) ? 'Feed' : /ride/.test(prompt) ? 'Ride' : 'Dragon';
  }
  const hit = dragons.mounted || session.menu ? null : aimedBlock(player, voxels);
  outline.visible = Boolean(hit);
  if (hit) outline.position.set(...hit.block);
  profiler.begin('render');
  post.render(performance.now() / 1000);
  profiler.end('render');
  profiler.frameEnd();
  dashboard.update(dt);

  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    const p = player.pos;
    fps = Math.round(frames / fpsTime);
    const warn = env.tornado && env.tornadoDistance < 260 ? `  ⚠ TORNADO ${Math.round(env.tornadoDistance)} m` : '';
    const bi = biomes, cl = bi?.climate, bdbg = bi ? ` · ${bi.current.name} · ${cl ? `t ${cl.t.toFixed(2)} m ${cl.m.toFixed(2)}` : ''} · alt ${Math.round(p.y - SEA_LEVEL)}${bi.underground ? ' · cavern' : ''}` : '';
    const shd = shadows?.stats.active ? ` · shadow T${shadows.stats.tier} ${shadows.stats.renders}x ${shadows.stats.avgMs.toFixed(1)}ms` : '';
    hud.setDebug(`${fps} FPS · ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)} · ${streamer.stats().meshes} chunks · seed ${session.seed}${bdbg}${shd}${warn}${survival ? ` · ${renderer.info.render.calls} calls · ${renderer.info.render.triangles} tris · drops ${survival.drops.count} · items ${survival.inv.totalItems()} · rebuilds ${survival.count.rebuilt} · lights ${lightField.lights.length} (${lightScans} scans)` : ''}`);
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
function beginGame(seed, mode = null) {
  document.activeElement?.blur();
  const go = () => { teardown(); start({ seed, mode }); if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.(); setTimeout(() => $('menu-fade').classList.remove('on'), 300); };
  if (session?.menu) { $('menu-fade').classList.add('on'); sound.play('ui_open', 0.6); setTimeout(go, 520); }   // soft fade from the menu scene into loading
  else go();
}
function applyModeButtons() { for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === selectedMode); }
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => { selectedMode = b.dataset.mode === 'survival' ? 'survival' : 'creative'; storage.set('bv.mode', selectedMode); applyModeButtons(); sound.play('ui_open', 0.4); });
applyModeButtons();
$('start').addEventListener('submit', (e) => {
  e.preventDefault();
  const typed = $('seed').value.trim(), existing = typed && worldIndex.list().find((w) => w.seed === typed);
  if (existing) return beginGame(typed);                                  // same seed = same world: resumes its save
  if (worldIndex.list().length && !confirm('Start a NEW world? Your saved world stays safe; use CONTINUE or the saved worlds list to go back to it.')) return;
  beginGame(typed || String(Math.floor(Math.random() * 1e9)));
});
function renderWorlds() {
  const last = worldIndex.last(), list = worldIndex.list();
  $('m-continue').hidden = !last; if (last) $('m-continue').firstElementChild.textContent = `CONTINUE`, $('m-continue-sub').textContent = `seed ${last.seed.slice(0, 14)}`;
  $('m-worlds').replaceChildren(...list.map((w) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'm-mode'; b.textContent = `Resume${w.mode === 'survival' ? ' (Survival)' : ''}: ${w.seed.slice(0, 18)}`; b.addEventListener('click', () => beginGame(w.seed, w.mode)); return b; }));
  $('m-worlds-wrap').hidden = !list.length;
}
$('m-continue').addEventListener('click', () => { const last = worldIndex.last(); if (last) beginGame(last.seed, last.mode); });
renderWorlds();

// ---- underwater settings (pause menu)
$('uw-effects').checked = uwCfg.effects; $('uw-particles').value = uwCfg.particles; $('uw-view').value = uwCfg.view; $('uw-swim').value = uwCfg.swim; $('uw-audio').value = uwCfg.audio; $('uw-creature').value = uwCfg.creature; $('uw-veg').value = uwCfg.veg;
const uwBind = (id, key, conv = (v) => v) => $(id).addEventListener('input', (e) => { uwCfg[key] = conv(e.target.type === 'checkbox' ? e.target.checked : e.target.value); applyUw(); });
uwBind('uw-effects', 'effects'); uwBind('uw-particles', 'particles'); uwBind('uw-view', 'view', Number); uwBind('uw-swim', 'swim', Number); uwBind('uw-creature', 'creature', Number); uwBind('uw-veg', 'veg', Number);
uwBind('uw-audio', 'audio', Number);
// ---- main menu navigation, characters, menu settings
const showPanel = (name) => { for (const el of document.querySelectorAll('#menu [data-panel]')) el.hidden = el.dataset.panel !== name; if (name !== 'nav') sound.play('ui_open', 0.4); };
for (const b of document.querySelectorAll('#menu [data-go]')) b.addEventListener('click', () => showPanel(b.dataset.go));
function selectCharacter(partial, { announce = false } = {}) {
  const sel = { ...loadSelection(storage), ...partial };
  saveSelection(storage, sel);
  avatar?.set(sel); menuScene?.setSelection(sel);
  for (const b of document.querySelectorAll('[data-char]')) b.classList.toggle('on', b.dataset.char === sel.kind);
  $('c-hair').value = sel.hair; $('c-skin').value = sel.skin; $('p-char').value = sel.kind;
  if (announce) sound.play('ui_close', 0.3);
}
for (const b of document.querySelectorAll('[data-char]')) b.addEventListener('click', () => selectCharacter({ kind: b.dataset.char }, { announce: true }));
$('c-hair').addEventListener('change', (e) => selectCharacter({ hair: e.target.value }));
$('c-skin').addEventListener('change', (e) => selectCharacter({ skin: e.target.value }));
$('p-char').addEventListener('change', (e) => selectCharacter({ kind: e.target.value }));
selectCharacter({});
$('view').value = viewMode; $('m-view').value = viewMode;
$('view').addEventListener('change', (e) => { setView(e.target.value); $('m-view').value = viewMode; });
$('m-view').addEventListener('change', (e) => { viewMode = e.target.value; storage.set('bv.view', viewMode); $('view').value = viewMode; });
$('m-volume').value = savedVolume;
$('m-volume').addEventListener('input', (e) => { $('volume').value = e.target.value; sound.setVolume(e.target.value / 100); storage.set('blockverse.volume', e.target.value); });
{
  const vols = ambience.volumes();
  $('m-music').value = Math.round(vols.music * 100); $('m-nature').value = Math.round(vols.nature * 100);
  $('m-music').addEventListener('input', (e) => ambience.setVolume('music', e.target.value / 100));
  $('m-nature').addEventListener('input', (e) => ambience.setVolume('nature', e.target.value / 100));
}
$('m-graphics').value = quality.values.preset;
$('m-graphics').addEventListener('change', (e) => { if (e.target.value === 'AUTO') { quality.preset('AUTO', storage.get('blockverse.recommended', 'MEDIUM')); perf.set('auto', true); } else quality.preset(e.target.value); });
quality.onChange((v) => { $('m-graphics').value = v.preset; });
$('m-scene').checked = menuSceneEnabled();
$('m-scene').addEventListener('change', (e) => {
  storage.set('bv.menuScene', e.target.checked ? '1' : '0');
  if (state !== 'menu') return;
  if (e.target.checked) startMenuWorld(); else teardown();
});
biomeMap = createBiomeMap({ root: $('biomemap'), canvas: $('biomemap-canvas'), listEl: $('biomemap-list'), getDiscovery: () => discovery });
$('open-map').addEventListener('click', () => { if (session?.player) biomeMap.open(session.player); });
$('biomemap-close').addEventListener('click', () => biomeMap.close());
$('resume').addEventListener('click', () => {
  biomeMap.close();
  setState('playing');
  if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.();
});
$('quit').addEventListener('click', quit);
$('pause').addEventListener('click', actions.pause);
$('test-btn').addEventListener('click', togglePanel);
$('graphics').addEventListener('change', (e) => {
  if (e.target.value === 'AUTO') { quality.preset('AUTO', storage.get('blockverse.recommended', 'MEDIUM')); perf.set('auto', true); } // the player turned adaptive optimisation on
  else quality.preset(e.target.value);
});
quality.onChange((v) => { $('graphics').value = v.preset; });
$('graphics').value = quality.values.preset;
$('radius').addEventListener('input', (e) => applyRadius(Number(e.target.value)));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    actions.pause();
    session?.save.touch(); session?.save.flush();   // never lose progress if the app is killed in the background
    scheduler.setActive(false); sound.suspend();
  } else {
    scheduler.setActive(true); sound.resume(); profiler.reset(); limiter.reset(); last = performance.now();
  }
});
setInterval(() => { if (state === 'playing' && dragons?.count) session?.save.requestFlush(1500); }, 20000);   // dragons move on their own: checkpoint their positions
addEventListener('pagehide', () => { session?.save.touch(); session?.save.flush(); });
addEventListener('orientationchange', () => setTimeout(resize, 250));

// Graphics context lost (Android can do this under memory pressure): stop drawing, then recover.
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); contextLost = true; hud.message('Graphics paused…'); });
canvas.addEventListener('webglcontextrestored', () => {
  atlas.needsUpdate = true;
  session?.streamer.rebuildAll();
  contextLost = false; profiler.reset(); limiter.reset(); last = performance.now();
  hud.message('Graphics restored');
});

// ---- performance controls in the pause menu
$('p-auto').addEventListener('change', (e) => perf.set('auto', e.target.checked));
$('p-res').addEventListener('change', (e) => perf.set('adaptiveRes', e.target.checked));
$('p-battery').addEventListener('change', (e) => perf.set('batterySaver', e.target.checked));
$('p-fps').addEventListener('change', (e) => perf.set('fpsTarget', Number(e.target.value)));
$('p-entity').addEventListener('input', (e) => perf.set('entityDistance', Number(e.target.value)));
$('p-bg').addEventListener('change', (e) => perf.set('backgroundSim', Number(e.target.value)));
$('p-restore').addEventListener('click', () => {
  perf.restore(); adaptive.reset();
  quality.preset('AUTO', storage.get('blockverse.recommended', 'MEDIUM'));
  hud.message('Recommended settings restored');
});
$('erase').addEventListener('click', async () => {
  const seed = $('seed').value.trim();
  if (!seed) { $('error').textContent = 'Type the world seed whose saved changes you want to erase.'; return; }
  if (!(await confirmDialog({ title: 'Erase this world?', message: `All building and progress saved for seed "${seed}" will be deleted. This cannot be undone.`, confirmText: 'Erase', danger: true }))) return;
  try { await createIndexedDbAdapter().erase(worldIdOf(seed)); worldIndex.remove(worldIdOf(seed)); renderWorlds(); $('error').textContent = 'Saved world erased.'; } catch { $('error').textContent = 'Could not erase the save.'; }
});

// ---- background jobs at their own rates
scheduler.every(0.25, updateSpace, { name: 'space' });
scheduler.every(1, () => {
  // Adaptive quality: judge the last ~2 seconds of frames, but not while loading or just after a pause.
  if (state !== 'playing' || contextLost || performance.now() - playingSince < 5000) return;
  const series = profiler.series();
  const recent = series.subarray(Math.max(0, series.length - 120));
  if (recent.length < 30) return;
  let sum = 0; for (const v of recent) sum += v;
  adaptive.evaluate(sum / recent.length, percentile(recent, 0.95));
}, { name: 'adaptive' });
let autosaveSec = Number(storage.get('bv.autosave', '30')); let autosaveAcc = 0;
scheduler.every(5, () => { autosaveAcc += 5; if (autosaveSec > 0 && autosaveAcc >= autosaveSec) { autosaveAcc = 0; session?.save.touch(); session?.save.requestFlush(200); } }, { name: 'save-meta', background: true });
$('autosave').value = String(autosaveSec);
$('autosave').addEventListener('change', (e) => { autosaveSec = Number(e.target.value); storage.set('bv.autosave', String(autosaveSec)); });
// Mobile browsers can kill the page without unload events: save on every hint we get (hidden, pagehide, freeze, Capacitor pause).
document.addEventListener('freeze', () => { session?.save.touch(); session?.save.flush(); });
globalThis.Capacitor?.Plugins?.App?.addListener('pause', () => { session?.save.touch(); session?.save.flush(); });
navigator.storage?.persist?.().catch(() => {});           // ask the browser/WebView not to evict the world data
scheduler.every(60, () => { navigator.getBattery?.().then((b) => adaptive.setBattery({ level: b.level, charging: b.charging })).catch(() => {}); }, { name: 'battery', background: true });
applyPerf();

// Android hardware back button (provided by @capacitor/app inside the APK).
globalThis.Capacitor?.Plugins?.App?.addListener('backButton', () => {
  if (state === 'menu') globalThis.Capacitor.Plugins.App.exitApp();
  else if (state === 'loading') quit();
  else actions.togglePause();
});

sound.onUnlock?.(() => $('audio-hint')?.remove());
setState('menu');
startMenuWorld();
$('intro').addEventListener('click', () => $('intro').remove());

// Read-only hook for the automated browser test (tests/smoke.mjs).
if (new URLSearchParams(location.search).has('test')) {
  globalThis.__blockverse = () => ({ settingsUi, state, session, post, setVisuals, visuals: () => visuals, editor: () => editor, buildUi: () => buildUi, survival: () => survival, svUi: () => svUi, mode: () => gameMode, menuScene: () => menuScene, viewMode: () => viewMode, avatar: () => avatar, sound, env, dragons, wildlife: () => wildlife, farTerrain: () => farTerrain, ambience, shadows: () => shadows, biomes: () => biomes, discovery: () => discovery, particles: () => particles, generator: () => session && session.generator, space: () => lastSpace, quality, panel, renderer, scene, camera, block: hud.current(), perf, profiler, adaptive, scheduler, dashboard, contextLost: () => contextLost });
}


// ---- graphics details in the pause menu: every control is bound to one quality value (data-q)
const gfxControls = [...document.querySelectorAll('[data-q]')];
const shownValue = (key, v) => (key === 'farDist' ? (v ? `${v} m` : 'off') : key === 'scale' ? `${Math.round(v * 100)}%` : key === 'density' || key === 'plants' || key === 'shadowDark' || key === 'animals' ? `${Math.round(v * 100)}%` : String(v));
function syncGraphicsControls() {
  const v = quality.base;           // what the player chose (automatic reductions are not shown as the choice)
  for (const el of gfxControls) {
    const key = el.dataset.q;
    if (el.type === 'checkbox') el.checked = Boolean(v[key]); else el.value = String(v[key]);
  }
  for (const b of document.querySelectorAll('[data-qv]')) b.textContent = shownValue(b.dataset.qv, v[b.dataset.qv]);
}
for (const el of gfxControls) {
  el.addEventListener('input', () => quality.set(el.dataset.q, el.type === 'checkbox' ? (el.checked ? 1 : 0) : Number(el.value)));
}
quality.onChange(syncGraphicsControls);
syncGraphicsControls();

for (const el of document.querySelectorAll('[data-d]')) {
  el.addEventListener('input', () => {
    dragonCfg[el.dataset.d] = el.type === 'checkbox' ? el.checked : Number(el.value);
    storage.set('bv.dragonCfg', JSON.stringify(dragonCfg)); applyDragonCfg();
  });
}
applyDragonCfg();

const visualsUi = mountVisualsUi({ quality, after: $('gfx-menu'), get: () => visuals, set: setVisuals, stats: () => ({ ...post.stats, level: post.level }) });
const settingsUi = mountSettings({ storage });   // after every settings control exists: regroups them into tabs
