/**
 * ResultScreen.js — Post-round summary showing SURVIVED / ELIMINATED / CHAMPION,
 * earned XP and $CLICK tokens, rank, Share Card PNG generator, and [CONTINUE]
 * or [NEXT ROUND] progression through the 6-round season.
 */

import { SEASON_ROUNDS } from '../config/constants.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { openShareCardModal } from '../ui/ShareCard.js';

export function ResultScreen(container, nav, params = {}) {
  return {
    mount() {
      const res = params.result || GameState.season.lastResult || {
        round: 1,
        roundName: 'Red Light / Green Light',
        survived: true,
        rank: 1,
        totalPlayers: 500,
        survivedSeconds: 18.2,
        xpEarned: 115,
        tokensEarned: 25,
        isChampion: false,
      };

      const variant = res.isChampion
        ? 'champion'
        : res.survived
        ? 'victory'
        : 'death';

      const cardClass =
        variant === 'champion'
          ? 'px-card--gold'
          : variant === 'victory'
          ? 'px-card--green'
          : 'px-card--pink';

      const headline = res.isChampion
        ? '🏆 SEASON CHAMPION!'
        : res.survived
        ? `SURVIVED ROUND ${res.round}`
        : 'ELIMINATED';

      const hasNextRound =
        res.survived && !res.isChampion && GameState.season.roundIndex < SEASON_ROUNDS.length - 1;

      container.innerHTML = `
        <div class="topbar">
          <span class="mono" style="font-size:12px;color:var(--text-muted);">
            ROUND ${res.round} / ${SEASON_ROUNDS.length}
          </span>
          <h2 class="topbar-title">ROUND RESULT</h2>
          <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
        </div>

        <section class="px-card ${cardClass} result-hero">
          <canvas id="resultAvatar" class="pixelated" width="96" height="96"></canvas>
          <h1 class="result-title result-title--${
            res.isChampion ? 'champion' : res.survived ? 'survived' : 'eliminated'
          }" data-testid="result-headline">
            ${headline}
          </h1>
          <div class="mono" style="font-size:12px;color:var(--text-muted);">
            ${res.roundName.toUpperCase()} · ${Number(res.survivedSeconds || 0).toFixed(1)}s
          </div>

          <div class="stat-grid-2" style="width:100%;margin-top:6px;">
            <div class="stat-cell">
              <span class="stat-cell-label">RANK</span>
              <span class="stat-cell-val" style="color:var(--accent-gold);">
                #${res.rank} / ${res.totalPlayers}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">STATUS</span>
              <span class="stat-cell-val" style="color:${
                res.survived ? 'var(--accent-green)' : 'var(--accent-pink)'
              };">
                ${res.survived ? 'QUALIFIED' : res.killedBy || 'OUT'}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">XP EARNED</span>
              <span class="stat-cell-val">+${res.xpEarned} XP</span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">$CLICK TOKENS</span>
              <span class="stat-cell-val" style="color:var(--accent-gold);">
                +${res.tokensEarned} $CLICK
              </span>
            </div>
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto;">
          <button
            type="button"
            class="px-btn px-btn--gold px-btn--full"
            id="btnShareResult"
            data-testid="result-share-btn"
          >
            📸 SHARE ${variant === 'champion' ? 'CHAMPION' : variant === 'victory' ? 'VICTORY' : 'DEATH'} CARD
          </button>
          <button
            type="button"
            class="px-btn px-btn--green px-btn--full"
            id="btnResultContinue"
            data-testid="result-continue-btn"
          >
            ${hasNextRound ? `▶ NEXT ROUND (ROUND ${res.round + 1})` : 'CONTINUE'}
          </button>
        </div>
      `;

      const av = container.querySelector('#resultAvatar');
      const ctx = av?.getContext('2d');
      if (ctx) {
        renderCharacter(ctx, GameState.character, 0, 0, 8, {
          facing: 'down',
          blink: !res.survived,
          showNumber: true,
        });
      }

      container.querySelector('#btnShareResult').onclick = () => {
        openShareCardModal({
          variant,
          character: GameState.character,
          playerName: GameState.playerName,
          round: res.round,
          roundName: res.roundName,
          rank: res.rank,
          totalPlayers: res.totalPlayers,
          survivedSeconds: res.survivedSeconds,
          killedBy: res.killedBy || 'Red Light',
          xpEarned: res.xpEarned,
          tokensEarned: res.tokensEarned,
        });
      };

      container.querySelector('#btnResultContinue').onclick = () => {
        if (hasNextRound) {
          GameState.advanceToNextSeasonRound();
          nav.go('lobby');
        } else {
          GameState.season.active = false;
          nav.go('home');
        }
      };
    },
  };
}
