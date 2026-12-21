/**
 * BiomeManager: follows the player through the biome map and drives everything that depends on it.
 * Weights are smoothed over a few seconds, so fog colour, particles, audio and weather odds blend instead of
 * snapping when you cross a border. It never changes the terrain: it only reads the generator.
 */
import { BIOMES, OCEAN, BIOME_INDEX } from './registry.js';
import { NIGHT_KIND } from '../../environment/biomeparticles.js';

const NB = BIOMES.length, OCEAN_I = NB;   // extra slot for open ocean
const ALL = [...BIOMES, OCEAN];
const AUDIO_KEYS = ['wind', 'birds', 'water', 'insects', 'rumble', 'waves', 'magic', 'frogs', 'drip', 'desert', 'ice', 'cave'];

export function createBiomeManager({ generator, discovery, hud, onChange, atmosphere = { color: [1, 1, 1], mix: 0, farScale: 1, mist: 0 } }) {
  const sm = new Float64Array(NB + 1), target = new Float64Array(NB + 1);
  sm[0] = 1;
  let current = 0, shown = -2, dwell = 0, timer = 0, ready = false, climate = null, undergroundCrystal = false;
  const audio = Object.fromEntries(AUDIO_KEYS.map((k) => [k, 0]));
  let particleKind = 'none', particleKindDay = 'none';

  const infoOf = (i) => ALL[i];

  function compute(px, py, pz) {
    const x = Math.floor(px), z = Math.floor(pz);
    climate = generator.climateAt(x, z);
    target.fill(0);
    const under = generator.biomeAt(x, z, py);
    undergroundCrystal = under.index === BIOME_INDEX.crystal;
    if (undergroundCrystal) target[BIOME_INDEX.crystal] = 1;
    else if (climate.ocean) target[OCEAN_I] = 1;
    else for (let i = 0; i < NB; i++) target[i] = climate.weights[i];
  }

  function blend() {
    let r = 0, g = 0, b = 0, mix = 0, mist = 0, far = 0;
    for (const k of AUDIO_KEYS) audio[k] = 0;
    for (let i = 0; i <= NB; i++) {
      const w = sm[i]; if (w < 0.004) continue;
      const bi = ALL[i], f = bi.fog;
      r += f.color[0] * w; g += f.color[1] * w; b += f.color[2] * w; mix += f.mix * w;
      mist += (bi.mist ?? (f.mix >= 0.45 ? 0.3 : 0)) * 0.55 * w;
      far += (1 - 0.38 * f.mix) * w;
      for (const k of AUDIO_KEYS) audio[k] += (bi.audio?.[k] ?? 0) * w;
    }
    const s = 1;
    atmosphere.color[0] = r * s; atmosphere.color[1] = g * s; atmosphere.color[2] = b * s;
    atmosphere.mix = mix; atmosphere.mist = mist; atmosphere.farScale = far || 1;
  }

  return {
    /** Call every frame. Cheap: the biome lookup runs 4 times a second, the blend every frame. */
    update(dt, player, { night = 0 } = {}) {
      timer += dt;
      if (!ready || timer > 0.25) { timer = 0; compute(player.pos.x, player.pos.y, player.pos.z); ready = true; }
      const k = Math.min(1, dt * 0.7);
      let best = 0;
      for (let i = 0; i <= NB; i++) { sm[i] += (target[i] - sm[i]) * k; if (sm[i] > sm[best]) best = i; }
      current = best;
      blend();
      const b = infoOf(current);
      particleKindDay = b.particles ?? 'none';
      particleKind = night > 0.55 && NIGHT_KIND[b.id] ? NIGHT_KIND[b.id] : particleKindDay;
      // Discovery: a biome counts once you have stayed in it for a few seconds.
      if (current !== shown) { dwell += dt; if (dwell > 3 && sm[current] > 0.55) { dwell = 0; shown = current; announce(b); onChange?.(b); } } else dwell = 0;
      discovery?.visit(player.pos.x, player.pos.z, current === OCEAN_I ? -1 : current, dt);
    },
    /** Weight multiplier for automatic weather: presets listed for the biome you are in are likelier. */
    weatherBias(name) {
      let share = 0;
      for (let i = 0; i <= NB; i++) {
        const pool = ALL[i].weather;
        if (sm[i] < 0.01 || !pool?.length) continue;
        share += sm[i] * pool.filter((p) => p === name).length / pool.length;
      }
      return 0.15 + 4 * share;
    },
    get current() { return infoOf(current); },
    get currentIndex() { return current; },
    get atmosphere() { return atmosphere; },
    get audio() { return audio; },
    get particleKind() { return particleKind; },
    get climate() { return climate; },
    get underground() { return undergroundCrystal; },
    weights: sm,
    /** Jump straight to the biome at a position (teleports): no slow fade. */
    snap(px, py, pz) { compute(px, py, pz); sm.set(target); },
  };

  function announce(b) {
    const id = b.id;
    if (!discovery) return;
    if (discovery.found(id)) { const s = discovery.stats(); hud?.message(`New biome: ${b.name}  (${s.found}/${s.total})`, 3800); }
    else hud?.message(b.name, 1600);
  }
}
