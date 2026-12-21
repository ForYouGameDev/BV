/**
 * Developer performance overlay: numbers, a frame-time graph and bottleneck warnings.
 * Values marked "est." are estimates; the browser does not expose GPU time, GPU memory or CPU use.
 */
export function createDashboard({ root, profiler, collect }) {
  root.innerHTML = '';
  const text = document.createElement('pre');
  const graph = document.createElement('canvas');
  graph.width = 240; graph.height = 56;
  root.append(graph, text);
  const g = graph.getContext('2d');
  let visible = false, showGraph = true, acc = 0, last = null;

  function drawGraph(snap) {
    const s = profiler.series(), budget = 1000 / (snap.fpsTarget || 60), max = 50;
    g.clearRect(0, 0, graph.width, graph.height);
    g.fillStyle = 'rgba(8,14,24,.7)'; g.fillRect(0, 0, graph.width, graph.height);
    const w = graph.width / 240;
    for (let i = 0; i < s.length; i++) {
      const ms = s[i], h = Math.min(max, ms) / max * graph.height;
      g.fillStyle = ms <= budget * 1.1 ? '#4ade80' : ms <= budget * 2 ? '#facc15' : '#f87171';
      g.fillRect((240 - s.length + i) * w, graph.height - h, Math.max(1, w), h);
    }
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
    for (const ref of [16.7, 33.3]) { const y = graph.height - ref / max * graph.height; g.beginPath(); g.moveTo(0, y); g.lineTo(graph.width, y); g.stroke(); }
  }

  const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : '–');
  function render(snap, extra) {
    const sec = snap.sections;
    const lines = [
      `FPS ${f1(snap.fps)}  1% low ${f1(snap.low1)}  target ${extra.fpsCap}`,
      `frame avg ${f1(snap.avgMs)} ms  p95 ${f1(snap.p95Ms)}  max ${f1(snap.maxMs)}  spikes ${snap.spikes}`,
      `game code ${f1(snap.cpuMs)} ms/frame` + (sec.update ? `  update ${sec.update.ms}` : '') + (sec.render ? `  render ${sec.render.ms}` : '') + (sec.streamer ? `  streamer ${sec.streamer.ms}` : ''),
      `draw calls ${snap.drawCalls}  triangles ${snap.triangles.toLocaleString()}  geometries ${snap.geometries}  textures ${snap.textures}`,
      `chunks ${snap.chunks ?? 0} loaded · ${snap.meshes ?? 0} meshed · ${snap.visibleParts ?? 0} parts drawn · ${snap.pending ?? 0} in flight · ${snap.queued ?? 0} queued`,
      `worker time/chunk: terrain ${f1(snap.genMs)} ms  mesh ${f1(snap.meshMs)} ms · main thread apply ${f1(snap.applyMs)} ms · workers ${snap.workers?.fallback ? 'OFF (main thread)' : snap.workers?.size ?? 0} (restarts ${snap.workers?.restarts ?? 0})`,
      `entities ${snap.entities} · particles ~${snap.particles} (est.)`,
      `memory: geometry ~${f1(snap.geometryMB)} MB (est.) · atlas ~${f1(snap.textureMB)} MB (est.) · JS heap ${snap.heapMB === null ? 'n/a in this browser' : `${f1(snap.heapMB)} MB (${snap.heapGrowthMBPerMin >= 0 ? '+' : ''}${f1(snap.heapGrowthMBPerMin)} MB/min, GC seen ${snap.gcObserved}x)`}`,
      `quality level ${extra.level} · pressure ${extra.pressure} (inferred) · scale ${extra.scale} · view ${extra.radius} chunks`,
      `renderer: ${extra.gpu}`,
      `GPU time and GPU memory cannot be read by web pages.`,
    ];
    for (const w of snap.warnings) lines.push(`${w.level === 'warn' ? '⚠' : 'ℹ'} ${w.text}`);
    text.textContent = lines.join('\n');
  }

  return {
    setVisible(on) { visible = Boolean(on); root.hidden = !visible; if (visible) { acc = 1; } },
    setGraph(on) { showGraph = Boolean(on); graph.style.display = showGraph ? 'block' : 'none'; },
    get visible() { return visible; },
    /** Call every frame; it redraws about four times a second. */
    update(dt) {
      if (!visible) return;
      acc += dt;
      if (showGraph && acc > 0.1) drawGraph(last ?? { fpsTarget: 60 });
      if (acc < 0.25) return;
      acc = 0;
      const { info, extra, shown } = collect();
      last = profiler.snapshot(info, extra);
      render(last, shown);
      if (showGraph) drawGraph(last);
    },
    last: () => last,
  };
}
