/**
 * PerformanceProfiler: frame timing, named CPU sections and a snapshot for the dashboard.
 *
 * Everything here is measured from the page. What a browser does not expose is NOT guessed:
 *  - GPU time and GPU memory are unavailable, so "GPU-bound" is only inferred (long frames with
 *    little JavaScript time) and is labelled as an estimate.
 *  - JavaScript heap comes from performance.memory (Chromium / Android WebView only).
 *  - Texture and geometry memory are computed from sizes, not read from the driver.
 */
const RING = 240; // frames kept (4 s at 60 FPS)

/** Average FPS of the slowest `share` of frames (the "1% low"). */
export function lowFps(frameMs, share = 0.01) {
  if (!frameMs.length) return 0;
  const sorted = Array.from(frameMs).sort((a, b) => b - a);
  const n = Math.max(1, Math.ceil(sorted.length * share));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += sorted[i];
  return 1000 / (sum / n);
}

/** Frame-time percentile in ms (p in 0..1). */
export function percentile(frameMs, p) {
  if (!frameMs.length) return 0;
  const sorted = Array.from(frameMs).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** Turns a snapshot into plain-language warnings. Pure, so it can be tested. */
export function diagnose(s) {
  const out = [];
  const target = 1000 / (s.fpsTarget || 60);
  if (s.avgMs > target * 1.25) {
    if (s.cpuMs > s.avgMs * 0.7) out.push({ level: 'warn', text: 'Main thread is busy (CPU-bound): game code takes most of each frame.' });
    else if (s.cpuMs < s.avgMs * 0.45) out.push({ level: 'warn', text: 'Frames are long but game code is short: probably GPU-bound or limited by the screen (estimate).' });
    else out.push({ level: 'warn', text: 'Frames are slower than the target.' });
  }
  if (s.spikes >= 3) out.push({ level: 'warn', text: `${s.spikes} frame spikes in the last few seconds (stutter).` });
  if (s.drawCalls > 700) out.push({ level: 'warn', text: `High draw calls (${s.drawCalls}).` });
  if (s.triangles > 1500000) out.push({ level: 'warn', text: `High triangle count (${(s.triangles / 1e6).toFixed(1)} M).` });
  if (s.meshMs > 30) out.push({ level: 'info', text: `Chunk meshing is slow (${s.meshMs.toFixed(0)} ms per chunk in workers).` });
  if (s.queued > 60) out.push({ level: 'info', text: `${s.queued} chunks are waiting to load.` });
  if (s.heapGrowthMBPerMin > 40) out.push({ level: 'warn', text: `JS heap grows ${s.heapGrowthMBPerMin.toFixed(0)} MB/min (possible leak or heavy allocation).` });
  if (s.workers && s.workers.fallback) out.push({ level: 'warn', text: 'Web Workers are not running: world work happens on the main thread.' });
  return out;
}

export function createProfiler({ now = () => performance.now() } = {}) {
  const frames = new Float32Array(RING);
  let count = 0, head = 0, last = 0, spikes = 0;
  const spikeTimes = [];
  const sections = new Map(); // name -> { ms (EMA), max }
  const open = new Map();
  let frameStart = 0, cpuMs = 0, cpuEma = 0;
  const heap = { last: 0, lastT: 0, growth: 0, gc: 0 };

  function pushFrame(ms) {
    frames[head] = ms; head = (head + 1) % RING; count = Math.min(RING, count + 1);
    const med = percentile(frames.subarray(0, count), 0.5);
    if (ms > Math.max(33.4, med * 2.2)) { spikeTimes.push(last); }
    while (spikeTimes.length && last - spikeTimes[0] > 5000) spikeTimes.shift();
  }

  const api = {
    /** Call once at the very start of every rendered frame. */
    frameStart(t = now()) {
      if (last) pushFrame(t - last);
      last = t; frameStart = t; cpuMs = 0;
    },
    /** Call at the end of the frame's JavaScript work (after render()). */
    frameEnd(t = now()) { cpuMs = t - frameStart; cpuEma = cpuEma ? cpuEma * 0.9 + cpuMs * 0.1 : cpuMs; },
    begin(name) { open.set(name, now()); },
    end(name) {
      const t0 = open.get(name); if (t0 === undefined) return 0;
      const ms = now() - t0, s = sections.get(name) ?? { ms: 0, max: 0 };
      s.ms = s.ms ? s.ms * 0.9 + ms * 0.1 : ms; s.max = Math.max(s.max * 0.995, ms);
      sections.set(name, s); open.delete(name);
      return ms;
    },
    /** Frame times (ms), oldest first. */
    series() { const out = new Float32Array(count); for (let i = 0; i < count; i++) out[i] = frames[(head - count + i + RING) % RING]; return out; },
    sections: () => Object.fromEntries([...sections].map(([k, v]) => [k, { ms: +v.ms.toFixed(2), max: +v.max.toFixed(2) }])),

    /**
     * Builds the numbers shown on the dashboard. `info` is renderer.info (or a copy),
     * `extra` carries game counters: { fpsTarget, streamer, entities, particles, textureBytes, geometryBytes }.
     */
    snapshot(info, extra = {}) {
      const series = api.series();
      let sum = 0; for (const v of series) sum += v;
      const avgMs = series.length ? sum / series.length : 0;
      const mem = globalThis.performance?.memory;
      const t = now();
      let heapMB = null, growth = 0;
      if (mem) {
        heapMB = mem.usedJSHeapSize / 1048576;
        if (heap.last && t - heap.lastT > 400) {
          if (heapMB < heap.last - 1) heap.gc++;           // heap fell: a garbage collection was observed
          const dtMin = (t - heap.lastT) / 60000;
          heap.growth = heap.growth * 0.9 + ((heapMB - heap.last) / dtMin) * 0.1;
        }
        if (!heap.last || t - heap.lastT > 400) { heap.last = heapMB; heap.lastT = t; }
        growth = heap.growth;
      }
      const snap = {
        fps: avgMs ? 1000 / avgMs : 0, avgMs, p95Ms: percentile(series, 0.95), maxMs: series.length ? Math.max(...series) : 0,
        low1: lowFps(series, 0.01), spikes: spikeTimes.length, cpuMs: cpuEma,
        drawCalls: info?.render?.calls ?? 0, triangles: info?.render?.triangles ?? 0,
        geometries: info?.memory?.geometries ?? 0, textures: info?.memory?.textures ?? 0, programs: info?.programs?.length ?? 0,
        heapMB, heapGrowthMBPerMin: growth, gcObserved: heap.gc,
        sections: api.sections(), fpsTarget: extra.fpsTarget ?? 60,
        ...(extra.streamer ?? {}), workers: extra.streamer?.workers, entities: extra.entities ?? 0, particles: extra.particles ?? 0,
        textureMB: (extra.textureBytes ?? 0) / 1048576, geometryMB: (extra.geometryBytes ?? 0) / 1048576,
      };
      snap.warnings = diagnose(snap);
      return snap;
    },
    reset() { count = 0; head = 0; last = 0; spikeTimes.length = 0; sections.clear(); heap.last = 0; heap.gc = 0; heap.growth = 0; },
  };
  return api;
}
