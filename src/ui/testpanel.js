/**
 * Advanced test panel: every control here drives a real system (time, weather, tornado,
 * particles, graphics, audio, flight). Open it with the TEST button or the T key.
 */
import { ORDER, WEATHER } from '../weather/presets.js';
import { PRESETS } from '../core/quality.js';
import { DRAGONS, TYPE_ORDER } from '../dragons/types.js';
import { CATALOG, GROUPS } from '../audio/catalog.js';
import { SPECIES } from '../wildlife/species.js';

const pad = (n) => String(Math.floor(n)).padStart(2, '0');
const clock = (h) => `${pad(h)}:${pad((h % 1) * 60)}`;

export function createTestPanel({ root, getEnv, getSession, quality, ambience, sound, getStats, actions, getDragons, getWildlife, getFar, testSound, getSpace, perfTools, biomeTools }) {
  const syncs = [];       // functions that refresh controls from the game state
  let open = false, timer = 0;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const env = () => getEnv();
  const needWorld = (fn) => (...a) => { const e = env(); if (e) fn(e, getSession(), ...a); };

  function section(title, build, startOpen = false) {
    const d = el('details', 'tp-section'); d.open = startOpen;
    d.append(el('summary', '', title));
    const body = el('div', 'tp-body'); d.append(body); build(body);
    root.querySelector('.tp-scroll').append(d);
    return d;
  }
  function slider(parent, label, { min, max, step, get, set, fmt = (v) => v.toFixed(2) }) {
    const row = el('label', 'tp-row'), name = el('span', 'tp-name', label), value = el('output', 'tp-value');
    const input = el('input'); input.type = 'range'; input.min = min; input.max = max; input.step = step;
    input.addEventListener('input', () => { set(Number(input.value)); value.textContent = fmt(Number(input.value)); });
    input.addEventListener('change', () => input.blur());
    row.append(name, input, value); parent.append(row);
    syncs.push(() => {
      if (document.activeElement === input) return;
      const v = get(); if (v === undefined || v === null || Number.isNaN(v)) return;
      input.value = v; value.textContent = fmt(v);
    });
  }
  function button(parent, label, fn, isActive) {
    const b = el('button', 'tp-btn', label);
    b.addEventListener('mousedown', (e) => e.preventDefault());   // keep keyboard focus off the button
    b.addEventListener('click', fn); parent.append(b);
    if (isActive) syncs.push(() => b.classList.toggle('on', Boolean(isActive())));
    return b;
  }
  function group(parent) { const g = el('div', 'tp-grid'); parent.append(g); return g; }
  function toggle(parent, label, get, set) {
    const row = el('label', 'tp-row tp-check'), box = el('input'); box.type = 'checkbox';
    box.addEventListener('change', () => { set(box.checked); box.blur(); });
    row.append(box, el('span', 'tp-name', label)); parent.append(row);
    syncs.push(() => { if (document.activeElement !== box) box.checked = Boolean(get()); });
  }
  function readout(parent, label, fn) {
    const row = el('div', 'tp-row tp-read'), value = el('span', 'tp-val');
    row.append(el('span', 'tp-name', label), value); parent.append(row);
    syncs.push(() => { try { value.textContent = fn(); } catch { value.textContent = '-'; } });
  }

  root.innerHTML = '<div class="tp-head"><b>Test panel</b><span>T to toggle</span><button class="tp-close" aria-label="Close test panel">×</button></div><div class="tp-scroll"></div>';
  root.querySelector('.tp-close').addEventListener('click', () => api.close());

  // ---- Status -------------------------------------------------------------------------
  section('Status', (b) => {
    readout(b, 'FPS · calls · triangles', () => { const s = getStats(); return `${s.fps} · ${s.calls} · ${s.triangles}`; });
    readout(b, 'Chunks', () => `${getStats().chunks}`);
    readout(b, 'Time', () => { const e = env(); return e ? `${clock(e.clock.hours)}  day ${e.clock.dayCount + 1}  sun ${(Math.asin(e.state.sunDir[1]) * 57.3).toFixed(0)}°` : '-'; });
    readout(b, 'Weather', () => { const e = env(); if (!e) return '-'; const w = e.weather; return `${WEATHER[w.type].label} → ${WEATHER[w.target].label} (${Math.round(w.progress * 100)}%)`; });
    readout(b, 'Clouds · fog · rain · snow', () => { const v = env()?.weather.values; return v ? `${v.cover.toFixed(2)} · ${v.fog.toFixed(2)} · ${v.rain.toFixed(2)} · ${v.snow.toFixed(2)}` : '-'; });
    readout(b, 'Wind', () => { const v = env()?.weather.values; return v ? `${v.wind.toFixed(1)} m/s @ ${(((v.windDir * 57.3) % 360 + 360) % 360).toFixed(0)}°` : '-'; });
    readout(b, 'Fog distance', () => { const e = env(); return e ? `${e.fog.near.toFixed(0)}–${e.fog.far.toFixed(0)} blocks` : '-'; });
    readout(b, 'Particles', () => { const s = env()?.stats(); return s ? `rain ${s.precip.rain} · snow ${s.precip.snow} · streaks ${s.wind.streaks} · motes ${s.wind.motes} · leaves ${s.wind.leaves}` : '-'; });
    readout(b, 'Sky', () => { const s = env()?.stats(); return s ? `${s.cloudLayers} cloud layers · ${s.stars} stars · ${s.bolts} bolts` : '-'; });
    readout(b, 'Tornado', () => { const e = env(), t = e?.tornado; return t ? `${e.tornadoDistance.toFixed(0)} m away · strength ${t.intensity.toFixed(2)}` : 'none'; });
    readout(b, 'Wind push on you', () => { const d = env()?.drift; return d ? `${Math.hypot(d.x, d.z).toFixed(1)} m/s` : '-'; });
    const meter = el('div', 'tp-meter'), bar = el('i'); meter.append(bar);
    const row = el('div', 'tp-row tp-read'); row.append(el('span', 'tp-name', 'Audio output'), meter); b.append(row);
    syncs.push(() => { bar.style.width = `${Math.min(100, ambience.level() * 260)}%`; });
  }, true);

  // ---- Time and sky ---------------------------------------------------------------------
  section('Time and sky', (b) => {
    slider(b, 'Hour', { min: 0, max: 24, step: 0.05, get: () => env()?.clock.hours, set: needWorld((e, s, v) => e.setTime(v)), fmt: clock });
    const q = group(b);
    for (const [label, h] of [['Dawn', 5.5], ['Sunrise', 6.2], ['Noon', 12], ['Golden', 17], ['Sunset', 18.2], ['Twilight', 19], ['Midnight', 0]]) button(q, label, needWorld((e) => e.setTime(h)));
    toggle(b, 'Day/night cycle running', () => env()?.clock.running, needWorld((e, s, v) => { e.clock.running = v; }));
    const sp = group(b);
    for (const v of [0.25, 1, 5, 20, 60, 240]) button(sp, `×${v}`, needWorld((e) => { e.clock.speed = v; }), () => env()?.clock.speed === v);
    slider(b, 'Day length (min)', { min: 1, max: 60, step: 1, get: () => env()?.clock.dayMinutes, set: needWorld((e, s, v) => { e.clock.dayMinutes = v; }), fmt: (v) => `${v}` });
    slider(b, 'Moon brightness', { min: 0, max: 2, step: 0.05, get: () => env()?.settings.moonBrightness, set: needWorld((e, s, v) => { e.settings.moonBrightness = v; }) });
    slider(b, 'Day number (moon phase)', { min: 0, max: 7, step: 1, get: () => (env()?.clock.dayCount ?? 0) % 8, set: needWorld((e, s, v) => { e.clock.dayCount = v; }), fmt: (v) => ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent'][v] });
    slider(b, 'Sun size', { min: 0.01, max: 0.08, step: 0.005, get: () => env()?.settings.sunSize, set: needWorld((e, s, v) => { e.settings.sunSize = v; }), fmt: (v) => v.toFixed(3) });
    slider(b, 'Sun glow', { min: 0, max: 2, step: 0.05, get: () => env()?.settings.sunGlow, set: needWorld((e, s, v) => { e.settings.sunGlow = v; }) });
    toggle(b, 'Shooting stars (at night)', () => env()?.settings.meteors, needWorld((e, s, v) => { e.settings.meteors = v; }));
    button(b, 'Shoot a star now (set night first)', needWorld((e) => { e.settings.meteors = true; e.sky().triggerMeteor(); }));
    slider(b, 'Aurora', { min: 0, max: 1, step: 0.05, get: () => env()?.settings.aurora, set: needWorld((e, s, v) => { e.settings.aurora = v; }) });
  });

  // ---- Weather --------------------------------------------------------------------------
  const opts = { intensity: 1, duration: 25, instant: false };
  section('Weather', (b) => {
    const g = group(b);
    for (const name of ORDER) {
      button(g, WEATHER[name].label, needWorld((e) => e.weather.set(name, { intensity: opts.intensity, duration: opts.duration, instant: opts.instant })), () => env()?.weather.target === name);
    }
    slider(b, 'Intensity', { min: 0, max: 1, step: 0.05, get: () => opts.intensity, set: (v) => { opts.intensity = v; env()?.weather.setIntensity(v); } });
    slider(b, 'Transition (seconds)', { min: 1, max: 120, step: 1, get: () => opts.duration, set: (v) => { opts.duration = v; }, fmt: (v) => `${v}` });
    toggle(b, 'Change instantly', () => opts.instant, (v) => { opts.instant = v; });
    toggle(b, 'Automatic weather', () => env()?.weather.auto, needWorld((e, s, v) => e.weather.setAuto(v)));
    toggle(b, 'Weather may bring tornadoes', () => env()?.settings.autoTornado, needWorld((e, s, v) => { e.settings.autoTornado = v; e.weather.setAutoTornado(v); }));
    b.append(el('div', 'tp-note', 'Sliders below override one value until you choose a preset or reset.'));
    for (const [key, label, min, max, step] of [['cover', 'Cloud density', 0, 1, 0.01], ['dark', 'Cloud darkness', 0, 1, 0.01], ['fog', 'Fog density', 0, 1, 0.01], ['groundFog', 'Ground mist', 0, 1, 0.01], ['rain', 'Rain intensity', 0, 1, 0.01], ['snow', 'Snow intensity', 0, 1, 0.01], ['wind', 'Wind speed (m/s)', 0, 40, 0.5], ['lightning', 'Lightning rate', 0, 1, 0.01]]) {
      slider(b, label, { min, max, step, get: () => env()?.weather.values[key], set: needWorld((e, s, v) => e.weather.override(key, v)), fmt: (v) => v.toFixed(key === 'wind' ? 1 : 2) });
    }
    slider(b, 'Wind direction (°)', { min: 0, max: 360, step: 5, get: () => { const d = env()?.weather.values.windDir; return d === undefined ? undefined : ((d * 57.3) % 360 + 360) % 360; }, set: needWorld((e, s, v) => e.weather.override('windDir', v / 57.2958)), fmt: (v) => `${v.toFixed(0)}` });
    button(b, 'Reset overrides', needWorld((e) => e.weather.clearOverrides()));
  });

  // ---- Lightning ------------------------------------------------------------------------
  section('Lightning and thunder', (b) => {
    const g = group(b);
    button(g, 'Strike 80 m', needWorld((e, s) => e.strike(80, s.player)));
    button(g, 'Strike 300 m', needWorld((e, s) => e.strike(300, s.player)));
    button(g, 'Strike 1200 m', needWorld((e, s) => e.strike(1200, s.player)));
    button(g, 'Storm burst ×6', needWorld((e, s) => { for (let i = 0; i < 6; i++) setTimeout(() => env()?.strike(120 + Math.random() * 900, s.player), i * 700); }));
    b.append(el('div', 'tp-note', 'Thunder arrives later the farther the strike is (distance ÷ 343 m/s). Thunderstorm weather also strikes by itself.'));
  });

  // ---- Tornado --------------------------------------------------------------------------
  const tor = { distance: 150, intensity: 1, speed: 5 };
  section('Tornado', (b) => {
    slider(b, 'Spawn distance (m)', { min: 40, max: 400, step: 10, get: () => tor.distance, set: (v) => { tor.distance = v; }, fmt: (v) => `${v}` });
    slider(b, 'Strength', { min: 0.2, max: 1, step: 0.05, get: () => env()?.tornado?.target ?? tor.intensity, set: (v) => { tor.intensity = v; const t = env()?.tornado; if (t) t.target = v; } });
    slider(b, 'Travel speed (m/s)', { min: 0, max: 15, step: 0.5, get: () => env()?.tornado?.speed ?? tor.speed, set: (v) => { tor.speed = v; const t = env()?.tornado; if (t) t.speed = v; }, fmt: (v) => v.toFixed(1) });
    const g = group(b);
    button(g, 'Spawn ahead', needWorld((e, s) => e.spawnTornado({ distance: tor.distance, intensity: tor.intensity, speed: tor.speed, player: s.player })));
    button(g, 'Remove', needWorld((e) => e.removeTornado()));
    button(g, 'Go near (70 m)', needWorld((e, s) => {
      const t = e.tornado; if (!t) return;
      s.player.pos.x = t.x - 70; s.player.pos.z = t.z; s.player.yaw = -Math.PI / 2; s.player.pitch = 0.15;
      actions.groundPlayer();
    }));
    button(g, 'Go to the edge (25 m)', needWorld((e, s) => {
      const t = e.tornado; if (!t) return;
      s.player.pos.x = t.x - 25; s.player.pos.z = t.z; s.player.yaw = -Math.PI / 2; s.player.pitch = 0.1;
      actions.groundPlayer();
    }));
    toggle(b, 'Tornado pushes the player', () => env()?.settings.tornadoPush, needWorld((e, s, v) => { e.settings.tornadoPush = v; }));
    slider(b, 'Push strength', { min: 0, max: 1.5, step: 0.05, get: () => env()?.settings.pushStrength, set: needWorld((e, s, v) => { e.settings.pushStrength = v; }) });
    slider(b, 'Storm wind push', { min: 0, max: 1, step: 0.05, get: () => env()?.settings.windPush, set: needWorld((e, s, v) => { e.settings.windPush = v; }) });
    b.append(el('div', 'tp-note', 'Tornadoes never break blocks you built. They push you, spin debris and leaves, and make the wind roar.'));
  });

  // ---- Particles --------------------------------------------------------------------------
  section('Particles', (b) => {
    for (const [key, label] of [['rain', 'Rain'], ['snow', 'Snow'], ['streaks', 'Wind streaks'], ['motes', 'Pollen and dust'], ['leaves', 'Leaves']]) {
      toggle(b, `Show ${label.toLowerCase()}`, () => env()?.settings.show[key], needWorld((e, s, v) => { e.settings.show[key] = v; }));
    }
    toggle(b, 'Leaves even in light wind', () => env()?.settings.alwaysLeaves, needWorld((e, s, v) => { e.settings.alwaysLeaves = v; }));
    slider(b, 'Particle density', { min: 0.2, max: 2, step: 0.1, get: () => quality.values.density, set: (v) => quality.set('density', v) });
    b.append(el('div', 'tp-note', 'Wind streaks and leaves appear above about 5 m/s. Try Windy: Blizzard, Thunderstorm, or set Wind speed to 20.'));
  });

  // ---- Graphics ---------------------------------------------------------------------------
  section('Graphics', (b) => {
    const g = group(b);
    for (const name of Object.keys(PRESETS)) button(g, name, () => quality.preset(name), () => quality.values.preset === name);
    readout(b, 'Preset', () => quality.values.preset);
    slider(b, 'Cloud quality', { min: 0, max: 3, step: 1, get: () => quality.values.cloud, set: (v) => quality.set('cloud', v), fmt: (v) => ['Low: 1 layer', 'Medium: 2 layers', 'High: 3 layers', 'Ultra: 3 layers, soft'][v] });
    slider(b, 'Weather quality', { min: 0, max: 3, step: 1, get: () => quality.values.weather, set: (v) => quality.set('weather', v), fmt: (v) => ['Low', 'Medium', 'High', 'Ultra'][v] });
    slider(b, 'Render scale', { min: 0.5, max: 2, step: 0.05, get: () => quality.values.scale, set: (v) => quality.set('scale', v) });
    slider(b, 'View distance (chunks)', { min: 2, max: 10, step: 1, get: () => quality.values.radius, set: (v) => quality.set('radius', v), fmt: (v) => `${v}` });
  });

  // ---- Audio ------------------------------------------------------------------------------
  section('Performance (developer)', (b) => {
    const { perf, profiler, adaptive, dashboard, scheduler, getSave } = perfTools;
    toggle(b, 'Performance overlay', () => perf.values.overlay, (v) => perf.set('overlay', v));
    toggle(b, 'Frame-time graph', () => perf.values.graph, (v) => perf.set('graph', v));
    toggle(b, 'Auto optimization', () => perf.values.auto, (v) => perf.set('auto', v));
    toggle(b, 'Adaptive resolution', () => perf.values.adaptiveRes, (v) => perf.set('adaptiveRes', v));
    toggle(b, 'Battery saver', () => perf.values.batterySaver, (v) => perf.set('batterySaver', v));
    toggle(b, 'Greedy meshing', () => getSession()?.streamer.options.greedy ?? true, (v) => getSession()?.streamer.configure({ greedy: v }));
    toggle(b, 'Hide chunks hidden by fog', () => getSession()?.streamer.options.cullByFog ?? true, (v) => getSession()?.streamer.configure({ cullByFog: v }));
    slider(b, 'FPS limit', { min: 30, max: 120, step: 15, get: () => perf.values.fpsTarget, set: (v) => perf.set('fpsTarget', v), fmt: (v) => `${Math.round(v)}` });
    slider(b, 'Dragon draw distance', { min: 64, max: 600, step: 16, get: () => perf.values.entityDistance, set: (v) => perf.set('entityDistance', v), fmt: (v) => `${Math.round(v)} blocks` });
    slider(b, 'Background simulation', { min: 0, max: 2, step: 1, get: () => perf.values.backgroundSim, set: (v) => perf.set('backgroundSim', v), fmt: (v) => ['Low', 'Normal', 'High'][v] });
    slider(b, 'Chunk loading budget', { min: 1, max: 12, step: 1, get: () => perf.values.chunkBudget, set: (v) => perf.set('chunkBudget', v), fmt: (v) => `${Math.round(v)} ms/frame` });
    slider(b, 'Worker count (next world)', { min: 0, max: 4, step: 1, get: () => perf.values.workers, set: (v) => perf.set('workers', v), fmt: (v) => (v ? `${v}` : 'auto') });
    button(b, 'Restore recommended', () => { perf.restore(); adaptive.reset(); });
    readout(b, 'Quality level', () => `${adaptive.level} of 6 · pressure ${adaptive.pressure} (inferred)`);
    readout(b, 'Applied reduction', () => { const m = quality.modifier; return `scale ×${m.scale.toFixed(2)} · view −${m.radius} · particles ×${m.density}`; });
    readout(b, 'Last changes', () => adaptive.history.map((h) => `L${h.level}`).join(' ') || 'none');
    readout(b, 'Dragon LOD', () => { const l = perfTools.getDragons()?.lodStats(); return l ? `${l.near} full · ${l.mid} half · ${l.far} slow · ${l.hidden} far (of ${l.total})` : '–'; });
    readout(b, 'Scheduler', () => scheduler.stats().jobs.map((j) => `${j.name} ${j.runs}`).join(' · '));
    readout(b, 'Save', () => { const st = getSave()?.stats(); return st ? `${st.enabled ? 'on' : 'OFF'} · ${st.dirty} waiting · ${st.savedChunks} chunks written${st.failed ? ' · FAILING' : ''}` : '–'; });
    readout(b, 'Frame time', () => { const s = dashboard.last(); return s ? `${s.avgMs.toFixed(1)} ms avg · ${s.low1.toFixed(0)} FPS 1% low` : 'open the overlay'; });
  });

  section('Biomes (explore)', (b) => {
    const { getBiomes, list, teleport, getDiscovery, getParticles } = biomeTools;
    readout(b, 'You are in', () => { const m = getBiomes(); return m ? `${m.current.name}${m.underground ? ' (cavern)' : ''}` : '-'; });
    readout(b, 'Climate', () => { const c = getBiomes()?.climate; return c ? `temperature ${c.t.toFixed(2)} · moisture ${c.m.toFixed(2)} · mountains ${c.h?.toFixed?.(2) ?? '-'}` : '-'; });
    readout(b, 'Found', () => { const s = getDiscovery()?.stats(); return s ? `${s.found}/${s.total} biomes · ${s.cells} map cells · ${s.kmWalked.toFixed(1)} km` : '-'; });
    readout(b, 'Ambient particles', () => { const s = getParticles()?.stats(); return s ? `${s.kind} · ${s.active}/${s.max}` : '-'; });
    b.append(el('div', 'tp-note', 'Teleport searches the world for the nearest place of that biome (max 9 km). Takes a moment.'));
    const g = group(b);
    for (const bi of list) button(g, bi.name, () => teleport(bi.id));
  });

  section('Audio', (b) => {
    slider(b, 'Master', { min: 0, max: 1, step: 0.05, get: () => sound.volume(), set: (v) => sound.setVolume(v) });
    slider(b, 'Music', { min: 0, max: 1, step: 0.05, get: () => ambience.volumes().music, set: (v) => ambience.setVolume('music', v) });
    slider(b, 'Nature (birds, crickets, air)', { min: 0, max: 1, step: 0.05, get: () => ambience.volumes().nature, set: (v) => ambience.setVolume('nature', v) });
    slider(b, 'Weather (rain, wind, thunder, tornado)', { min: 0, max: 1, step: 0.05, get: () => ambience.volumes().weather, set: (v) => ambience.setVolume('weather', v) });
    const g = group(b);
    for (const [label, mode] of [['Menu music', 'menu'], ['Game music', 'game'], ['Music off', 'off']]) button(g, label, () => ambience.setMusicMode(mode), () => ambience.musicMode === mode);
    toggle(b, 'Music enabled', () => ambience.musicEnabled, (v) => ambience.setMusicEnabled(v));
    toggle(b, 'Silence between pieces', () => ambience.musicGaps, (v) => ambience.setMusicGaps(v));
    const t = group(b);
    button(t, 'Thunder close', () => ambience.thunder(120));
    button(t, 'Thunder far', () => ambience.thunder(1500));
    b.append(el('div', 'tp-note', 'Everything is generated live. Tap once anywhere to unlock sound. Files in assets/sounds with the same name replace the generated sound.'));
  });

  // ---- Sound effects ---------------------------------------------------------------------
  section('Sound effects', (b) => {
    readout(b, 'Space (echo)', () => { const s = getSpace?.(), u = sound.space(); return u.underwater ? 'underwater' : s ? `${s.zone} · enclosure ${Math.round(s.enclosure * 100)}% · ${s.sky ? 'sky above' : `roof ${s.ceiling} m up`}` : '-'; });
    readout(b, 'Sounds played', () => { const s = sound.stats(); return `${s.played} (3D ${s.spatial}, your files ${s.files}, generated ${s.generated}, skipped ${s.culled})`; });
    readout(b, 'Last sounds', () => sound.stats().recent.slice(0, 4).map((r) => `${r.name}${r.dist !== undefined ? ` ${r.dist}m` : ''}`).join(', ') || '-');
    slider(b, 'Echo amount', { min: 0, max: 2, step: 0.05, get: () => sound.reverb(), set: (v) => sound.setReverb(v) });
    toggle(b, 'Use generated sounds when a file is missing', () => sound.synthEnabled(), (v) => sound.setSynth(v));
    b.append(el('div', 'tp-note', '● after a name = your file is loaded. No dot = the generated sound plays. 3D sounds play 7 blocks in front of you: turn around to hear them move. Walk into a cave or under a roof and press them again to hear the echo change.'));
    for (const group of GROUPS) {
      if (group === 'Weather and nature' || group === 'Music') continue;
      b.append(el('div', 'tp-note', group));
      const g = group === 'x' ? null : el('div', 'tp-grid'); b.append(g);
      for (const def of Object.values(CATALOG)) {
        if (def.group !== group || def.future) continue;
        const btn = button(g, def.name, () => testSound?.(def.name));
        btn.title = def.desc + (def.spatial ? ' (3D)' : '') + (def.loop ? ' (loop: plays 3 s)' : '');
        syncs.push(() => { const mark = sound.has(def.name) || (def.fallback && sound.has(def.fallback)) ? ' ●' : ''; const text = def.name + mark; if (btn.textContent !== text) btn.textContent = text; });
      }
    }
  });

  // ---- Player -----------------------------------------------------------------------------
  section('Player and flight', (b) => {
    toggle(b, 'Fly (test flight)', () => getSession()?.player.flying, (v) => actions.setFly(v));
    slider(b, 'Fly speed', { min: 3, max: 40, step: 1, get: () => getSession()?.player.flySpeed, set: needWorld((e, s, v) => { s.player.flySpeed = v; }), fmt: (v) => `${v}` });
    const g = group(b);
    button(g, 'Up 60', needWorld((e, s) => { actions.setFly(true); s.player.pos.y += 60; }));
    button(g, 'Up 200', needWorld((e, s) => { actions.setFly(true); s.player.pos.y += 200; }));
    button(g, 'To ground', () => actions.groundPlayer());
    button(g, 'Back to spawn', needWorld((e, s) => { Object.assign(s.player.pos, s.player.spawn); s.player.vel.x = s.player.vel.y = s.player.vel.z = 0; }));
    b.append(el('div', 'tp-note', 'Flying: Space or Jump rises, C / Ctrl or Crouch descends, Shift or Sprint is faster. F toggles flight.'));
  });

  // ---- Dragons ----------------------------------------------------------------------------
  const dopt = { tamed: false, air: false };
  section('Dragons', (b) => {
    const dr = () => getDragons();
    const g = group(b);
    for (const type of TYPE_ORDER) button(g, `${DRAGONS[type].name}`, () => { const s = getSession(); if (s && dr()) dr().spawnAhead(type, s.player, { tamed: dopt.tamed, air: dopt.air }); });
    toggle(b, 'Spawn already tamed', () => dopt.tamed, (v) => { dopt.tamed = v; });
    toggle(b, 'Spawn flying', () => dopt.air, (v) => { dopt.air = v; });
    const a = group(b);
    button(a, 'Tame nearest', () => { const s = getSession(); if (s && dr()) dr().tameNearest(s.player); });
    button(a, 'Ride / dismount (E)', () => actions.interact());
    button(a, 'Tame + ride nearest', () => { const s = getSession(); if (!s || !dr()) return; const d = dr().tameNearest(s.player); if (d) { d.mode === 'ground' || (d.mode = 'ground', d.speed = 0); actions.interact(); } });
    button(a, 'Remove all', () => dr()?.clear());
    readout(b, 'Dragons in world', () => `${dr()?.count ?? 0}`);
    readout(b, 'Nearest', () => { const s = getSession(); const d = s && dr()?.nearest(s.player, 80); return d ? `${d.def.name} · ${d.tamed ? 'tamed' : `wild ${Math.round(d.tameProgress * 100)}%`} · ${d.mode} · ${Math.hypot(d.x - s.player.pos.x, d.z - s.player.pos.z).toFixed(0)} m` : 'none'; });
    readout(b, 'Riding', () => { const d = dr()?.mounted; return d ? `${d.def.name} · ${d.speed.toFixed(1)} m/s · alt ${d.y.toFixed(0)} · ${d.mode}` : 'no'; });
    b.append(el('div', 'tp-note', 'Wild dragons wander, circle and land. Walk close and press E (or Feed) three times to tame one, then E again to ride. Look to steer, W throttle, Shift boost, Space climb, C dive. Land slowly to dismount. Dragons are not saved yet (no save system).'));
  });

  // ---- Far terrain ------------------------------------------------------------------------
  section('Far terrain', (b) => {
    const ft = () => getFar?.();
    readout(b, 'Reach', () => { const f = ft()?.stats(); return f?.enabled ? `${Math.round(f.maxDist)} m from you` : 'off (Pause > Graphics > Far terrain)'; });
    readout(b, 'Tiles', () => { const f = ft()?.stats(); return f ? `${f.visible} drawn / ${f.tiles} cached · ${f.building} building` : '–'; });
    readout(b, 'Tile sizes drawn', () => { const f = ft()?.stats(); return f ? Object.entries(f.byLod).map(([s, n]) => `${s} m x${n}`).join(' · ') || '–' : '–'; });
    readout(b, 'Far triangles', () => { const f = ft()?.stats(); return f ? `${f.triangles} · geometry ~${f.geometryKB} KB · avg build ${f.built ? (f.ms / f.built).toFixed(1) : '–'} ms (worker)` : '–'; });
    b.append(el('div', 'tp-note', 'Distant terrain is a picture of the same procedural world (same heights, same block colours), drawn beyond the editable voxel chunks. Chunks are never replaced in data; sky islands and caverns only appear as voxel chunks.'));
  });

  // ---- Wildlife ---------------------------------------------------------------------------
  section('Wildlife', (b) => {
    const wl = () => getWildlife?.();
    const sel = el('select'); sel.id = 'tp-species';
    for (const sp of SPECIES) { const o = el('option', '', `${sp.name} (${sp.rarity})`); o.value = sp.id; sel.append(o); }
    b.append(sel);
    const g = group(b);
    button(g, 'Spawn 10 m ahead', () => { const s = getSession(); if (s && wl()) wl().spawnNear(sel.value, s.player, 10); });
    button(g, 'Spawn group x4', () => { const s = getSession(); if (s && wl()) for (let i = 0; i < 4; i++) wl().spawnNear(sel.value, s.player, 8 + i * 2); });
    button(g, 'Remove all', () => wl()?.clear());
    readout(b, 'Animals', () => { const t = wl()?.stats(); return t ? `${t.total} alive · ${t.full} full · ${t.lite} lite · ${t.caught} hunted` : '–'; });
    readout(b, 'Discovered', () => { const w = wl(); return w ? `${w.discovered().length} / ${w.total}` : '–'; });
    readout(b, 'Nearest', () => { const s = getSession(), w = wl(); if (!s || !w) return '–'; let best = null, bd = 1e9; for (const a of w.list()) { const d = Math.hypot(a.x - s.player.pos.x, a.z - s.player.pos.z); if (d < bd) { bd = d; best = a; } } return best ? `${best.sp.name} · ${best.state} · ${bd.toFixed(0)} m` : 'none'; });
    b.append(el('div', 'tp-note', 'Animals spawn by biome around you (Pause > Graphics > Animals amount). Predators hunt their prey; deer, rabbits etc. flee when you come close; some animals sleep by day or night. Attack is a lunge only: there is no player health yet.'));
  });

  function refresh() { for (const fn of syncs) fn(); }
  const api = {
    isOpen: () => open,
    open() { open = true; root.classList.add('open'); refresh(); timer = setInterval(refresh, 250); },
    close() { open = false; root.classList.remove('open'); clearInterval(timer); },
    toggle() { if (open) api.close(); else api.open(); },
    refresh,
  };
  return api;
}
