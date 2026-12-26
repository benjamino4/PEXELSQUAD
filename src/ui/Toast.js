/**
 * Toast.js — Slide-in pixel toast notifications anchored to #toast-root.
 * Types: 'info' | 'success' | 'error' | 'gold'.
 */

import { renderPixelIcon } from './PixelIcons.js';

let toastCounter = 0;

export function showToast(message, type = 'info', durationMs = 2400) {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('toast-root');
  if (!root) return;

  const iconName =
    type === 'success'
      ? 'check'
      : type === 'error'
      ? 'cross'
      : type === 'gold'
      ? 'coin'
      : 'warning';
  const iconColor =
    type === 'success'
      ? '#00B86B'
      : type === 'error'
      ? '#E63946'
      : type === 'gold'
      ? '#FFB800'
      : '#3F8EFF';

  const el = document.createElement('div');
  el.className = `toast-item toast-item--${type}`;
  el.dataset.toastId = String(++toastCounter);
  el.innerHTML = `${renderPixelIcon(iconName, iconColor, 16)}<span></span>`;
  el.querySelector('span').textContent = message;
  root.appendChild(el);

  while (root.children.length > 3) {
    root.removeChild(root.firstElementChild);
  }

  window.setTimeout(() => {
    el.classList.add('is-hiding');
    window.setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 180);
  }, durationMs);
}
