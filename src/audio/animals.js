/**
 * AnimalAudioRegistry: one place that says which sounds every animal can make and when.
 *
 * Sound files live in assets/audio/animals/<species>/<folder>/ (any number of .ogg/.mp3/.wav variants per folder) and
 * are looked up as the sound name `animal_<species>_<folder>`. The loader (src/audio/sound.js) fills them in; a species or a
 * folder with no files is simply silent and costs nothing (no timers run for it), so animals work without any assets.
 *
 * Adding a new animal later: add its species in src/wildlife/species.js, then either call
 *   registry.register('tiger', { roar: { cat: 'vocal', every: [20, 60], ref: 10, max: 140 }, footsteps: { cat: 'walk' } })
 * or just drop files into assets/audio/animals/tiger/<folder>/ and add one line to PROFILES below.
 *
 * A sound entry (key = folder name):
 *   cat      what triggers it: idle | vocal | walk | run | swim | fly | eat | drink | attack | hurt | alarm | social | sleep | death
 *   every    [min, max] seconds between random plays (idle/vocal/social/sleep); movement sounds use `step` (metres per play)
 *   vol, rate [lo, hi] pitch range, ref/max distance (3D), cool = minimum seconds between plays of this sound
 *   when     optional filter: { night: true|false, water: true|false, minDist, maxDist }
 */
export const CATEGORIES = ['idle', 'vocal', 'walk', 'run', 'swim', 'fly', 'eat', 'drink', 'attack', 'hurt', 'alarm', 'social', 'sleep', 'death'];
const E = (o) => ({ vol: 0.8, rate: [0.94, 1.06], ref: 6, max: 90, cool: 1.5, ...o });

/** Per-species profiles: folder name -> entry. These match the folder structure in assets/audio/animals. */
export const PROFILES = {
  wolf: { idle: E({ cat: 'idle', every: [14, 40] }), howl: E({ cat: 'vocal', every: [40, 110], ref: 20, max: 260, vol: 1, when: { night: true } }), growl: E({ cat: 'attack', cool: 3 }), footsteps: E({ cat: 'walk', step: 1.6, vol: 0.45, ref: 4, max: 40 }) },
  deer: { idle: E({ cat: 'idle', every: [18, 50] }), warning: E({ cat: 'alarm', cool: 4, max: 120 }), footsteps: E({ cat: 'walk', step: 1.5, vol: 0.4, ref: 4, max: 36 }) },
  dragon: { idle: E({ cat: 'idle', every: [10, 30], ref: 12, max: 200 }), roar: E({ cat: 'vocal', every: [25, 80], ref: 16, max: 320, vol: 1 }), wings: E({ cat: 'fly', step: 6, ref: 14, max: 220 }), flight: E({ cat: 'fly', step: 40, ref: 16, max: 260, vol: 0.6 }) },
  dolphin: { clicks: E({ cat: 'social', every: [6, 18], ref: 8, max: 120, when: { minDist: 4 } }), whistles: E({ cat: 'vocal', every: [20, 60], ref: 10, max: 160 }), swimming: E({ cat: 'swim', step: 5, vol: 0.5, ref: 6, max: 60 }) },
  whale: { calls: E({ cat: 'vocal', every: [35, 90], ref: 40, max: 420, vol: 0.9 }), songs: E({ cat: 'social', every: [90, 240], ref: 60, max: 600, vol: 0.8 }) },
};
/** Fallback profile by body plan, used for species without their own entry (still silent until files exist). */
const BY_ARCH = {
  bird: { idle: E({ cat: 'idle', every: [6, 20], vol: 0.6, max: 70 }), wings: E({ cat: 'fly', step: 3, vol: 0.35, max: 30 }), alarm: E({ cat: 'alarm', cool: 3 }) },
  quad: { idle: E({ cat: 'idle', every: [16, 50] }), footsteps: E({ cat: 'walk', step: 1.6, vol: 0.4, max: 36 }), alarm: E({ cat: 'alarm', cool: 4 }) },
  fish: { swimming: E({ cat: 'swim', step: 6, vol: 0.25, ref: 3, max: 24 }) },
  jelly: {}, insect: { idle: E({ cat: 'idle', every: [8, 24], vol: 0.3, max: 24 }) }, crawler: { footsteps: E({ cat: 'walk', step: 1.2, vol: 0.3, max: 24 }) }, serpent: { idle: E({ cat: 'idle', every: [20, 60], vol: 0.5 }) },
};
const WATER_CAT = new Set(['swim']);

