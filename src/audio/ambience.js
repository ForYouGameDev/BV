/**
 * Procedural audio, generated live with Web Audio. No sound files are needed.
 * Weather (rain, wind, thunder, tornado), nature (birds, crickets, night air) and two pieces of
 * generative music (menu and in-game). If you add a file with the same name to assets/sounds
 * (rain, wind, thunder, tornado, birds, night, forest, music_menu) the file is used instead.
 */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// Game music: slow chords. Each mood has its own scale and chords (MIDI note numbers).
const GAME_MOODS = {
  day: { chords: [[50, 57, 64, 66], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 59, 62]], scale: [62, 64, 66, 69, 71], octaves: [0, 12], pluck: 3.2, gain: 0.55 },
  night: { chords: [[38, 45, 52, 53], [36, 43, 50, 55], [34, 41, 48, 53], [38, 45, 50, 55]], scale: [50, 53, 55, 57, 60], octaves: [12, 24], pluck: 5.5, gain: 0.45 },
  storm: { chords: [[26, 33, 38, 39], [26, 33, 37, 38]], scale: [38, 41], octaves: [0], pluck: 99, gain: 0.3 },
};
// Menu music: warmer and a little brighter, A minor / C major at 76 bpm.
const MENU_CHORDS = [
  { pad: [57, 60, 64, 71], bass: 45, arp: [57, 60, 64, 67] },
  { pad: [53, 57, 60, 64], bass: 41, arp: [53, 57, 60, 64] },
  { pad: [60, 64, 67, 74], bass: 48, arp: [60, 64, 67, 72] },
  { pad: [55, 59, 62, 66], bass: 43, arp: [55, 59, 62, 67] },
];
const MENU_SCALE = [69, 72, 74, 76, 79, 81];
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];

