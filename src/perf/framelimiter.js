/**
 * Frame limiter for requestAnimationFrame loops (FPS target, battery saver).
 * shouldRender(now, fps) says whether this animation frame should be drawn. The due time moves
 * forward by whole frame gaps, so a 45 FPS limit on a 60 Hz screen averages 45 instead of
 * snapping to 30. Passing a very high fps (or the screen's own rate) never skips a frame.
 */
export function createFrameLimiter() {
  let due = 0;
  return {
    shouldRender(now, fps) {
      if (now < due - 1) return false;
      const gap = 1000 / fps;
      due = Math.max(due + gap, now - gap);
      return true;
    },
    reset() { due = 0; },
  };
}