export function createAnimalAudio({ sound, volume = 1 } = {}) {
  const registry = new Map();                        // species id -> { folder -> entry }
  let master = volume, enabled = true;
  const stats = { played: 0, silent: 0, skipped: 0 };
  for (const [id, prof] of Object.entries(PROFILES)) registry.set(id, prof);
  const memo = new WeakMap();                        // animal -> { next: {folder: t}, last: {folder: t}, state, dist: metres walked }

  const profileFor = (sp) => registry.get(sp.id) ?? BY_ARCH[sp.arch] ?? {};
  const keyOf = (id, folder) => `animal_${id}_${folder}`;

  function play(a, folder, e, now, listener, mul = 1) {
    const key = keyOf(a.sp.id, folder);
    if (!sound.has(key)) { stats.silent++; return false; }              // no file for it: silent, no work
    const m = memo.get(a); if ((m.last[folder] ?? -99) + e.cool > now) { stats.skipped++; return false; }
    const d = Math.hypot(a.x - listener.x, (a.y ?? 0) - listener.y, a.z - listener.z);
    if (d > e.max) { stats.skipped++; return false; }
    if (e.when) {
      if (e.when.night !== undefined && Boolean(listener.night > 0.5) !== e.when.night) return false;
      if (e.when.minDist !== undefined && d < e.when.minDist) return false;
      if (e.when.maxDist !== undefined && d > e.when.maxDist) return false;
    }
    m.last[folder] = now;
    const ok = sound.play3d(key, { x: a.x, y: (a.y ?? 0) + 0.5, z: a.z, volume: e.vol * master * mul, rate: e.rate[0] + Math.random() * (e.rate[1] - e.rate[0]) });
    if (ok) stats.played++;
    return ok;
  }

  const api = {
    categories: CATEGORIES,
    /** Add or replace a species' sounds. */
    register(id, sounds) { registry.set(id, Object.fromEntries(Object.entries(sounds).map(([k, v]) => [k, E(v)]))); },
    profile: (id) => registry.get(id) ?? null,
    species: () => [...registry.keys()],
    setVolume(v) { master = Math.max(0, Math.min(1.5, v)); },
    setEnabled(v) { enabled = Boolean(v); },
    stats: () => ({ ...stats }),
    /**
     * Call every frame with the wildlife list. Only animals within earshot are looked at, and animals whose species has no
     * loaded file are skipped entirely.
     * listener: { x, y, z, night, underwater }
     */
    update(dt, animals, listener, now) {
      if (!enabled || master <= 0 || !sound.hasAnimalFiles?.()) return;
      for (const a of animals) {
        const prof = profileFor(a.sp);
        const folders = Object.keys(prof);
        if (!folders.length) continue;
        const dx = a.x - listener.x, dz = a.z - listener.z;
        if (dx * dx + dz * dz > 420 * 420) continue;                       // beyond any sound's range
        let m = memo.get(a);
        if (!m) { m = { next: {}, last: {}, state: a.state, px: a.x, pz: a.z, walked: {} }; memo.set(a, m); }
        const inWater = Boolean(a.sp.water);
        const moved = Math.hypot(a.x - m.px, a.z - m.pz); m.px = a.x; m.pz = a.z;
        for (const folder of folders) {
          const e = prof[folder], key = keyOf(a.sp.id, folder);
          if (!sound.has(key)) continue;
          if (WATER_CAT.has(e.cat) !== false && e.cat === 'swim' && !inWater) continue;
          switch (e.cat) {
            case 'idle': case 'vocal': case 'social': case 'sleep': {
              const wantSleep = a.state === 'sleep';
              if (e.cat === 'sleep' ? !wantSleep : wantSleep) break;
              if (m.next[folder] === undefined) m.next[folder] = now + e.every[0] + Math.random() * (e.every[1] - e.every[0]);
              if (now >= m.next[folder]) { play(a, folder, e, now, listener); m.next[folder] = now + e.every[0] + Math.random() * (e.every[1] - e.every[0]); }
              break;
            }
            case 'walk': case 'run': case 'swim': case 'fly': {
              const flying = a.mode === 'air', fast = (a.speed ?? 0) > 3.2;
              if ((e.cat === 'fly') !== flying && !(e.cat === 'swim' && inWater)) break;
              if (e.cat === 'walk' && (fast || flying || inWater)) break;
              if (e.cat === 'run' && (!fast || flying || inWater)) break;
              m.walked[folder] = (m.walked[folder] ?? 0) + moved;
              if (m.walked[folder] >= (e.step ?? 2)) { m.walked[folder] = 0; play(a, folder, e, now, listener); }
              break;
            }
            case 'alarm': case 'hurt': case 'attack': {
              const trig = e.cat === 'alarm' ? 'flee' : e.cat === 'attack' ? 'attack' : 'hurt';
              if (a.state === trig && m.state !== trig) play(a, folder, e, now, listener);
              break;
            }
            case 'eat': case 'drink': { if (a.state === e.cat && m.state !== e.cat) play(a, folder, e, now, listener); break; }
            default: break;
          }
        }
        m.state = a.state;
      }
    },
  };
  return api;
}
