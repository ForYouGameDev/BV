/** Health, hunger, fall damage, starvation, respawn. Survival only (Creative never creates this). */
import { ITEMS } from './items.js';

export const MAX_HEALTH = 20, MAX_HUNGER = 20;
export function createStats() {
  const st = {
    health: MAX_HEALTH, hunger: MAX_HUNGER, sat: 5, exhaustion: 0, regenT: 0, starveT: 0, peakY: null, hurtFlash: 0, dead: false, lastCause: '',
    damage(n, cause = 'damage') { if (st.dead || n <= 0) return false; st.health = Math.max(0, st.health - n); st.hurtFlash = 0.4; st.lastCause = cause; if (st.health <= 0) st.dead = true; return true; },
    heal(n) { if (!st.dead) st.health = Math.min(MAX_HEALTH, st.health + n); },
    /** Eat a food item; returns true when it was used (not when already full of hunger). */
    eat(itemId) {
      const f = ITEMS[itemId]?.food; if (!f || st.hunger >= MAX_HUNGER || st.dead) return false;
      st.hunger = Math.min(MAX_HUNGER, st.hunger + f.hunger); st.sat = Math.min(st.hunger, st.sat + f.sat); return true;
    },
    respawn() { st.health = MAX_HEALTH; st.hunger = MAX_HUNGER; st.sat = 5; st.exhaustion = 0; st.dead = false; st.peakY = null; st.hurtFlash = 0; },
    /** p: { y, onGround, inWater, flying, moving, sprinting, mining } */
    update(dt, p) {
      if (st.dead) return;
      st.hurtFlash = Math.max(0, st.hurtFlash - dt);
      // fall damage: distance fallen (blocks) beyond 3
      if (p.flying || p.inWater) st.peakY = null;
      else if (p.onGround) { if (st.peakY !== null && st.peakY - p.y > 3) st.damage(Math.floor(st.peakY - p.y - 3), 'fall'); st.peakY = null; }
      else st.peakY = st.peakY === null ? p.y : Math.max(st.peakY, p.y);
      // hunger
      st.exhaustion += dt * (0.012 + (p.moving ? 0.05 : 0) + (p.sprinting ? 0.12 : 0) + (p.mining ? 0.04 : 0));
      while (st.exhaustion >= 4) { st.exhaustion -= 4; if (st.sat > 0) st.sat = Math.max(0, st.sat - 1); else st.hunger = Math.max(0, st.hunger - 1); }
      // regeneration / starvation
      if (st.hunger >= 18 && st.health < MAX_HEALTH) { st.regenT += dt; if (st.regenT >= 4) { st.regenT = 0; st.heal(1); st.exhaustion += 0.6; } } else st.regenT = 0;
      if (st.hunger <= 0 && st.health > 1) { st.starveT += dt; if (st.starveT >= 4) { st.starveT = 0; st.damage(1, 'starvation'); } } else st.starveT = 0;
    },
    serialize() { return { h: st.health, g: st.hunger, s: st.sat, e: st.exhaustion }; },
    load(d) {
      const n = (v, lo, hi, def) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
      st.health = n(d?.h, 1, MAX_HEALTH, MAX_HEALTH); st.hunger = n(d?.g, 0, MAX_HUNGER, MAX_HUNGER); st.sat = n(d?.s, 0, MAX_HUNGER, 5); st.exhaustion = n(d?.e, 0, 4, 0); st.dead = false; return st;
    },
  };
  return st;
}
