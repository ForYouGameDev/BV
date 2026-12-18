/**
 * Sound effects and loops from assets/sounds (see README.txt there).
 * Files are listed in assets/sounds/index.json, which `npm run build` writes.
 * Missing sounds are skipped silently, so the game works with any subset.
 * Variants: step_grass_1.ogg, step_grass_2.ogg ... play at random.
 * A plain `step` file is the fallback for any surface without its own.
 * The Web Audio context is shared with the procedural sounds in ambience.js.
 */
export function createSound() {
  let ctx = null, master = null, started = false, level = 0.8;
  const bank = new Map();        // name -> AudioBuffer[]
  const lastPlayed = new Map();
  const loops = new Map();       // name -> { volume, node, gain }
  const unlockListeners = [];
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  const buffersFor = (name) => bank.get(name) ?? (name.startsWith('step_') ? bank.get('step') : undefined);

  function startLoops() {
    if (ctx?.state !== 'running') return;
    for (const [name, loop] of loops) {
      const options = bank.get(name);
      if (loop.node || !options) continue;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = options[0];
      source.loop = true;
      gain.gain.value = loop.volume;
      source.connect(gain).connect(master);
      source.start();
      loop.node = source;
      loop.gain = gain;
    }
  }

  async function load() {
    let files = [];
    try { files = await (await fetch('assets/sounds/index.json')).json(); } catch { resolveReady(); return; }
    await Promise.all(files.map(async (file) => {
      try {
        const data = await (await fetch(`assets/sounds/${encodeURIComponent(file)}`)).arrayBuffer();
        const buffer = await ctx.decodeAudioData(data);
        const name = file.replace(/\.[^.]+$/, '').replace(/_\d+$/, '');
        bank.set(name, [...(bank.get(name) ?? []), buffer]);
      } catch { /* unreadable file: skip it */ }
    }));
    startLoops();
    resolveReady();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume().then(startLoops);
  });

  return {
    /** Resolves once the sound files have been checked. */
    ready,
    /** Browsers only allow audio after a tap or key press. Safe to call repeatedly. */
    unlock() {
      if (started) { if (ctx?.state === 'suspended') ctx.resume().then(startLoops); return; }
      started = true;
      const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AudioCtx) { resolveReady(); return; }
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = level;
      master.connect(ctx.destination);
      ctx.resume().then(startLoops);
      load();
      unlockListeners.forEach((fn) => fn());
    },
    onUnlock(fn) { if (started) fn(); else unlockListeners.push(fn); },
    /** The shared audio context and master volume node, or null before the first tap. */
    context: () => (ctx ? { ctx, master } : null),
    has: (name) => bank.has(name),
    /** 0 to 1. Works before the first tap too. */
    setVolume(v) {
      level = Math.max(0, Math.min(1, v));
      if (master) master.gain.value = level;
    },
    volume: () => level,
    play(name, volume = 1, pan = 0) {
      const options = buffersFor(name);
      if (!options || ctx?.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - (lastPlayed.get(name) ?? -1) < 0.04) return;
      lastPlayed.set(name, now);
      const source = ctx.createBufferSource();
      source.buffer = options[Math.floor(Math.random() * options.length)];
      source.playbackRate.value = 0.95 + Math.random() * 0.1;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      let out = source.connect(gain);
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; out = out.connect(p); }
      out.connect(master);
      source.start();
    },
    /** Repeats until stop(name). Starts once the file is loaded. */
    loop(name, volume = 1) {
      if (loops.has(name)) return;
      loops.set(name, { volume, node: null, gain: null });
      startLoops();
    },
    setLoopVolume(name, volume) {
      const loop = loops.get(name);
      if (!loop) return;
      loop.volume = volume;
      loop.gain?.gain.setTargetAtTime(volume, ctx.currentTime, 0.15);
    },
    stop(name) {
      try { loops.get(name)?.node?.stop(); } catch { /* already stopped */ }
      loops.delete(name);
    },
    loaded: () => [...bank.keys()].sort(),
    isLooping: (name) => Boolean(loops.get(name)?.node),
  };
}
