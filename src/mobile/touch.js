/** Multi-touch joystick, look area and action buttons (Pointer Events). */
export function createTouchInput(root, actions) {
  const stickBase = root.querySelector('#stick');
  const knob = stickBase.querySelector('i');
  const held = { break: false, place: false, jump: false, crouch: false, sprint: false };
  const toggles = { sprint: false, crouch: false, glide: false };
  const move = { x: 0, y: 0 };
  let stickId = null;
  const lookers = new Map(); // pointerId -> last position

  const capture = (el, e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };
  const release = (el, fn) => ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, fn));

  function steer(e) {
    const r = stickBase.getBoundingClientRect();
    const max = r.width / 2;
    let x = (e.clientX - r.left - max) / max, y = (e.clientY - r.top - max) / max;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    move.x = x; move.y = y;
    knob.style.transform = `translate(${x * max * 0.6}px, ${y * max * 0.6}px)`;
  }
  function centre() { stickId = null; move.x = move.y = 0; knob.style.transform = ''; }

  stickBase.addEventListener('pointerdown', (e) => { capture(stickBase, e); stickId = e.pointerId; steer(e); });
  stickBase.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) steer(e); });
  release(stickBase, (e) => { if (e.pointerId === stickId) centre(); });

  // Dragging looks around, including a drag that starts on break/place/jump.
  function lookable(el) {
    el.addEventListener('pointerdown', (e) => { capture(el, e); lookers.set(e.pointerId, [e.clientX, e.clientY]); });
    el.addEventListener('pointermove', (e) => {
      const last = lookers.get(e.pointerId);
      if (!last) return;
      actions.look((e.clientX - last[0]) * 0.006, (e.clientY - last[1]) * 0.006);
      lookers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    release(el, (e) => lookers.delete(e.pointerId));
  }
  lookable(root.querySelector('#look'));

  for (const button of root.querySelectorAll('[data-hold]')) {
    const name = button.dataset.hold;
    lookable(button);
    button.addEventListener('pointerdown', () => { held[name] = true; button.classList.add('on'); });
    release(button, () => { held[name] = false; button.classList.remove('on'); });
  }
  for (const button of root.querySelectorAll('[data-tap]')) {
    button.addEventListener('pointerdown', (e) => { e.preventDefault(); actions[button.dataset.tap]?.(); });
  }
  for (const button of root.querySelectorAll('[data-toggle]')) {
    const name = button.dataset.toggle;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      toggles[name] = !toggles[name];
      button.classList.toggle('on', toggles[name]);
      button.setAttribute('aria-pressed', String(toggles[name]));
    });
  }

  return {
    held,
    reset() {
      centre(); lookers.clear();
      held.break = held.place = held.jump = held.crouch = held.sprint = false;
      toggles.sprint = toggles.crouch = toggles.glide = false;
      root.querySelectorAll('.on').forEach((b) => b.classList.remove('on'));
    },
    state: () => ({ forward: -move.y, strafe: move.x, jump: held.jump, sprint: toggles.sprint || held.sprint, crouch: toggles.crouch || held.crouch, glide: toggles.glide }),
  };
}
