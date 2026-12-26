/**
 * HomeScreen.js — Main hub for PIXEL SQUID: logo with ○△□ motif,
 * 6-round season indicator, animated 12x12 pixel character preview,
 * player name, $CLICK balance, daily +20 spin, and navigation buttons.
 */

import { DAILY_SPIN_REWARD, SEASON_ROUNDS } from '../config/constants.js';
import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { showToast } from '../ui/Toast.js';
import { renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function HomeScreen(container, nav) {
  let rafId = null;

  return {
    mount() {
      const balance = Economy.getBalance();
      const canSpin = Economy.canSpinDaily();
      const currentRound = GameState.season.active
        ? GameState.season.roundIndex + 1
        : 1;
      const openTourneys = TournamentManager.getPublicTournaments().length;

      container.innerHTML = `
        <div class="home-header">
          <div class="brand-lockup">
            <h1 class="brand-title">PIXEL SQUID</h1>
            <div class="brand-sub">
              <span class="motif-row">
                <span class="motif-circle">○</span>
                <span class="motif-triangle">△</span>
                <span class="motif-square">□</span>
              </span>
              SEASON 01 · 500 PLAYERS
            </div>
          </div>
          <div class="balance-badge" data-testid="home-balance">
            <span>🪙</span>
            <span class="mono" id="homeClickVal">${balance}</span>
            <span>$CLICK</span>
          </div>
        </div>

        <section class="px-card hero-stage">
          <div class="hero-canvas-wrap">
            <canvas
              id="homePreviewCanvas"
              class="pixelated"
              width="96"
              height="96"
              aria-label="Your pixel avatar"
            ></canvas>
          </div>
          <div class="hero-name-row">
            <span id="homePlayerName">${GameState.playerName}</span>
            <span class="mono" style="color: var(--accent-green);">
              #${formatPlayerNumber(GameState.character.number)}
            </span>
          </div>
          <div class="hero-meta">
            XP ${GameState.stats.xp} · WINS ${GameState.stats.seasonsWon} · BEST #${GameState.stats.bestRank}
          </div>
          <div class="season-track" aria-label="6-Round Season Progress">
            ${SEASON_ROUNDS.map((r) => {
              const cls =
                r.round < currentRound
                  ? 'is-done'
                  : r.round === currentRound
                  ? 'is-current'
                  : '';
              const label = r.gameId === 'red_light' ? `R${r.round} RL` : `R${r.round} RS`;
              return `<div class="season-pip ${cls}">${label}</div>`;
            }).join('')}
          </div>
        </section>

        <div class="home-actions">
          <button
            type="button"
            class="px-btn px-btn--green px-btn--full"
            id="btnEnterArena"
            data-testid="enter-arena-btn"
          >
            ▶ ENTER ARENA
          </button>

          <button
            type="button"
            class="px-btn px-btn--gold px-btn--full"
            id="btnTournaments"
            data-testid="tournaments-nav-btn"
          >
            ${renderPixelSvgIcon('trophy', '#161000', 18)}
            <span>TOURNAMENTS (${openTourneys} LIVE)</span>
          </button>

          <div class="home-grid">
            <button type="button" class="px-btn" id="btnCustomize" data-testid="customize-nav-btn">
              🎨 CUSTOMIZE
            </button>
            <button type="button" class="px-btn" id="btnShop" data-testid="shop-nav-btn">
              🛒 SHOP
            </button>
            <button type="button" class="px-btn" id="btnLeaderboard" data-testid="leaderboard-nav-btn">
              🏅 LEADERBOARD
            </button>
            <button type="button" class="px-btn" id="btnProfile" data-testid="profile-nav-btn">
              👤 PROFILE
            </button>
          </div>
        </div>

        <div class="px-card spin-strip">
          <div>
            <div style="font-size:12px;font-weight:800;">DAILY BONUS SPIN</div>
            <div class="mono" style="font-size:11px;color:var(--text-muted);">
              +${DAILY_SPIN_REWARD} $CLICK ONCE PER DAY
            </div>
          </div>
          <button
            type="button"
            class="px-btn px-btn--gold"
            id="btnDailySpin"
            data-testid="daily-spin-btn"
            ${canSpin ? '' : 'disabled'}
          >
            ${canSpin ? '🎡 SPIN +20' : 'CLAIMED'}
          </button>
        </div>
      `;

      const canvas = container.querySelector('#homePreviewCanvas');
      const ctx = canvas?.getContext('2d');

      const animate = (now) => {
        if (ctx) {
          const blink = (now % 3200) > 3040;
          const bob = Math.sin(now * 0.004) > 0.25 ? -2 : 0;
          ctx.clearRect(0, 0, 96, 96);
          renderCharacter(ctx, GameState.character, 0, bob + 2, 8, {
            facing: 'down',
            blink,
            showNumber: true,
          });
        }
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);

      container.querySelector('#btnEnterArena').onclick = () => {
        TelegramBridge.haptic('medium');
        if (!GameState.season.active) {
          GameState.startNewSeason();
        }
        nav.go('lobby');
      };

      container.querySelector('#btnTournaments').onclick = () => {
        TelegramBridge.haptic('light');
        nav.go('tournaments');
      };
      container.querySelector('#btnCustomize').onclick = () => nav.go('customize');
      container.querySelector('#btnShop').onclick = () => nav.go('shop');
      container.querySelector('#btnLeaderboard').onclick = () => nav.go('leaderboard');
      container.querySelector('#btnProfile').onclick = () => nav.go('profile');

      const spinBtn = container.querySelector('#btnDailySpin');
      const balEl = container.querySelector('#homeClickVal');
      spinBtn.onclick = () => {
        const res = Economy.claimDailySpin();
        if (res.ok) {
          TelegramBridge.haptic('success');
          balEl.textContent = String(res.balance);
          spinBtn.disabled = true;
          spinBtn.textContent = 'CLAIMED';
          showToast(`+${res.reward} $CLICK claimed!`, 'gold');
        } else {
          showToast('Daily spin already claimed today', 'info');
        }
      };
    },

    unmount() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
    },
  };
}
