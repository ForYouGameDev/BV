/**
 * Generated fallback sounds. Used only when you have not put a file with that name in assets/sounds,
 * so every action in the game makes some sound. They are simple on purpose: real recordings sound better.
 * Pure maths (no Web Audio), so it runs in tests too. Returns a Float32Array (mono) or null.
 */
import { DRAGON_PITCH } from './catalog.js';

const TAU = Math.PI * 2;
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function makeCtx(name, sr, seconds) {
  const r = rng(hash(name));
  const out = new Float32Array(Math.ceil(seconds * sr));
  const white = () => r() * 2 - 1;
  return { r, sr, out, white, n: out.length };
}
/** Adds noise through a one-pole low-pass (a: 0..1, higher = brighter), shaped by an exponential decay. */
function noiseBurst(c, start, dur, { a = 0.2, amp = 0.5, decay = 30, attack = 0.002, hp = 0 }) {
  let y = 0, h = 0;
  const s0 = Math.floor(start * c.sr), n = Math.floor(dur * c.sr);
  for (let i = 0; i < n && s0 + i < c.n; i++) {
    const t = i / c.sr;
    y += a * (c.white() - y); h += 0.15 * (y - h);
    const env = Math.min(1, t / attack) * Math.exp(-t * decay);
    c.out[s0 + i] += (hp ? y - h * hp : y) * amp * env * 2.2;
  }
}
function tone(c, start, dur, { f = 100, f2 = f, amp = 0.5, decay = 20, attack = 0.002, harm = 0 }) {
  const s0 = Math.floor(start * c.sr), n = Math.floor(dur * c.sr);
  let ph = 0;
  for (let i = 0; i < n && s0 + i < c.n; i++) {
    const t = i / c.sr, k = i / n;
    ph += TAU * (f + (f2 - f) * k) / c.sr;
    const env = Math.min(1, t / attack) * Math.exp(-t * decay);
    c.out[s0 + i] += (Math.sin(ph) + harm * Math.sin(ph * 2.3) * 0.5) * amp * env;
  }
}
function finish(c, peak = 0.9, fadeOut = 0.01) {
  let m = 0; for (const v of c.out) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1, f = Math.floor(fadeOut * c.sr);
  for (let i = 0; i < c.n; i++) { c.out[i] *= g * (i > c.n - f ? (c.n - i) / f : 1); }
  return c.out;
}
/** Blends the end into the start so a loop has no click. */
function loopify(c, fade = 0.4) {
  const f = Math.floor(fade * c.sr), n = c.n - f;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = c.out[i];
  for (let i = 0; i < f; i++) { const k = i / f; out[i] = out[i] * k + c.out[n + i] * (1 - k); }
  let m = 0; for (const v of out) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] *= 0.8 / (m || 1);
  return out;
}

const STEP = {
  grass: { a: 0.1, decay: 38, amp: 0.55, thump: 80, td: 30, dur: 0.18 },
  stone: { a: 0.45, decay: 60, amp: 0.4, thump: 170, td: 45, dur: 0.14, hp: 1 },
  sand: { a: 0.3, decay: 20, amp: 0.55, thump: 70, td: 28, dur: 0.24, attack: 0.01 },
  wood: { a: 0.2, decay: 70, amp: 0.25, thump: 210, td: 34, dur: 0.17, tonal: true },
};
function stepPattern(c, start, m, k = 1) {
  const p = STEP[m];
  noiseBurst(c, start, p.dur, { a: p.a, amp: p.amp * k, decay: p.decay, attack: p.attack ?? 0.002, hp: p.hp ?? 0 });
  tone(c, start, p.dur, { f: p.thump * (0.92 + c.r() * 0.16), amp: 0.5 * k, decay: p.td, harm: p.tonal ? 1 : 0 });
}

