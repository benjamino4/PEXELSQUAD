/**
 * Toast.js — Slide-up pixel toast notifications anchored to #toast-root.
 * Types: 'info' | 'success' | 'error' | 'gold'.
 */

let toastCounter = 0;

export function showToast(message, type = 'info', durationMs = 2400) {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('toast-root');
  if (!root) return;

  const el = document.createElement('div');
  el.className = `toast-item toast-item--${type}`;
  el.dataset.toastId = String(++toastCounter);
  el.textContent = message;
  root.appendChild(el);

  while (root.children.length > 3) {
    root.removeChild(root.firstElementChild);
  }

  window.setTimeout(() => {
    el.classList.add('is-hiding');
    window.setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 200);
  }, durationMs);
}
