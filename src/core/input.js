/** Keyboard and mouse. Touch input lives in src/mobile/touch.js. */
export function createDesktopInput(canvas, actions) {
  const keys = new Set();
  const held = { break: false, place: false };
  const codes = (...list) => list.some((c) => keys.has(c));

  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Escape') { if (!e.repeat) actions.escape(); return; }
    if (!actions.playing()) return;
    keys.add(e.code);
    if (/^Digit[1-9]$/.test(e.code)) actions.select(Number(e.code.slice(5)) - 1);
    if (e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyF' && !e.repeat) actions.toggleFly();
    if (e.code === 'KeyV' && !e.repeat) actions.toggleView?.();
    if (e.code === 'KeyE' && !e.repeat) actions.interact();
    if (e.code === 'KeyM' && !e.repeat) actions.map?.();
    if (e.code === 'KeyT' && !e.repeat) actions.togglePanel();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); held.break = held.place = false; });

  canvas.addEventListener('mousedown', (e) => {
    if (!actions.playing() || e.pointerType === 'touch') return;
    if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
    if (e.button === 0) held.break = true;
    if (e.button === 2) held.place = true;
    if (e.button === 1) { e.preventDefault(); actions.pick(); }
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) held.break = false;
    if (e.button === 2) held.place = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas && actions.playing()) {
      actions.look(e.movementX * 0.0023, e.movementY * 0.0023);
    }
  });
  addEventListener('wheel', (e) => { if (actions.playing()) actions.cycle(Math.sign(e.deltaY)); }, { passive: true });
  // The browser swallows ESC while the pointer is locked, so pause on unlock.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && actions.playing()) actions.pause();
  });

  return {
    held,
    reset() { keys.clear(); held.break = held.place = false; },
    state: () => ({
      forward: (codes('KeyW', 'ArrowUp') ? 1 : 0) - (codes('KeyS', 'ArrowDown') ? 1 : 0),
      strafe: (codes('KeyD', 'ArrowRight') ? 1 : 0) - (codes('KeyA', 'ArrowLeft') ? 1 : 0),
      jump: codes('Space'),
      sprint: codes('ShiftLeft', 'ShiftRight'),
      crouch: codes('KeyC', 'ControlLeft'),
    }),
  };
}
