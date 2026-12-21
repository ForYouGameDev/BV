/**
 * UpdateScheduler: runs jobs at their own rate instead of every frame.
 *
 *   scheduler.every(0.25, fn, { name })    fn(dt) runs about every 0.25 s; dt is the time since its last run
 *   scheduler.tick(frameDt)                call once per frame
 *   scheduler.setBackgroundQuality(0|1|2)  0 = background jobs run half as often, 2 = twice as often
 *
 * Jobs marked `background: true` follow the background quality setting; the others keep their rate.
 * A long pause (tab hidden, debugger) never turns into a huge catch-up: one frame adds at most
 * `maxStep` seconds to a job's timer, and setActive(false) drops all waiting time.
 */
export function createScheduler({ maxStep = 0.5 } = {}) {
  const jobs = [];
  let active = true, bgQuality = 1;
  const stats = { runs: 0 };
  const bgFactor = () => [2, 1, 0.5][bgQuality] ?? 1;

  return {
    every(interval, fn, { name = `job${jobs.length}`, background = false } = {}) {
      const job = { interval, fn, name, background, acc: 0, runs: 0, ms: 0 };
      jobs.push(job);
      return () => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1); };
    },
    tick(dt, now = () => performance.now()) {
      if (!active) return;
      for (const job of jobs) {
        job.acc += Math.min(maxStep, dt);   // one long frame never counts for more than maxStep
        const interval = job.interval * (job.background ? bgFactor() : 1);
        if (job.acc < interval) continue;
        const step = job.acc; job.acc = 0;
        const t0 = typeof now === 'function' ? now() : 0;
        job.fn(step);
        job.ms = job.ms * 0.9 + ((typeof now === 'function' ? now() : 0) - t0) * 0.1;
        job.runs++; stats.runs++;
      }
    },
    setActive(on) { active = Boolean(on); if (!active) for (const j of jobs) j.acc = 0; },
    setBackgroundQuality(q) { bgQuality = Math.max(0, Math.min(2, q | 0)); },
    get backgroundQuality() { return bgQuality; },
    stats: () => ({ ...stats, jobs: jobs.map((j) => ({ name: j.name, interval: j.interval, runs: j.runs, ms: +j.ms.toFixed(3) })) }),
  };
}
