/** The player's own character: saved selection + a model that follows the player in third person. */
import { createCharacter } from './model.js';

const KEY = 'bv.char';
export const DEFAULT_CHAR = { kind: 'male', hair: 'brown', skin: 'light' };

export function loadSelection(storage) {
  try { const v = JSON.parse(storage.get(KEY, 'null')); if (v && (v.kind === 'male' || v.kind === 'female')) return { ...DEFAULT_CHAR, ...v }; } catch { /* fall through */ }
  return { ...DEFAULT_CHAR };
}
export function saveSelection(storage, sel) { storage.set(KEY, JSON.stringify(sel)); }

export function createAvatar({ scene, selection }) {
  let ch = null, sel = { ...selection };
  const make = () => { ch?.dispose(); ch = createCharacter(sel); ch.root.visible = false; scene.add(ch.root); };
  make();
  return {
    get selection() { return { ...sel }; },
    get character() { return ch; },
    set(next) { sel = { ...sel, ...next }; make(); },
    /** Place and animate; `visible` is false in first person or while riding. */
    update(dt, player, { visible, inWater = false, tint } = {}) {
      ch.root.visible = visible;
      if (!visible) return;
      ch.root.position.set(player.pos.x, player.pos.y, player.pos.z);
      ch.root.rotation.y = player.yaw;
      const speed = Math.hypot(player.vel.x, player.vel.z);
      ch.update(dt, { speed, onGround: player.onGround, crouching: player.crouching, flying: player.flying, swimming: inWater, pitch: player.pitch * 0.8, lookTarget: [0, player.pitch * 0.8], fallSpeed: player.vel.y });
      if (tint) ch.setTint(...tint);
    },
    swing() { ch?.swingArm(); }, hurt() { ch?.hurt(); },
    dispose() { ch?.dispose(); ch = null; },
  };
}
