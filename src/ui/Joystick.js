/**
 * Joystick.js — Pointer-locked virtual joystick for mobile touch + mouse drag.
 * Locks onto the first active pointerId, calls e.preventDefault(), relies on
 * touch-action: none, updates (dx, dy) in [-1, 1], and resets cleanly on release.
 */

export function createJoystick(padEl, knobEl, onChange) {
  const RADIUS = 28;
  const state = {
    active: false,
    pointerId: null,
    x: 0,
    y: 0,
  };

  const applyVector = (clientX, clientY) => {
    const rect = padEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > RADIUS) {
      dx = (dx / dist) * RADIUS;
      dy = (dy / dist) * RADIUS;
    }
    state.x = dx / RADIUS;
    state.y = dy / RADIUS;
    if (knobEl) {
      knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    }
    if (onChange) onChange(state.x, state.y);
  };

  const reset = () => {
    state.active = false;
    state.pointerId = null;
    state.x = 0;
    state.y = 0;
    if (knobEl) {
      knobEl.style.transform = 'translate(0px, 0px)';
    }
    if (onChange) onChange(0, 0);
  };

  const onPointerDown = (e) => {
    if (state.active) return;
    e.preventDefault();
    try {
      padEl.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners cover drag if capture throws
    }
    state.active = true;
    state.pointerId = e.pointerId;
    applyVector(e.clientX, e.clientY);
  };

  const onPointerMove = (e) => {
    if (!state.active || state.pointerId !== e.pointerId) return;
    e.preventDefault();
    applyVector(e.clientX, e.clientY);
  };

  const onPointerUp = (e) => {
    if (!state.active || state.pointerId !== e.pointerId) return;
    reset();
  };

  padEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  return {
    getVector() {
      return { x: state.x, y: state.y };
    },
    reset,
    destroy() {
      padEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
