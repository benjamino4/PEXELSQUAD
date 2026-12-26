/**
 * ResultScreen.js — Post-round summary showing SURVIVED / ELIMINATED / CHAMPION
 * with pixel avatar frame + pedestal, earned XP and $CLICK, rank, Share Card PNG,
 * and [NEXT ROUND] / [CONTINUE] progression.
 */

import { SEASON_ROUNDS } from '../config/constants.js';
import { getEmoteById } from '../data/emotes.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { startEmotePreviewLoop } from '../ui/EmotePreview.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { renderBannerBar } from '../ui/RarityFrame.js';
import { openShareCardModal } from '../ui/ShareCard.js';

export function ResultScreen(container, nav, params = {}) {
  let stopEmote = null;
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
          ? 'pixel-panel--gold'
          : variant === 'victory'
          ? 'pixel-panel--green'
          : 'pixel-panel--pink';

      const frameClass =
        variant === 'champion'
          ? 'pixel-avatar-frame--gold'
          : variant === 'death'
          ? 'pixel-avatar-frame--pink'
          : '';

      const headlineIcon =
        variant === 'champion'
          ? renderPixelIcon('crown', '#FFB800', 28, 'px-svg--float')
          : variant === 'victory'
          ? renderPixelIcon('trophy', '#00B86B', 28, 'px-svg--float')
          : renderPixelIcon('skull', '#FF2D7A', 28, 'px-svg--pulse');

      const headline = res.isChampion
        ? 'SEASON CHAMPION!'
        : res.survived
        ? `SURVIVED ROUND ${res.round}`
        : 'ELIMINATED';

      const hasNextRound =
        res.survived && !res.isChampion && GameState.season.roundIndex < SEASON_ROUNDS.length - 1;

      container.innerHTML = `
        <div class="topbar">
          <span class="mono" style="font-size:9px;color:var(--text-muted);">
            R${res.round}/${SEASON_ROUNDS.length}
          </span>
          <h2 class="topbar-title">RESULT</h2>
          ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
        </div>

        <section class="pixel-panel ${cardClass} result-hero">
          ${headlineIcon}
          <div class="pixel-avatar-frame ${frameClass}" style="width:112px;height:112px;">
            <canvas id="resultAvatar" class="pixelated" width="96" height="96"></canvas>
            <div class="pixel-pedestal" aria-hidden="true"></div>
          </div>
          <h1 class="result-title result-title--${
            res.isChampion ? 'champion' : res.survived ? 'survived' : 'eliminated'
          }" data-testid="result-headline">
            ${headline}
          </h1>
          <div style="width:100%;max-width:260px;">
            ${renderBannerBar(Inventory.getEquippedBanner(), GameState.playerName, GameState.character.number, { compact: true })}
          </div>
          <div class="mono" style="font-size:9px;color:var(--text-muted);">
            ${res.roundName.toUpperCase()} · ${Number(res.survivedSeconds || 0).toFixed(1)}S
          </div>

          <div class="stat-grid-2" style="width:100%;">
            <div class="stat-cell">
              <span class="stat-cell-label">RANK</span>
              <span class="stat-cell-val" style="color:var(--accent-gold);">
                #${res.rank}/${res.totalPlayers}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">STATUS</span>
              <span class="stat-cell-val" style="font-size:9px;color:${
                res.survived ? 'var(--accent-green)' : 'var(--accent-pink)'
              };">
                ${res.survived ? 'QUALIFIED' : (res.killedBy || 'OUT').toUpperCase()}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">XP EARNED</span>
              <span class="stat-cell-val">+${res.xpEarned}</span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">$CLICK EARNED</span>
              <span class="stat-cell-val" style="color:var(--accent-cyan);display:inline-flex;align-items:center;justify-content:center;gap:3px;">
                ${renderPixelIcon('coin', '#00E5FF', 12)}<span>+${res.clickEarned ?? 0}</span>
              </span>
            </div>
          </div>
          <div class="mono" style="font-size:7px;color:var(--text-muted);text-align:center;">
            STAR GIFT PAYOUTS: AVAILABLE IN TOURNAMENTS (PART 3)
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:auto;">
          <button
            type="button"
            class="px-btn px-btn--gold px-btn--full"
            id="btnShareResult"
            data-testid="result-share-btn"
          >
            ${renderPixelIcon('camera', '#0B0E14', 16)}
            <span>SHARE ${variant === 'champion' ? 'CHAMP' : variant === 'victory' ? 'WIN' : 'DEATH'} CARD</span>
          </button>
          <button
            type="button"
            class="px-btn px-btn--green px-btn--full"
            id="btnResultContinue"
            data-testid="result-continue-btn"
          >
            ${renderPixelIcon('play', '#FFFFFF', 16)}
            <span>${hasNextRound ? `NEXT ROUND (${res.round + 1})` : 'CONTINUE'}</span>
          </button>
        </div>
      `;

      const av = container.querySelector('#resultAvatar');
      if (av) {
        const emId = res.survived
          ? Inventory.getEquippedId('emote_victory') || 'emote_vic_fist'
          : Inventory.getEquippedId('emote_elimination') || 'emote_elim_fall';
        const em = getEmoteById(emId);
        stopEmote = startEmotePreviewLoop(av, () => GameState.character, em, {
          scale: 6,
          showNumber: true,
          glowColor: () => Inventory.getPrimarySetGlowColor(),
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
    unmount() {
      if (stopEmote) {
        stopEmote();
        stopEmote = null;
      }
    },
  };
}
