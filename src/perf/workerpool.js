/**
 * A small pool of module workers.
 *
 * - Each worker handles one job at a time, so a job never waits behind a slow one.
 * - The owner keeps its own priority queue and only calls run() when free() > 0, which makes
 *   "cancel obsolete work" simply "do not send it".
 * - A crashed worker is replaced and its job is sent again; after 3 crashes in a row the pool
 *   falls back to running jobs on the main thread (one per timer tick) so the game still works.
 * - Large data should be listed in `transfer` so it is moved, not copied.
 *
 * `make()` creates a worker (or throws), `init` is sent to every new worker, and `inline(msg)`
 * is the main-thread fallback that returns the reply message plus its transfer list.
 */
export function createWorkerPool({ make, size, init, inline, onCrash, onInit }) {
  const slots = [];          // { worker, job } | { inline: true, job }
  let crashes = 0, fallback = false, closed = false, initDone = false;
  const stats = { jobs: 0, restarts: 0, inlineJobs: 0 };

  function spawn(index) {
    let worker;
    try { worker = make(); } catch { return false; }
    const slot = { worker, job: null, index };
    worker.onmessage = ({ data }) => {
      if (data.type === 'init-done') { if (!initDone) { initDone = true; onInit?.(data); } return; }
      const job = slot.job; slot.job = null; crashes = 0;
      if (job) job.cb(data);
    };
    worker.onerror = (e) => {
      e?.preventDefault?.();
      const job = slot.job; slot.job = null;
      try { worker.terminate(); } catch { /* already gone */ }
      stats.restarts++; crashes++;
      onCrash?.(e);
      if (crashes >= 3) { enterFallback(); }
      else spawn(index);
      if (job) retry(job);
    };
    slots[index] = slot;
    worker.postMessage(init);
    return true;
  }
  function enterFallback() {
    fallback = true;
    if (!initDone) setTimeout(() => { if (!initDone && !closed) { initDone = true; onInit?.(inline(init)); } }, 0);
    for (let i = 0; i < slots.length; i++) { try { slots[i]?.worker?.terminate(); } catch { /* ignore */ } slots[i] = { inline: true, job: null }; }
  }
  const retry = (job) => { job.retries = (job.retries ?? 0) + 1; if (job.retries <= 2) run(job.msg, job.transfer, job.cb, job); else job.cb({ type: 'failed', id: job.msg.id }); };

  function start() {
    let ok = 0;
    for (let i = 0; i < size; i++) if (spawn(i)) ok++;
    if (!ok) { fallback = true; slots.length = 0; slots.push({ inline: true, job: null }); }
    if (fallback) setTimeout(() => { if (!initDone && !closed) { initDone = true; onInit?.(inline(init)); } }, 0);
    return !fallback;
  }

  function free() { let n = 0; for (const s of slots) if (s && !s.job) n++; return n; }

  function run(msg, transfer, cb, existing) {
    const slot = slots.find((s) => s && !s.job);
    if (!slot) return false;
    const job = existing ?? { msg, transfer, cb };
    slot.job = job;
    stats.jobs++;
    if (slot.inline) {
      stats.inlineJobs++;
      setTimeout(() => {
        if (closed) return;
        slot.job = null;
        let reply;
        try { reply = inline(msg); } catch { reply = { type: 'failed', id: msg.id }; }
        cb(reply);
      }, 0);
    } else {
      try { slot.worker.postMessage(msg, transfer ?? []); } catch { slot.job = null; return false; }
    }
    return true;
  }

  return {
    start, run, free,
    get size() { return slots.length; },
    get usingWorkers() { return !fallback; },
    stats: () => ({ ...stats, size: slots.length, fallback }),
    whenReady(cb) { const s = slots.find((x) => x?.worker); if (!s) { setTimeout(() => cb(inline({ type: 'init', ...init })), 0); return; } if (s.ready) cb(s.last); else s.initCb = (d) => { s.last = d; cb(d); }; },
    terminate() { closed = true; for (const s of slots) { try { s?.worker?.terminate(); } catch { /* ignore */ } } slots.length = 0; },
  };
}