function dragonVoice(c, { f0, glide, dur, harmonics = 12, formants = [500, 1100], growl = 0.5, noise = 0.25, vib = 6, attack = 0.12, release = 0.5 }) {
  let ph = 0, y = 0;
  for (let i = 0; i < c.n; i++) {
    const t = i / c.sr, k = t / dur;
    const f = f0 * glide(k) * (1 + 0.02 * Math.sin(TAU * vib * t));
    ph += TAU * f / c.sr;
    let v = 0;
    for (let h = 1; h <= harmonics; h++) {
      const hf = f * h;
      const form = Math.exp(-((hf - formants[0]) ** 2) / (2 * 220 ** 2)) + 0.7 * Math.exp(-((hf - formants[1]) ** 2) / (2 * 380 ** 2)) + 0.15;
      v += Math.sin(ph * h) * form / h;
    }
    y += 0.25 * (c.white() - y);
    const rough = 1 - growl + growl * (0.5 + 0.5 * Math.sin(TAU * (28 + 6 * Math.sin(t * 3)) * t));
    const env = Math.min(1, t / attack) * Math.min(1, (dur - t) / release) * (0.85 + 0.15 * Math.sin(TAU * 2.2 * t));
    c.out[i] += (v * rough + y * noise * 2) * env;
  }
}

function flap(c, t0, k) {
  let y = 0; const s0 = Math.floor(t0 * c.sr);
  for (let i = 0; i < 0.6 * c.sr && s0 + i < c.n; i++) {
    const t = i / c.sr;
    y += (0.04 + 0.12 * Math.sin(Math.min(1, t / 0.3) * Math.PI)) * (c.white() - y);
    c.out[s0 + i] += y * Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 1.5 * 2.4 * k;
  }
  tone(c, t0 + 0.12, 0.3, { f: 50, f2: 36, amp: 0.5 * k, decay: 9 });
}

