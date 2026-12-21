/**
 * Wildlife manager: spawns animals around the player from the deterministic cell plan, runs their AI with
 * distance-based update rates, pools models, and records which species the player has discovered.
 * Animals farther than the draw distance are not drawn; animals beyond the despawn distance are removed and
 * come back (as the same plan) when the player returns.
 */
import * as THREE from 'three';
import { BLOCKS } from '../blocks/registry.js';
import { HEIGHT } from '../core/config.js';
import { BY_ID, SPECIES } from './species.js';
import { createAnimal, stepAnimal, serializeAnimal } from './sim.js';
import { buildAnimal, setWildlifeTint } from './model.js';
import { planCell, CELL, mulberry, seedNumber } from './spawner.js';

const ROOM = 4;                  // spawn radius = cells around the player (x CELL)

export function createWildlife({ scene, voxels, generator, seed, rng = Math.random, onDiscover = null, discovered = [] }) {
  const list = [];
  const live = new Map();                                  // cell key -> animals spawned from it
  const spent = new Set();                                 // cells whose animals were all removed this session
  const seen = new Set(discovered);
  const pool = new Map();                                  // species id -> free models
  const stats = { total: 0, drawn: 0, full: 0, lite: 0, spawned: 0, despawned: 0, caught: 0 };
  const seedN = typeof seed === 'number' ? seed : seedNumber(seed);
  let scanT = 0, huntT = 0, frameNo = 0, clock = 0, enabled = true;
  let amount = 0.7, drawDist = 110;
  const group = new THREE.Group(); group.name = 'wildlife'; scene.add(group);
  const biomeCache = new Map();

  // ---- world adapters -----------------------------------------------------------------------
  const col = (x, z, fromY) => {
    const fx = Math.floor(x), fz = Math.floor(z);
    let water = 0;
    for (let y = Math.min(HEIGHT - 1, Math.floor(fromY)); y >= 0; y--) {
      const b = BLOCKS[voxels.get(fx, y, fz)];
      if (b.key === 'water') { if (!water) water = y + 1; continue; }
      if (b.key === 'lava') return { top: y + 4, water: 0 };      // reads as a wall: animals never step into lava
      if (b.solid) return { top: y + 1, water };
    }
    return { top: 0, water };
  };
  const biomeId = (x, z) => {
    const k = (Math.floor(x / 8) * 73856093) ^ (Math.floor(z / 8) * 19349663);
    let v = biomeCache.get(k);
    if (v === undefined) {
      v = generator.biomeAt(x, z, 60).id;
      if (biomeCache.size > 3000) biomeCache.clear();
      biomeCache.set(k, v);
    }
    return v;
  };
  const world = {
    loaded: (x, z) => voxels.isLoaded(Math.floor(x), Math.floor(z)),
    col, biomeAt: biomeId,
    habitat: (sp, x, z) => { if (sp.biomes.includes('*')) return true; const b = biomeId(x, z); return sp.biomes.includes(b) || b === 'crystal' && sp.biomes.includes('crystal'); },
    findWater(x, z, r) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + (x + z) % 1;
        let last = null;
        for (let d = 3; d <= r; d += 3) {
          const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          if (!world.loaded(px, pz)) break;
          const c = col(px, pz, 100);
          if (c.water && c.water > c.top + 0.5) { if (last) return last; break; }
          last = { x: px, z: pz };
        }
      }
      return null;
    },
  };

  // ---- models -------------------------------------------------------------------------------
  function attach(a) {
    const free = pool.get(a.sp.id);
    a.model = free?.pop() ?? buildAnimal(a.sp);
    a.model.group.visible = true; group.add(a.model.group);
  }
  function detach(a) {
    if (!a.model) return;
    group.remove(a.model.group);
    let free = pool.get(a.sp.id); if (!free) pool.set(a.sp.id, free = []);
    if (free.length < 12) free.push(a.model);
    a.model = null;
  }

  function addAnimal(spec, key) {
    const a = createAnimal(spec.sp, spec.x, spec.y, spec.z, rng, { home: spec.home, group: spec.group, leader: spec.leader });
    if (spec.sp.id === 'skywhale') a.home.y = spec.y;
    a.cell = key; list.push(a);
    let cell = live.get(key); if (!cell) live.set(key, cell = []); cell.push(a);
    attach(a); stats.spawned++;
    return a;
  }
  function removeAnimal(a, killed = false) {
    const i = list.indexOf(a); if (i >= 0) list.splice(i, 1);
    a.alive = false; detach(a);
    const cell = live.get(a.cell);
    if (cell) { const j = cell.indexOf(a); if (j >= 0) cell.splice(j, 1); if (!cell.length) { live.delete(a.cell); if (killed) spent.add(a.cell); } }
    stats.despawned++;
  }

  // ---- ecosystem links ----------------------------------------------------------------------
  const leaderOf = (a) => { if (a.leader) return null; const c = live.get(a.cell); return c ? c.find((o) => o.leader && o.alive !== false) ?? null : null; };
  const mateNear = (a) => { const c = live.get(a.cell); if (!c) return null; for (const o of c) if (o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 6) return o; return null; };
  const predatorNear = (a) => {
    for (const c of list) {
      if (!c.sp.prey.length || !c.sp.prey.includes(a.sp.id)) continue;
      if ((c.state === 'investigate' || c.state === 'attack') && c.target === a && Math.hypot(c.x - a.x, c.z - a.z) < Math.max(10, a.sp.fear * 1.2)) return c;
    }
    return null;
  };
  let playerRef = { x: 0, y: 0, z: 0 };
  const onCatch = (hunter, prey) => {
    if (prey.alive === false) return;
    const far = Math.hypot(prey.x - playerRef.x, prey.z - playerRef.z) > 28;
    if (far && rng() < 0.35) { removeAnimal(prey, true); stats.caught++; hunter.hunger = 0; hunter.state = 'eat'; hunter.timer = 8; hunter.target = null; hunter.stance = null; }
    else { prey.state = 'flee'; prey.timer = 5; prey.flee = { x: hunter.x, z: hunter.z }; hunter.cool = 20; hunter.stance = null; hunter.state = 'return'; hunter.timer = 6; hunter.target = { x: hunter.home.x, z: hunter.home.z }; }
  };
  function startHunts() {
    for (const c of list) {
      if (!c.sp.prey.length || c.hunger < 0.55 || (c.state !== 'idle' && c.state !== 'wander')) continue;
      let best = null, bd = 22;
      for (const p of list) { if (p === c || !c.sp.prey.includes(p.sp.id)) continue; const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd && (c.sp.water === p.sp.water)) { bd = d; best = p; } }
      if (best) { c.stance = 'stand'; c.cool = 25; c.target = best; c.state = 'investigate'; c.timer = 9; }
    }
  }

  // ---- spawning -----------------------------------------------------------------------------
  function scan(player) {
    const cap = Math.round(60 * amount);
    if (list.length >= cap) return;
    const pcx = Math.floor(player.x / CELL), pcz = Math.floor(player.z / CELL);
    const cells = [];
    for (let dz = -ROOM; dz <= ROOM; dz++) for (let dx = -ROOM; dx <= ROOM; dx++) {
      const cx = pcx + dx, cz = pcz + dz, d = Math.hypot(dx, dz);
      if (d > ROOM + 0.5) continue;
      const key = cx + ',' + cz;
      if (live.has(key) || spent.has(key)) continue;
      cells.push([d, cx, cz, key]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    let planned = 0;
    for (const [, cx, cz, key] of cells) {
      if (planned >= 2 || list.length >= cap) break;
      const plan = planCell(seedN, cx, cz, world, { density: Math.min(1.5, 0.5 + amount) });
      if (plan === null) continue;
      planned++;
      let any = false;
      for (const spec of plan) {
        if (Math.hypot(spec.x - player.x, spec.z - player.z) < 16 || list.length >= cap + 6) continue;
        addAnimal(spec, key); any = true;
      }
      if (!any) { spent.add(key); }
    }
  }

  function discover(a, dist) {
    if (seen.has(a.sp.id) || dist > 30) return;
    seen.add(a.sp.id); onDiscover?.(a.sp, seen.size);
  }

  const api = {
    list: () => list, stats: () => ({ ...stats, total: list.length, drawn: stats.full + stats.lite }), pool,
    discovered: () => [...seen], total: SPECIES.length,
    setEnabled(v) { enabled = v; if (!v) api.clear(); },
    setAmount(v) { amount = Math.max(0, v); if (amount === 0) api.clear(); },
    setDrawDistance(m) { drawDist = Math.max(40, m); },
    setTint(r, g, b) { setWildlifeTint(r, g, b); },
    clear() { for (const a of [...list]) { a.alive = false; detach(a); } list.length = 0; live.clear(); },
    /** Spawn one animal right now (test panel). */
    spawnNear(id, player, distance = 10) {
      const sp = BY_ID[id]; if (!sp) return null;
      const yaw = player.yaw ?? 0;
      const x = player.pos.x - Math.sin(yaw) * distance, z = player.pos.z - Math.cos(yaw) * distance;
      const c = col(x, z, 95);
      let y = c.top;
      if (sp.water) y = c.water ? c.top + (c.water - c.top) * 0.5 : c.top;
      else if (sp.fly === 'soar') y = Math.max(c.top, c.water) + 18;
      else if (sp.fly === 'flutter' || sp.fly === 'float') y = c.top + 2;
      const a = addAnimal({ sp, x, y, z, home: { x, z }, group: -1, leader: true }, 'manual' + list.length + ':' + Math.floor(clock));
      return a;
    },
    update(dt, player, { night = 0 } = {}) {
      if (!enabled || amount <= 0) return;
      clock += dt; frameNo++;
      const pl = { x: player.pos.x, y: player.pos.y, z: player.pos.z, sprint: false };
      playerRef = pl;
      scanT -= dt; if (scanT <= 0) { scanT = 0.6; scan(pl); }
      huntT -= dt; if (huntT <= 0) { huntT = 1.5; startHunts(); }
      const despawnR = ROOM * CELL + 60;
      stats.full = stats.lite = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const a = list[i];
        const dist = Math.hypot(a.x - pl.x, a.z - pl.z);
        if (dist > despawnR) { removeAnimal(a); continue; }
        const every = dist < 45 ? 1 : dist < 90 ? 3 : 8;
        a.acc = (a.acc ?? 0) + dt;
        const visible = dist < drawDist;
        if (every === 1 || (frameNo + a.id) % every === 0) {
          const step = Math.min(0.3, a.acc); a.acc = 0;
          stepAnimal(a, step, { world, rng, player: pl, night, leaderOf, mateNear, predatorNear, onCatch });
          if (a.alive === false) continue;
          if (dist < 30) discover(a, dist);
          if (a.model && visible) a.model.pose(a);
        }
        if (a.model) {
          a.model.group.visible = visible;
          if (visible) { const lite = dist > 55 + a.model.radius * 3; a.model.setLite(lite); lite ? stats.lite++ : stats.full++; if (every > 1) a.model.group.position.set(a.x, a.y, a.z); }
        }
      }
    },
    serialize: () => ({ seen: [...seen] }),
    dispose() { api.clear(); scene.remove(group); },
  };
  return api;
}
