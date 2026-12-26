/**
 * PasswordModal.js — Pixel keypad modal for private tournaments.
 * Enforces 4-8 character code entry, shake + "Invalid password" toast on mismatch,
 * and 3 failed attempts -> 10s cooldown lockout.
 */

import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { sanitizePasswordInput } from '../tournament/TournamentCode.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { TournamentStore } from '../tournament/TournamentStore.js';
import { renderPixelIcon } from './PixelIcons.js';
import { showToast } from './Toast.js';

const KEYPAD_KEYS = [
  '1', '2', '3', '4', '5', '6',
  '7', '8', '9', '0', 'A', 'B',
  'C', 'D', 'E', 'F', 'K', 'M',
  'P', 'R', 'S', 'W', 'DEL', 'CLR',
];

export function openPasswordModal(tournament, { onSuccess, onCancel } = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  let codeValue = '';
  let cooldownTimer = null;

  const cleanup = () => {
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = null;
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
  };

  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-box pw-modal" id="pwModalBox" data-testid="password-modal">
      <div class="pw-header">
        ${renderPixelIcon('lock', '#FFB800', 20, 'px-svg--pulse')}
        <div class="mono" style="font-size:10px;font-weight:700;color:#FFB800;">
          PRIVATE ROOM · ${tournament.id}
        </div>
      </div>

      <div style="font-family:var(--font-display);font-size:10px;line-height:1.4;text-align:center;">
        ${tournament.name}
      </div>
      <div class="mono" style="font-size:8px;color:var(--text-muted);text-align:center;">
        ENTER 4-8 CHAR ACCESS CODE
      </div>

      <input
        type="text"
        id="pwInput"
        class="pw-input mono"
        data-testid="password-input"
        maxlength="8"
        placeholder="K7M3P9"
        autocomplete="off"
        spellcheck="false"
      />

      <div class="pw-status mono" id="pwStatus" data-testid="password-status">
        3 ATTEMPTS BEFORE 10S COOLDOWN
      </div>

      <div class="pw-keypad" id="pwKeypad" aria-label="Pixel Code Keypad">
        ${KEYPAD_KEYS.map(
          (k) => `<button type="button" class="pw-key mono" data-key="${k}">${k}</button>`
        ).join('')}
      </div>

      <div class="pw-actions">
        <button type="button" class="px-btn" id="pwCancelBtn" data-testid="password-cancel-btn">
          ${renderPixelIcon('cross', '#FF2D7A', 14)}
          <span>CANCEL</span>
        </button>
        <button type="button" class="px-btn px-btn--green" id="pwSubmitBtn" data-testid="password-submit-btn">
          ${renderPixelIcon('play', '#FFFFFF', 14)}
          <span>UNLOCK</span>
        </button>
      </div>
    </div>
  `;

  const boxEl = modalRoot.querySelector('#pwModalBox');
  const inputEl = modalRoot.querySelector('#pwInput');
  const statusEl = modalRoot.querySelector('#pwStatus');
  const submitBtn = modalRoot.querySelector('#pwSubmitBtn');

  const syncCooldownUi = () => {
    const lock = TournamentStore.getLockState(tournament.id);
    const now = Date.now();
    if (lock.lockedUntil && now < lock.lockedUntil) {
      const sec = Math.max(1, Math.ceil((lock.lockedUntil - now) / 1000));
      submitBtn.disabled = true;
      statusEl.textContent = `COOLDOWN ACTIVE · WAIT ${sec}S`;
      statusEl.style.color = '#FF2D7A';
      return true;
    }
    submitBtn.disabled = false;
    if (lock.attempts > 0) {
      statusEl.textContent = `ATTEMPTS LEFT: ${Math.max(0, 3 - lock.attempts)} / 3`;
      statusEl.style.color = '#FFB800';
    } else {
      statusEl.textContent = '3 ATTEMPTS BEFORE 10S COOLDOWN';
      statusEl.style.color = 'var(--text-muted)';
    }
    return false;
  };

  cooldownTimer = window.setInterval(syncCooldownUi, 250);
  syncCooldownUi();

  const updateInput = (next) => {
    codeValue = sanitizePasswordInput(next);
    inputEl.value = codeValue;
  };

  inputEl.oninput = (e) => updateInput(e.target.value);

  modalRoot.querySelectorAll('.pw-key').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.key;
      if (k === 'DEL') {
        updateInput(codeValue.slice(0, -1));
      } else if (k === 'CLR') {
        updateInput('');
      } else {
        updateInput(codeValue + k);
      }
    };
  });

  const attemptSubmit = () => {
    if (syncCooldownUi()) return;
    const res = TournamentManager.verifyPassword(tournament.id, inputEl.value);
    if (res.ok) {
      TelegramBridge.haptic('success');
      cleanup();
      onSuccess?.(inputEl.value, res.tournament);
      return;
    }

    TelegramBridge.haptic('error');
    boxEl.classList.remove('is-shaking');
    void boxEl.offsetWidth;
    boxEl.classList.add('is-shaking');

    if (res.reason === 'cooldown') {
      showToast('Invalid password · Cooldown 10s', 'error');
    } else {
      showToast('Invalid password', 'error');
    }
    syncCooldownUi();
  };

  submitBtn.onclick = attemptSubmit;
  inputEl.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      attemptSubmit();
    }
  };

  modalRoot.querySelector('#pwCancelBtn').onclick = () => {
    cleanup();
    onCancel?.();
  };
}