export function makeSound(name, sr = 44100) {
  let m;
  if ((m = /^step_(grass|stone|sand|wood)$/.exec(name))) { const c = makeCtx(name, sr, 0.3); stepPattern(c, 0, m[1]); return finish(c, 0.7); }
  if ((m = /^break_(grass|stone|sand|wood)$/.exec(name))) {
    const c = makeCtx(name, sr, 0.7);
    for (let i = 0; i < 6; i++) stepPattern(c, i * 0.045 + c.r() * 0.03, m[1], 0.9 - i * 0.08);
    tone(c, 0, 0.3, { f: m[1] === 'wood' ? 150 : 90, amp: 0.5, decay: 14 });
    return finish(c, 0.85);
  }
  if ((m = /^place_(grass|stone|sand|wood)$/.exec(name))) {
    const c = makeCtx(name, sr, 0.35); stepPattern(c, 0, m[1], 1.1); tone(c, 0.01, 0.2, { f: 110, amp: 0.4, decay: 22 });
    return finish(c, 0.8);
  }
  if ((m = /^dragon_roar(?:_(\w+))?$/.exec(name))) {
    const p = DRAGON_PITCH[m[1]] ?? 1, c = makeCtx(name, sr, 2.2);
    dragonVoice(c, { f0: 82 * p, dur: 2.2, glide: (k) => 0.75 + 0.6 * Math.sin(Math.min(1, k * 2.2) * Math.PI / 2) - 0.45 * clamp(k - 0.4, 0, 1), formants: [480 * p, 1050 * p], growl: 0.55 });
    return finish(c, 0.9, 0.05);
  }
  switch (name) {
    case 'land': { const c = makeCtx(name, sr, 0.4); tone(c, 0, 0.35, { f: 65, f2: 45, amp: 0.8, decay: 14 }); noiseBurst(c, 0, 0.25, { a: 0.08, amp: 0.4, decay: 16 }); return finish(c, 0.85); }
    case 'land_hard': { const c = makeCtx(name, sr, 0.6); tone(c, 0, 0.55, { f: 55, f2: 35, amp: 0.9, decay: 9 }); noiseBurst(c, 0, 0.4, { a: 0.1, amp: 0.6, decay: 10 }); noiseBurst(c, 0, 0.1, { a: 0.5, amp: 0.4, decay: 50 }); return finish(c, 0.95); }
    case 'jump': { const c = makeCtx(name, sr, 0.25); noiseBurst(c, 0, 0.2, { a: 0.18, amp: 0.3, decay: 14, attack: 0.04 }); tone(c, 0, 0.12, { f: 100, amp: 0.4, decay: 26 }); return finish(c, 0.6); }
    case 'swim': { const c = makeCtx(name, sr, 0.7); noiseBurst(c, 0, 0.6, { a: 0.35, amp: 0.5, decay: 5, attack: 0.15 }); for (let i = 0; i < 5; i++) tone(c, 0.1 + c.r() * 0.4, 0.04, { f: 400 + c.r() * 300, f2: 900 + c.r() * 400, amp: 0.15, decay: 70 }); return finish(c, 0.6); }
    case 'splash': { const c = makeCtx(name, sr, 1.0); noiseBurst(c, 0, 0.9, { a: 0.4, amp: 0.7, decay: 5, attack: 0.02 }); for (let i = 0; i < 12; i++) tone(c, c.r() * 0.6, 0.05, { f: 300 + c.r() * 400, f2: 800 + c.r() * 600, amp: 0.18, decay: 60 }); return finish(c, 0.8); }
    case 'water': {
      const c = makeCtx(name, sr, 4); let y = 0, mod = 0;
      for (let i = 0; i < c.n; i++) { y += 0.12 * (c.white() - y); mod += 0.0004 * (c.white() - mod); c.out[i] = y * (0.5 + 4 * Math.abs(mod)); }
      for (let i = 0; i < 18; i++) tone(c, c.r() * 3.6, 0.05, { f: 350 + c.r() * 300, f2: 800 + c.r() * 500, amp: 0.05, decay: 60 });
      return loopify(c);
    }
    case 'underwater': { const c = makeCtx(name, sr, 5); let y = 0, y2 = 0, slow = 0; for (let i = 0; i < c.n; i++) { y += 0.015 * (c.white() - y); y2 += 0.1 * (y - y2); slow += 0.00005 * (c.white() - slow); c.out[i] = y2 * (3 + 60 * slow); } return loopify(c, 0.6); }
    case 'flight_wind': { const c = makeCtx(name, sr, 4); let y = 0, mod = 0; for (let i = 0; i < c.n; i++) { y += 0.22 * (c.white() - y); mod += 0.0006 * (c.white() - mod); c.out[i] = y * (0.6 + 5 * Math.abs(mod)); } return loopify(c, 0.5); }
    case 'ui_click': { const c = makeCtx(name, sr, 0.08); tone(c, 0, 0.06, { f: 1500, amp: 0.5, decay: 90 }); tone(c, 0, 0.04, { f: 3000, amp: 0.2, decay: 120 }); return finish(c, 0.5); }
    case 'hotbar_select': { const c = makeCtx(name, sr, 0.06); tone(c, 0, 0.05, { f: 900, amp: 0.5, decay: 100 }); return finish(c, 0.4); }
    case 'ui_open': { const c = makeCtx(name, sr, 0.18); tone(c, 0, 0.15, { f: 520, f2: 920, amp: 0.4, decay: 14 }); return finish(c, 0.4); }
    case 'ui_close': { const c = makeCtx(name, sr, 0.18); tone(c, 0, 0.15, { f: 920, f2: 520, amp: 0.4, decay: 14 }); return finish(c, 0.4); }
    case 'pause': { const c = makeCtx(name, sr, 0.3); tone(c, 0, 0.26, { f: 720, f2: 340, amp: 0.4, decay: 9, harm: 1 }); return finish(c, 0.45); }
    case 'resume': { const c = makeCtx(name, sr, 0.3); tone(c, 0, 0.26, { f: 340, f2: 720, amp: 0.4, decay: 9, harm: 1 }); return finish(c, 0.45); }
    case 'fly_on': case 'fly_off': {
      const c = makeCtx(name, sr, 0.7), up = name === 'fly_on'; let y = 0;
      for (let i = 0; i < c.n; i++) { const t = i / c.sr, k = up ? t / 0.7 : 1 - t / 0.7; y += (0.04 + 0.3 * k) * (c.white() - y); c.out[i] = y * Math.sin(Math.PI * Math.min(1, t / 0.7)) ** 1.3; }
      return finish(c, 0.6);
    }
    case 'dragon_growl': {
      const c = makeCtx(name, sr, 1.2);
      dragonVoice(c, { f0: 52, dur: 1.2, glide: (k) => 1 + 0.15 * Math.sin(k * 5), formants: [260, 700], growl: 0.8, noise: 0.35, vib: 3, attack: 0.15, release: 0.45 });
      return finish(c, 0.85, 0.05);
    }
    case 'dragon_screech': {
      const c = makeCtx(name, sr, 1.3);
      dragonVoice(c, { f0: 760, dur: 1.3, glide: (k) => 0.9 + 1.2 * Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - 0.3 * k), harmonics: 7, formants: [1500, 2800], growl: 0.2, noise: 0.18, vib: 9, attack: 0.05, release: 0.4 });
      return finish(c, 0.8, 0.05);
    }
    case 'dragon_wing_flap': { const c = makeCtx(name, sr, 0.75); flap(c, 0, 1); return finish(c, 0.8, 0.05); }
    case 'dragon_step': { const c = makeCtx(name, sr, 0.55); tone(c, 0, 0.5, { f: 46, f2: 32, amp: 0.9, decay: 8 }); noiseBurst(c, 0, 0.3, { a: 0.06, amp: 0.4, decay: 12 }); noiseBurst(c, 0.02, 0.05, { a: 0.5, amp: 0.2, decay: 60 }); return finish(c, 0.9); }
    case 'dragon_takeoff': {
      const c = makeCtx(name, sr, 1.5);
      flap(c, 0, 1); flap(c, 0.42, 0.9); flap(c, 0.8, 0.7);
      noiseBurst(c, 0, 0.35, { a: 0.05, amp: 0.35, decay: 6 });
      return finish(c, 0.85, 0.08);
    }
    case 'dragon_land': { const c = makeCtx(name, sr, 0.9); tone(c, 0, 0.8, { f: 40, f2: 28, amp: 0.95, decay: 5.5 }); noiseBurst(c, 0, 0.6, { a: 0.08, amp: 0.5, decay: 6 }); noiseBurst(c, 0.01, 0.08, { a: 0.5, amp: 0.2, decay: 50 }); return finish(c, 0.95, 0.06); }
    case 'dragon_feed': { const c = makeCtx(name, sr, 0.8); for (let i = 0; i < 3; i++) { noiseBurst(c, 0.05 + i * 0.22, 0.12, { a: 0.4, amp: 0.7, decay: 28, hp: 1 }); tone(c, 0.05 + i * 0.22, 0.12, { f: 120, amp: 0.4, decay: 25 }); } return finish(c, 0.8); }
    case 'dragon_tamed': {
      const c = makeCtx(name, sr, 1.6);
      [659.3, 830.6, 987.8, 1318.5].forEach((f, i) => tone(c, i * 0.14, 1.0, { f, amp: 0.3, decay: 3.2, harm: 0.5 }));
      for (let i = 0; i < c.n; i++) { const t = i / c.sr; c.out[i] += (c.white() * 0.05 + Math.sin(TAU * 38 * t) * 0.12) * (0.5 + 0.5 * Math.sin(TAU * 24 * t)) * Math.exp(-t * 1.6); }
      return finish(c, 0.8, 0.1);
    }
    case 'dragon_mount': case 'dragon_dismount': {
      const c = makeCtx(name, sr, 0.6), down = name === 'dragon_dismount'; let y = 0;
      for (let i = 0; i < c.n; i++) { const t = i / c.sr; y += 0.08 * (c.white() - y); c.out[i] += y * (0.5 + 0.5 * Math.sin(TAU * (14 + 8 * t) * t)) * Math.sin(Math.PI * Math.min(1, t / 0.4)) * 1.8; }
      tone(c, down ? 0.02 : 0.3, 0.25, { f: 90, f2: 60, amp: 0.6, decay: 14 });
      return finish(c, 0.7);
    }
    default: return null;
  }
}
