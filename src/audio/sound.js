/**
 * Sound engine: files from assets/sounds first, generated sounds if a file is missing.
 *  - play(name)            flat sound (interface, your own footsteps, jumps)
 *  - play3d(name, {x,y,z}) placed in 3D (HRTF): direction, distance fade, air absorption, more echo when far
 *  - setListener(camera)   where "you" are
 *  - setSpace(zone)        echo style: open / room / cave; setUnderwater(bool) muffles everything
 * Variants: step_grass_1.ogg, step_grass_2.ogg ... one is picked at random.
 * Files are listed in assets/sounds/index.json, which `npm run build` writes.
 */
import { CATALOG } from './catalog.js';
import { makeSound } from './synth.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ZONES = { open: [0.5, 0, 0], room: [0, 0.8, 0], cave: [0, 0.1, 1] };

export function createSound({ storage = null } = {}) {
  let ctx = null, master = null, fx = null, comp = null, analyser = null, reverbIn = null, started = false, level = 0.8;
  const reverbGains = {};
  let reverbAmount = 1, zone = 'open', underwater = false, useSynth = true;
  try { useSynth = JSON.parse(storage?.get('blockverse.synth', 'true') ?? 'true'); } catch { /* default */ }
  const bank = new Map();        // name -> AudioBuffer[]  (real files)
  const synthBank = new Map();   // name -> AudioBuffer    (generated, made on first use)
  const lastPlayed = new Map();
  const loops = new Map();
  const unlockListeners = [];
  const stats = { played: 0, spatial: 0, files: 0, generated: 0, culled: 0, voices: 0, recent: [] };
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  /** File for this name, else a file for its fallback, else a generated sound. */
  function resolve(name) {
    const def = CATALOG[name];
    if (bank.has(name)) return { buffers: bank.get(name), kind: 'file' };
    if (def?.fallback && bank.has(def.fallback)) return { buffers: bank.get(def.fallback), kind: 'file' };
    if (name.startsWith('step_') && bank.has('step')) return { buffers: bank.get('step'), kind: 'file' };
    if (useSynth && ctx && !def?.external && !def?.future) {
      if (!synthBank.has(name)) {
        const data = makeSound(name, ctx.sampleRate);
        if (data) { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); synthBank.set(name, b); } else synthBank.set(name, null);
      }
      const b = synthBank.get(name);
      if (b) return { buffers: [b], kind: 'generated' };
    }
    return null;
  }

  function impulse(seconds, damp, pre = 0.01) {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        y += (1 - damp * (0.4 + 0.6 * t)) * ((Math.random() * 2 - 1) - y);          // darker as it fades
        d[i] = i < pre * ctx.sampleRate ? 0 : y * (1 - t) ** 2.6 * Math.exp(-t * 3);
      }
    }
    return b;
  }

  function buildGraph() {
    master = ctx.createGain(); master.gain.value = level;
    fx = ctx.createBiquadFilter(); fx.type = 'lowpass'; fx.frequency.value = 22000; fx.Q.value = 0.5;
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    analyser = ctx.createAnalyser(); analyser.fftSize = 512;
    master.connect(fx); fx.connect(comp); comp.connect(ctx.destination); comp.connect(analyser);
    reverbIn = ctx.createGain();
    const specs = { open: [0.9, 0.5], room: [0.8, 0.3], cave: [3.4, 0.55] };
    for (const [z, [sec, damp]] of Object.entries(specs)) {
      const conv = ctx.createConvolver(); conv.buffer = impulse(sec, damp);
      const g = ctx.createGain(); g.gain.value = ZONES[z][0] * (z === zone ? 1 : 0);
      reverbIn.connect(conv); conv.connect(g); g.connect(master);
      reverbGains[z] = g;
    }
    applySpace(true);
  }
  function applySpace(now = false) {
    if (!ctx) return;
    const t = ctx.currentTime, tc = now ? 0.001 : 0.35;
    const z = underwater ? 'cave' : zone;
    for (const key of Object.keys(reverbGains)) {
      const target = key === z ? 1 : 0;
      const gain = (underwater ? 0.5 : 1) * target;
      reverbGains[key].gain.setTargetAtTime(gain * reverbAmount, t, tc);
    }
    fx.frequency.setTargetAtTime(underwater ? 650 : 22000, t, 0.08);
  }

  function startLoops() {
    if (ctx?.state !== 'running') return;
    for (const [name, loop] of loops) {
      if (loop.node) continue;
      const r = resolve(name); if (!r) continue;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = r.buffers[0]; source.loop = true;
      gain.gain.value = loop.volume; source.playbackRate.value = loop.rate;
      source.connect(gain).connect(master);
      source.start();
      loop.node = source; loop.gain = gain; loop.kind = r.kind;
    }
  }

  /**
   * Folder layout: assets/audio/animals/<species>/<folder>/*.ogg  ->  sound `animal_<species>_<folder>`
   *                assets/audio/environment/<folder>/*.ogg        ->  sound `env_<folder>`
   * The list is assets/audio/index.json (written by `npm run build`). Some animal folders also fill the older dragon names.
   */
  const ALIAS = { animal_dragon_roar: ['dragon_roar'], animal_dragon_wings: ['dragon_wing_flap'], animal_dragon_idle: ['dragon_growl'], env_underwater: ['underwater'], env_waterfalls: [], env_rivers: [] };
  let animalFiles = 0;
  async function loadFolders() {
    let list = [];
    try { list = await (await fetch('assets/audio/index.json')).json(); } catch { return; }
    await Promise.all(list.map(async (rel) => {
      const parts = rel.split('/');
      let name = null;
      if (parts[0] === 'animals' && parts.length >= 4) name = `animal_${parts[1]}_${parts[2]}`;
      else if (parts[0] === 'environment' && parts.length >= 3) name = `env_${parts[1]}`;
      if (!name) return;
      try {
        const data = await (await fetch(`assets/audio/${rel.split('/').map(encodeURIComponent).join('/')}`)).arrayBuffer();
        const buffer = await ctx.decodeAudioData(data);
        for (const n of [name, ...(ALIAS[name] ?? [])]) bank.set(n, [...(bank.get(n) ?? []), buffer]);
        if (parts[0] === 'animals') animalFiles++;
      } catch { /* unreadable file: skip it */ }
    }));
    startLoops();
  }

  async function load() {
    let files = [];
    loadFolders();                                              // assets/audio/** (animals, environment): independent of the flat list below
    try { files = await (await fetch('assets/sounds/index.json')).json(); } catch { resolveReady(); return; }
    await Promise.all(files.map(async (file) => {
      try {
        const data = await (await fetch(`assets/sounds/${encodeURIComponent(file)}`)).arrayBuffer();
        const buffer = await ctx.decodeAudioData(data);
        const name = file.replace(/\.[^.]+$/, '').replace(/_\d+$/, '');
        bank.set(name, [...(bank.get(name) ?? []), buffer]);
      } catch { /* unreadable file: skip it */ }
    }));
    for (const [name, loop] of loops) if (loop.node && loop.kind !== 'file' && resolve(name)?.kind === 'file') { try { loop.node.stop(); } catch { /* ok */ } loop.node = null; }
    startLoops();
    resolveReady();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume().then(startLoops);
  });

  const note = (name, kind, dist) => {
    stats.played++; if (kind === 'file') stats.files++; else stats.generated++;
    stats.recent.unshift({ name, kind, dist: dist === undefined ? undefined : Math.round(dist) }); stats.recent.length = Math.min(stats.recent.length, 8);
  };
  const pickRate = (def, rate) => rate ?? (def ? def.rate[0] + Math.random() * (def.rate[1] - def.rate[0]) : 1);

  const api = {
    ready,
    unlock() {
      if (started) { if (ctx?.state === 'suspended') ctx.resume().then(startLoops); return; }
      started = true;
      const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AudioCtx) { resolveReady(); return; }
      ctx = new AudioCtx();
      buildGraph();
      ctx.resume().then(startLoops);
      load();
      unlockListeners.forEach((fn) => fn());
    },
    /** Pauses all audio processing (tab hidden, app in background) and starts it again. */
    suspend() { if (ctx?.state === 'running') ctx.suspend().catch(() => {}); },
    resume() { if (ctx && ctx.state !== 'running') ctx.resume().then(startLoops).catch(() => {}); },
    onUnlock(fn) { if (started) fn(); else unlockListeners.push(fn); },
    context: () => (ctx ? { ctx, master } : null),
    /** True only for real files you added (not generated sounds). */
    has: (name) => bank.has(name),
    /** 'file', 'generated' or 'none' for this sound name. */
    sourceOf: (name) => { if (!ctx) return 'none'; return resolve(name)?.kind ?? 'none'; },
    setVolume(v) { level = clamp(v); if (master) master.gain.value = level; },
    volume: () => level,
    setReverb(v) { reverbAmount = clamp(v, 0, 2); applySpace(); },
    reverb: () => reverbAmount,
    setSynth(on) { useSynth = Boolean(on); try { storage?.set('blockverse.synth', JSON.stringify(useSynth)); } catch { /* ok */ } },
    synthEnabled: () => useSynth,
    setSpace(info) { const z = ZONES[info?.zone] ? info.zone : 'open'; if (z !== zone) { zone = z; applySpace(); } },
    /** True when a real file exists for this sound name (no synthesised fallback). */
    has: (name) => bank.has(name),
    hasAnimalFiles: () => animalFiles > 0,
    setUnderwater(on) { if (on !== underwater) { underwater = on; applySpace(); } },
    space: () => ({ zone, underwater }),
    /** Call every frame with the camera so 3D sounds follow your head. */
    setListener(camera) {
      if (!ctx) return;
      const l = ctx.listener, p = camera.position;
      const e = camera.matrixWorld.elements, f = { x: -e[8], y: -e[9], z: -e[10] };
      if (l.positionX) {
        l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
        l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
        l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
      } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
      listenPos.x = p.x; listenPos.y = p.y; listenPos.z = p.z;
    },
    play(name, volume = 1, pan = 0) {
      if (ctx?.state !== 'running') return;
      const def = CATALOG[name], r = resolve(name);
      if (!r) return;
      const now = ctx.currentTime;
      if (now - (lastPlayed.get(name) ?? -1) < 0.04) return;
      lastPlayed.set(name, now);
      const source = ctx.createBufferSource();
      source.buffer = r.buffers[Math.floor(Math.random() * r.buffers.length)];
      source.playbackRate.value = pickRate(def);
      const gain = ctx.createGain(); gain.gain.value = volume * (def?.vol ?? 1);
      let out = source.connect(gain);
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; out = out.connect(p); }
      out.connect(master);
      const send = (def?.reverb ?? 0.2) * 0.5;
      if (send > 0) { const s = ctx.createGain(); s.gain.value = send; gain.connect(s); s.connect(reverbIn); }
      source.start();
      note(name, r.kind);
    },
    /** A sound at a place in the world. Far sounds get quieter, duller and echoier. Returns false if too far to hear. */
    play3d(name, { x, y, z, volume = 1, rate, reverb } = {}) {
      if (ctx?.state !== 'running') return false;
      const def = CATALOG[name] ?? { vol: 1, rate: [0.95, 1.05], reverb: 0.3, ref: 5, max: 160 }, r = resolve(name);
      if (!r) return false;
      const dist = Math.hypot(x - listenPos.x, y - listenPos.y, z - listenPos.z);
      if (dist > def.max) { stats.culled++; return false; }
      if (stats.voices >= 28) { stats.culled++; return false; }
      const source = ctx.createBufferSource();
      source.buffer = r.buffers[Math.floor(Math.random() * r.buffers.length)];
      source.playbackRate.value = pickRate(def, rate);
      const vol = volume * def.vol;
      const air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = clamp(20000 / (1 + dist / 35), 1400, 20000);
      const gain = ctx.createGain(); gain.gain.value = vol;
      const pan = ctx.createPanner();
      pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = def.ref; pan.maxDistance = def.max; pan.rolloffFactor = 1.1;
      if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; } else pan.setPosition(x, y, z);
      source.connect(gain).connect(air);
      air.connect(pan).connect(master);
      const near = def.ref / (def.ref + 1.1 * Math.max(0, dist - def.ref));
      const wet = vol * (reverb ?? def.reverb) * (0.35 + 0.65 * clamp(dist / 45)) * Math.sqrt(near);
      const send = ctx.createGain(); send.gain.value = wet;
      air.connect(send); send.connect(reverbIn);
      stats.voices++; source.onended = () => { stats.voices--; };
      source.start();
      stats.spatial++; note(name, r.kind, dist);
      return true;
    },
    loop(name, volume = 1, rate = 1) {
      if (loops.has(name)) return;
      loops.set(name, { volume, rate, node: null, gain: null, kind: null });
      startLoops();
    },
    setLoopVolume(name, volume, rate) {
      const loop = loops.get(name);
      if (!loop || !ctx) return;
      loop.volume = volume;
      loop.gain?.gain.setTargetAtTime(volume, ctx.currentTime, 0.15);
      if (rate !== undefined && loop.node) { loop.rate = rate; loop.node.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.2); }
    },
    stop(name) {
      const loop = loops.get(name);
      if (loop?.gain && ctx) loop.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      const node = loop?.node;
      if (node) setTimeout(() => { try { node.stop(); } catch { /* already stopped */ } }, 400);
      loops.delete(name);
    },
    level() { if (!analyser) return 0; const d = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(d); let s = 0; for (const v of d) s += ((v - 128) / 128) ** 2; return Math.sqrt(s / d.length); },
    stats: () => ({ ...stats, recent: [...stats.recent], loops: [...loops.keys()], zone, underwater }),
    loaded: () => [...bank.keys()].sort(),
    isLooping: (name) => Boolean(loops.get(name)?.node),
  };
  return api;
}
const listenPos = { x: 0, y: 0, z: 0 };
