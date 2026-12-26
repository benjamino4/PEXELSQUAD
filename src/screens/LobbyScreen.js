/**
 * LobbyScreen.js — Matchmaking lobby with 15s countdown, current Season round
 * details, joined player count, 10 $CLICK entry fee (deducted on READY for R1),
 * prize pool display, and [READY] launch button.
 */

import { ENTRY_FEE_CLICK, LOBBY_COUNTDOWN_SEC } from '../config/constants.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { showToast } from '../ui/Toast.js';

export function LobbyScreen(container, nav) {
  let secondsLeft = LOBBY_COUNTDOWN_SEC;
  let intervalId = null;
  let launched = false;

  const launchArena = () => {
    if (launched) return;
    const roundSpec = GameState.getCurrentRoundSpec();

    if (!GameState.season.entryPaid) {
      const feeRes = Economy.deductEntryFee(ENTRY_FEE_CLICK);
      if (!feeRes.ok) {
        showToast(`Need ${ENTRY_FEE_CLICK} $CLICK! Claim Daily Spin on Home.`, 'error');
        return;
      }
      GameState.season.entryPaid = true;
      showToast(`-${ENTRY_FEE_CLICK} $CLICK entry fee paid`, 'info');
    }

    launched = true;
    if (intervalId) clearInterval(intervalId);
    TelegramBridge.haptic('success');
    nav.go('arena', { roundSpec });
  };

  return {
    mount() {
      const roundSpec = GameState.getCurrentRoundSpec();
      const playersJoined = GameState.season.playersRemaining;
      const prizePool = GameState.season.prizePool;
      const needsFee = !GameState.season.entryPaid;

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnLobbyBack">
            ← HOME
          </button>
          <h2 class="topbar-title">MATCH LOBBY</h2>
          <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
        </div>

        <section class="px-card px-card--gold lobby-card">
          <div class="mono" style="text-align:center;font-size:11px;color:var(--accent-gold);font-weight:800;">
            ${roundSpec.subtitle.toUpperCase()}
          </div>
          <h3 style="margin:0;text-align:center;font-size:20px;font-weight:900;letter-spacing:0.04em;">
            ${roundSpec.name.toUpperCase()}
          </h3>
          <div class="lobby-timer" id="lobbyCountdown" data-testid="lobby-countdown">
            00:${String(secondsLeft).padStart(2, '0')}
          </div>
          <div class="mono" style="text-align:center;font-size:11px;color:var(--text-muted);">
            AUTO-START IN ${LOBBY_COUNTDOWN_SEC}S OR TAP READY
          </div>

          <div class="stat-grid-2">
            <div class="stat-cell">
              <span class="stat-cell-label">PLAYERS JOINED</span>
              <span class="stat-cell-val" style="color:var(--accent-green);">${playersJoined} / 500</span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">PRIZE POOL</span>
              <span class="stat-cell-val" style="color:var(--accent-gold);">${prizePool} $CLICK</span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">ENTRY FEE</span>
              <span class="stat-cell-val" style="color:var(--accent-pink);">
                ${needsFee ? `${ENTRY_FEE_CLICK} $CLICK` : 'PAID ✓'}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">ROUND TIMER</span>
              <span class="stat-cell-val">${roundSpec.durationSec}s</span>
            </div>
          </div>

          <div class="crowd-strip">
            <canvas id="lobbyAvatar" class="pixelated" width="48" height="48"></canvas>
            <div style="text-align:left;">
              <div style="font-size:13px;font-weight:800;">${GameState.playerName}</div>
              <div class="mono" style="font-size:11px;color:var(--text-muted);">
                ${
                  roundSpec.gameId === 'red_light'
                    ? 'MOVE ON GREEN · FREEZE ON RED'
                    : 'TAP FLASHING LEFT/RIGHT BEAT · TOP 50'
                }
              </div>
            </div>
          </div>
        </section>

        <button
          type="button"
          class="px-btn px-btn--green px-btn--full"
          id="btnLobbyReady"
          data-testid="lobby-ready-btn"
          style="margin-top:auto;"
        >
          ✓ READY ${needsFee ? `(-${ENTRY_FEE_CLICK} $CLICK)` : '(ADVANCE)'}
        </button>
      `;

      const av = container.querySelector('#lobbyAvatar');
      const ctx = av?.getContext('2d');
      if (ctx) {
        renderCharacter(ctx, GameState.character, 0, 0, 4, { facing: 'down', showNumber: true });
      }

      container.querySelector('#btnLobbyBack').onclick = () => nav.go('home');
      container.querySelector('#btnLobbyReady').onclick = launchArena;

      const timerEl = container.querySelector('#lobbyCountdown');
      intervalId = window.setInterval(() => {
        secondsLeft = Math.max(0, secondsLeft - 1);
        if (timerEl) {
          timerEl.textContent = `00:${String(secondsLeft).padStart(2, '0')}`;
        }
        if (secondsLeft <= 0) {
          launchArena();
        }
      }, 1000);
    },

    unmount() {
      if (intervalId) clearInterval(intervalId);
      intervalId = null;
    },
  };
}