export function createAmbience(sound, storage) {
  let ctx = null, master = null, built = false, filesChecked = false;
  const volumes = { music: 0.7, nature: 0.8, weather: 0.9 };
  try { Object.assign(volumes, JSON.parse(storage?.get('blockverse.audio', '{}'))); } catch { /* keep defaults */ }
  const save = () => storage?.set('blockverse.audio', JSON.stringify(volumes));
  sound.ready.then(() => { filesChecked = true; });

  const bus = {};      // music, nature, weather gains
  const n = {};        // persistent synth nodes
  let analyser = null, analyserData = null, shelterFilter = null, reverbSend = null;
  let sinceUpdate = 1, patter = 0, birdTimer = 2, lastLevel = {};
  let musicMode = 'off', musicOn = true, gaps = false, ducked = 0;
  let nextBeat = 0, step = 0, bar = 0, nextPluck = 0, pieceEnds = 0, silentUntil = 0, mood = 'day', moodNow = {};
  let musicTimer = null;
  const menuBus = {}, gameBus = {};

  const smoothTo = (param, v, tc = 0.25) => param.setTargetAtTime(v, ctx.currentTime, tc);
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
  const chain = (...nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes.at(-1); };

  function noiseBuffer(kind, seconds = 4) {
    const len = ctx.sampleRate * seconds, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    // Fade the ends together so the loop has no click.
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) { const t = i / fade; d[i] *= t; d[len - 1 - i] *= t; }
    return buf;
  }
  const loopSource = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration * 0.8); return s; };

  function reverbImpulse(seconds = 3.4) {
    const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.9)) * (1 - i / len);
    }
    return buf;
  }

  function build() {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    comp.connect(master);
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyserData = new Float32Array(analyser.fftSize);
    master.connect(analyser);

    for (const name of ['music', 'nature', 'weather']) bus[name] = gain(volumes[name]);
    shelterFilter = filter('lowpass', 20000, 0.5);       // closes when you are under a roof
    bus.nature.connect(shelterFilter); bus.weather.connect(shelterFilter); shelterFilter.connect(comp);
    bus.music.connect(comp);

    const white = noiseBuffer('white'), pink = noiseBuffer('pink'), brown = noiseBuffer('brown');
    n.white = white; n.brown = brown;

    // Rain: a bright hiss plus a softer body.
    n.rainHiss = gain(); chain(loopSource(white), filter('highpass', 3500), n.rainHiss, bus.weather);
    n.rainBody = gain(); chain(loopSource(pink), filter('bandpass', 1200, 0.5), n.rainBody, bus.weather);
    // Wind: breeze, low rumble, and a whistling howl that rises with the gusts.
    n.windA = gain(); n.windBand = filter('bandpass', 500, 0.7); chain(loopSource(pink), n.windBand, n.windA, bus.weather);
    n.windB = gain(); chain(loopSource(brown), filter('lowpass', 250), n.windB, bus.weather);
    n.windC = gain(); n.howl = filter('bandpass', 900, 12); chain(loopSource(white), n.howl, n.windC, bus.weather);
    // Tornado: a pulsing low roar, a mid-range rush, and a sub-bass drone.
    n.torRoar = gain(); const am = gain(0.7), lfo = ctx.createOscillator(), lfoGain = gain(0.3);
    lfo.frequency.value = 7; lfo.connect(lfoGain).connect(am.gain); lfo.start();
    chain(loopSource(brown), filter('lowpass', 180), am, n.torRoar, bus.weather);
    n.torMid = gain(); chain(loopSource(pink), filter('bandpass', 600, 0.8), n.torMid, bus.weather);
    n.torSub = gain(); const sub = ctx.createOscillator(); sub.frequency.value = 46; sub.connect(n.torSub).connect(bus.weather); sub.start();

    // Nature: night crickets, a low night drone, and a gentle daytime air.
    n.crickets = gain(); const pulse = gain(0.5), pulseLfo = ctx.createOscillator(), pulseAmp = gain(0.5);
    pulseLfo.type = 'triangle'; pulseLfo.frequency.value = 36; pulseLfo.connect(pulseAmp).connect(pulse.gain); pulseLfo.start();
    for (const f of [4300, 4450]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(pulse); o.start(); }
    pulse.connect(n.crickets).connect(bus.nature);
    n.drone = gain(); for (const f of [55, 82.5]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(n.drone); o.start(); }
    n.drone.connect(bus.nature);
    n.air = gain(); chain(loopSource(pink), filter('lowpass', 500), n.air, bus.nature);

    // Biome layers (all generated here, nothing copyrighted): streams, insects, volcano rumble, surf, magic shimmer, sand hiss.
    n.stream = gain(); n.streamBand = filter('bandpass', 1100, 0.8); chain(loopSource(pink), n.streamBand, n.stream, bus.nature);
    n.insects = gain(); { const am = gain(0.5), lfo = ctx.createOscillator(), lg = gain(0.5); lfo.type = 'triangle'; lfo.frequency.value = 19; lfo.connect(lg).connect(am.gain); lfo.start();
      for (const f of [3300, 3470, 5100]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(am); o.start(); } am.connect(n.insects).connect(bus.nature); }
    n.rumble = gain(); { const am = gain(0.6), lfo = ctx.createOscillator(), lg = gain(0.35); lfo.frequency.value = 0.37; lfo.connect(lg).connect(am.gain); lfo.start(); chain(loopSource(brown), filter('lowpass', 110), am, n.rumble, bus.nature); }
    n.surf = gain(); { const am = gain(0.5), lfo = ctx.createOscillator(), lg = gain(0.5); lfo.frequency.value = 0.11; lfo.connect(lg).connect(am.gain); lfo.start(); chain(loopSource(pink), filter('lowpass', 900), am, n.surf, bus.nature); }
    n.shimmer = gain(); { const am = gain(0.5), lfo = ctx.createOscillator(), lg = gain(0.5); lfo.frequency.value = 0.23; lfo.connect(lg).connect(am.gain); lfo.start();
      for (const f of [523.25, 659.25, 783.99, 1046.5]) { const o = ctx.createOscillator(); o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004); o.connect(am); o.start(); } am.connect(n.shimmer).connect(bus.nature); }
    n.sand = gain(); chain(loopSource(white), filter('bandpass', 2600, 0.6), n.sand, bus.nature);

    // Music: a shared reverb and one bus each for menu and game music.
    reverbSend = gain(0.5);
    const conv = ctx.createConvolver(); conv.buffer = reverbImpulse();
    chain(reverbSend, conv, bus.music);
    for (const b of [menuBus, gameBus]) { b.gain = gain(0); b.gain.connect(bus.music); b.gain.connect(reverbSend); }
    n.delay = ctx.createDelay(1); n.delay.delayTime.value = 0.46;
    const fb = gain(0.35); chain(gameBus.gain, n.delay, fb, n.delay); n.delay.connect(bus.music);
    built = true;
  }

  function ensure() {
    if (built) return true;
    const c = sound.context();
    if (!c || !filesChecked) return false;
    ({ ctx, master } = c);
    build();
    return true;
  }

  /** Uses a user's sound file for a channel when one exists; returns true if a file handles it. */
  function fileChannel(name, level, scale = 0.8) {
    if (!sound.has(name)) return false;
    if (level > 0.01) { sound.loop(name, level * scale); sound.setLoopVolume(name, level * scale * volumes.weather); }
    else sound.stop(name);
    return true;
  }

  // --- one-shot sounds ----------------------------------------------------------------
  function chirp() {
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(bus.nature);
    let t = ctx.currentTime + 0.05;
    const base = 2000 + Math.random() * 2200, trill = Math.random() < 0.4;
    const notes = trill ? 5 + Math.floor(Math.random() * 5) : 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = gain(0), dur = trill ? 0.045 : 0.07 + Math.random() * 0.08;
      const f0 = base * (trill ? 1 : 0.85 + Math.random() * 0.4);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * (trill ? 1.15 : 0.7 + Math.random() * 0.7), t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.012); g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g).connect(pan); o.start(t); o.stop(t + dur + 0.02);
      t += dur + 0.03 + Math.random() * 0.05;
    }
  }

  function drop() {
    const s = ctx.createBufferSource(); s.buffer = n.white;
    const f = filter('bandpass', 1500 + Math.random() * 3500, 2), g = gain(0), p = ctx.createStereoPanner();
    p.pan.value = Math.random() * 2 - 1;
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.04 + Math.random() * 0.04, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.02);
    chain(s, f, g, p, bus.weather); s.start(t, Math.random() * 3); s.stop(t + 0.03);
  }

  function croak() {
    const when = ctx.currentTime + 0.02, pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(bus.nature);
    const f = 110 + Math.random() * 90;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) note({ freq: f * (1 + i * 0.04), when: when + i * 0.11, dur: 0.09, vol: 0.05, dest: pan, type: 'square', lp: 700, attack: 0.01 });
  }
  function chime() {
    const when = ctx.currentTime + 0.02, pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(bus.nature);
    bell(72 + [0, 2, 4, 7, 9, 12, 14][Math.floor(Math.random() * 7)], when, 2.2, 0.035, pan);
  }
  function dripSound() {
    const when = ctx.currentTime + 0.02, pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(bus.nature); pan.connect(reverbSend);
    const o = ctx.createOscillator(), g = gain(0); o.frequency.setValueAtTime(1500 + Math.random() * 900, when); o.frequency.exponentialRampToValueAtTime(500, when + 0.09);
    g.gain.setValueAtTime(0.07, when); g.gain.exponentialRampToValueAtTime(0.0005, when + 0.12); o.connect(g).connect(pan); o.start(when); o.stop(when + 0.15);
  }

  /** Thunder after the right delay for its distance (343 m/s). Returns the delay in seconds. */
  function thunder(distance = 400, { pan = 0 } = {}) {
    if (!ensure()) return 0;
    const delay = distance / 343, when = ctx.currentTime + delay;
    const near = 1 - clamp(distance / 2200);
    if (sound.has('thunder')) { setTimeout(() => sound.play('thunder', (0.4 + 0.6 * near) * volumes.weather, pan), delay * 1000); return delay; }
    const dur = 3 + 4 * (1 - near * 0.4), vol = 0.9 * (0.25 + 0.75 * near);
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(bus.weather);
    const rumble = ctx.createBufferSource(); rumble.buffer = n.brown; rumble.loop = true;
    const lp = filter('lowpass', 250 + 1800 * near ** 1.5, 0.8), g = gain(0);
    chain(rumble, lp, filter('highpass', 30), g, p);
    const attack = 0.03 + (1 - near) * 0.25;
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + attack);
    let t = when + attack;
    for (let k = 0; k < 4; k++) {
      const peak = vol * (0.95 - k * 0.15) * (0.6 + 0.4 * Math.random());
      t += 0.25 + Math.random() * 0.4; g.gain.linearRampToValueAtTime(peak, t);
      t += 0.35 + Math.random() * 0.5; g.gain.linearRampToValueAtTime(peak * 0.3, t);
    }
    g.gain.linearRampToValueAtTime(0, Math.max(t + 0.5, when + dur));
    rumble.start(when, Math.random() * 3); rumble.stop(when + dur + 3);
    if (near > 0.35) {            // a sharp crack for close strikes
      const c = ctx.createBufferSource(); c.buffer = n.white;
      const cg = gain(0); chain(c, filter('highpass', 1500), cg, p);
      cg.gain.setValueAtTime(0.5 * near, when); cg.gain.exponentialRampToValueAtTime(0.001, when + 0.3);
      c.start(when, Math.random() * 3); c.stop(when + 0.35);
    }
    ducked = 3;
    return delay;
  }

  // --- music ---------------------------------------------------------------------------
  function note({ freq, when, dur, vol, dest, type = 'sine', attack = 0.01, partials = [], lp = 0 }) {
    const g = gain(0); let out = g;
    if (lp) out = chain(g, filter('lowpass', lp));
    out.connect(dest);
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, when + dur);
    const oscs = [[1, 1], ...partials];
    for (const [mult, amp] of oscs) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq * mult;
      const pg = amp === 1 ? g : gain(amp); if (pg !== g) pg.connect(g);
      o.connect(pg); o.start(when); o.stop(when + dur + 0.1);
    }
  }
  const bell = (m, when, dur, vol, dest) => note({ freq: midi(m), when, dur, vol, dest, partials: [[2, 0.3], [3.01, 0.12]] });
  function pad(notes, when, dur, vol, dest, lpFreq = 900) {
    for (const m of notes) {
      for (const detune of [-6, 6]) {
        const o = ctx.createOscillator(), g = gain(0), lp = filter('lowpass', lpFreq, 0.5);
        o.type = 'sawtooth'; o.frequency.value = midi(m); o.detune.value = detune;
        const attack = Math.min(2.5, dur * 0.35);
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol / 6, when + attack);
        g.gain.linearRampToValueAtTime(vol / 6, when + dur - attack); g.gain.linearRampToValueAtTime(0, when + dur);
        chain(o, lp, g, dest); o.start(when); o.stop(when + dur + 0.1);
      }
    }
  }

  function scheduleMenu(until) {
    const beat = 60 / 76, eighth = beat / 2;
    while (nextBeat < until) {
      const chord = MENU_CHORDS[bar % MENU_CHORDS.length], t = nextBeat;
      if (step === 0) {
        pad(chord.pad, t, beat * 4.2, 0.5, menuBus.gain, 1100);
        note({ freq: midi(chord.bass), when: t, dur: beat * 3.6, vol: 0.28, dest: menuBus.gain, attack: 0.03 });
      }
      bell(chord.arp[ARP_PATTERN[step] % 4] + (step % 4 === 0 ? 12 : 12), t, 1.6, step % 2 ? 0.05 : 0.08, menuBus.gain);
      if ((step === 0 || step === 4) && Math.random() < 0.7) {
        const m = MENU_SCALE[Math.floor(Math.random() * MENU_SCALE.length)];
        bell(m, t + (Math.random() < 0.3 ? eighth : 0), 3.2, 0.1, menuBus.gain);
      }
      nextBeat += eighth;
      if (++step === 8) { step = 0; bar++; }
    }
  }

  function scheduleGame(until, now) {
    if (nextBeat >= until) return;
    const m = GAME_MOODS[moodNow.mood] ?? GAME_MOODS.day;
    if (gaps && now > pieceEnds && silentUntil < now) { silentUntil = now + 60 + Math.random() * 60; }
    if (gaps && now < silentUntil) { nextBeat = Math.max(nextBeat, silentUntil); pieceEnds = silentUntil + 100 + Math.random() * 50; return; }
    // One chord every 12 seconds, picked from the current mood.
    if (nextBeat <= now + 0.5) {
      const chord = m.chords[bar++ % m.chords.length];
      pad(chord, nextBeat, 14, m.gain, gameBus.gain, moodNow.mood === 'night' ? 600 : 900);
      note({ freq: midi(chord[0] - 12), when: nextBeat, dur: 11, vol: 0.12 * m.gain, dest: gameBus.gain, attack: 1.5 });
      if (moodNow.mood === 'storm') note({ freq: midi(chord[0] - 24), when: nextBeat, dur: 13, vol: 0.2, dest: gameBus.gain, attack: 3, type: 'triangle' });
      nextBeat += 12;
    }
    // Sparse notes, spaced irregularly.
    while (nextPluck < until && nextPluck < nextBeat) {
      const when = Math.max(nextPluck, now + 0.05);
      const pick = m.scale[Math.floor(Math.random() * m.scale.length)] + m.octaves[Math.floor(Math.random() * m.octaves.length)];
      bell(pick, when, 4.5, 0.07 * m.gain / 0.55, gameBus.gain);
      nextPluck += 1.5 + Math.random() * m.pluck;
    }
  }

  function musicTick() {
    if (!built || ctx.state !== 'running') return;
    const now = ctx.currentTime, until = now + 0.4;
    if (musicMode === 'menu' && musicOn && !sound.has('music_menu')) {
      if (nextBeat < now) nextBeat = now + 0.1;
      scheduleMenu(until);
    } else if (musicMode === 'game' && musicOn) {
      if (nextBeat < now - 1) { nextBeat = now + 0.1; nextPluck = now + 2; }
      scheduleGame(now + 12, now);
    }
  }

  function applyMusicGains() {
    if (!built) return;
    const menuOn = musicMode === 'menu' && musicOn && !sound.has('music_menu');
    smoothTo(menuBus.gain.gain, menuOn ? 1 : 0, menuOn ? 1 : 0.7);
    smoothTo(gameBus.gain.gain, musicMode === 'game' && musicOn ? 1 : 0, 1.5);
  }

  return {
    get built() { return built; },
    unlocked: () => Boolean(sound.context()),
    /** Output loudness 0 to 1 (RMS), for the meter and for tests. */
    level() {
      if (!built) return 0;
      analyser.getFloatTimeDomainData(analyserData);
      let sum = 0;
      for (const v of analyserData) sum += v * v;
      return Math.sqrt(sum / analyserData.length);
    },
    volumes: () => ({ ...volumes }),
    setVolume(name, v) {
      if (!(name in volumes)) return;
      volumes[name] = clamp(v); save();
      if (built) smoothTo(bus[name].gain, volumes[name] * (name === 'music' ? 1 - 0.5 * clamp(ducked / 3) : 1), 0.1);
    },
    setMusicMode(mode) {
      musicMode = mode; step = 0;
      if (!musicTimer) musicTimer = setInterval(musicTick, 100);
      applyMusicGains();
    },
    get musicMode() { return musicMode; },
    setMusicEnabled(on) { musicOn = Boolean(on); applyMusicGains(); },
    get musicEnabled() { return musicOn; },
    setMusicGaps(on) { gaps = Boolean(on); silentUntil = 0; },
    get musicGaps() { return gaps; },
    thunder,
    stats: () => ({ built, music: musicMode, moods: moodNow.mood }),

    /**
     * p: { rain, snow, windSpeed (m/s), tornado 0-1 (loudness by distance), birds 0-1, night 0-1,
     *      storm 0-1, shelter 0-1 (1 = indoors) }
     */
    update(dt, p) {
      if (!ensure()) return;
      applyMusicGains();
      ducked = Math.max(0, ducked - dt);
      sinceUpdate += dt;
      if (sinceUpdate < 0.1) return;
      const step_ = sinceUpdate; sinceUpdate = 0;
      const bm = p.biome ?? {}, bGet = (k) => clamp(bm[k] ?? 0), t = ctx.currentTime;
      const wind = clamp(Math.max(p.windSpeed / 30, bGet('wind') * 0.22)), calm = 1 - clamp(wind * 1.6);
      moodNow = { mood: p.storm > 0.5 ? 'storm' : p.night > 0.5 ? 'night' : 'day' };

      smoothTo(shelterFilter.frequency, p.shelter > 0.5 ? 700 : 20000, 0.3);
      const open = 1 - 0.55 * p.shelter;   // quieter overall indoors

      const rainFile = fileChannel('rain', p.rain * open);
      smoothTo(n.rainHiss.gain, rainFile ? 0 : 0.30 * p.rain ** 0.8 * open);
      smoothTo(n.rainBody.gain, rainFile ? 0 : 0.32 * p.rain * open);
      if (!rainFile && p.rain > 0.05) {
        patter += step_ * Math.min(22, p.rain * 22);
        for (; patter >= 1; patter--) drop();
      }

      const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.91 + 1);
      const windFile = fileChannel('wind', wind * open);
      smoothTo(n.windBand.frequency, 350 + 900 * wind * gust, 0.3);
      smoothTo(n.windA.gain, windFile ? 0 : 0.5 * wind ** 0.9 * (0.6 + 0.8 * gust) * open);
      smoothTo(n.windB.gain, windFile ? 0 : 0.5 * wind ** 2 * open);
      smoothTo(n.howl.frequency, 700 + 700 * gust * wind, 0.4);
      smoothTo(n.windC.gain, windFile ? 0 : 0.18 * Math.max(0, wind - 0.35) ** 1.5 * (0.4 + gust) * open);

      const torFile = fileChannel('tornado', p.tornado);
      smoothTo(n.torRoar.gain, torFile ? 0 : 0.9 * p.tornado);
      smoothTo(n.torMid.gain, torFile ? 0 : 0.3 * p.tornado ** 1.5);
      smoothTo(n.torSub.gain, torFile ? 0 : 0.25 * p.tornado);

      const birdsFile = fileChannel('birds', p.birds * calm * open, 0.7);
      const nightFile = fileChannel('night', p.night * calm * open, 0.7);
      fileChannel('forest', calm * open * (1 - p.night), 0.5);
      smoothTo(n.crickets.gain, nightFile ? 0 : 0.035 * p.night * calm * open);
      smoothTo(n.drone.gain, 0.012 * p.night * open);
      smoothTo(n.air.gain, 0.05 * (1 - p.night) * calm * open + 0.01);
      // Biome layers fade over ~1.5 s, so walking from one biome to the next crossfades.
      const day = 1 - p.night, slow = 1.5, ow = open * (p.rain > 0.5 ? 0.5 : 1);
      smoothTo(n.stream.gain, 0.07 * bGet('water') * ow, slow); smoothTo(n.streamBand.frequency, 900 + 500 * gust, 0.5);
      smoothTo(n.insects.gain, 0.022 * bGet('insects') * day * calm * ow, slow);
      smoothTo(n.rumble.gain, 0.42 * bGet('rumble') * open, slow);
      smoothTo(n.surf.gain, 0.2 * bGet('waves') * open, slow);
      smoothTo(n.shimmer.gain, 0.011 * bGet('magic') * open, slow);
      smoothTo(n.sand.gain, 0.03 * bGet('desert') * (0.4 + wind) * open, slow);
      if (bGet('frogs') > 0.1 && Math.random() < step_ * 0.5 * bGet('frogs') * p.night) croak();
      if (bGet('magic') > 0.1 && Math.random() < step_ * 0.15 * bGet('magic')) chime();
      if (bGet('drip') > 0.1 && Math.random() < step_ * 0.7 * bGet('drip')) dripSound();
      if (bGet('ice') > 0.1 && Math.random() < step_ * 0.05 * bGet('ice')) chime();
      const birdLevel = p.birds * (bm.birds ?? 0.35) * (bGet('cave') > 0.5 ? 0 : 1);
      if (!birdsFile && birdLevel * calm * open > 0.06) {
        birdTimer -= step_;
        if (birdTimer <= 0) { chirp(); birdTimer = 1.5 + Math.random() * 5 / (0.3 + birdLevel * 2); }
      }
      // Music dips while thunder rolls, then returns.
      smoothTo(bus.music.gain, volumes.music * (1 - 0.5 * clamp(ducked / 3)) * (1 - 0.35 * p.storm), 0.4);
      lastLevel = p;
    },
  };
}
