/**
 * TournamentResultScreen.js — Transparent pool accounting
 * (Total Pool | Treasury 10% | Winners Total | Gift Breakdown),
 * Top 10 standings with pixel gift chips, "GIFT RECEIVED" overlay for winners,
 * and pending payout retry button when bot Stars balance is low.
 */

import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { renderBannerBar, getBannerStyleClass } from '../ui/RarityFrame.js';
import {
  getPendingPayouts,
  openGiftReceivedOverlay,
  retryPendingPayouts,
} from '../tournament/TelegramStars.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { computePoolAccounting, getTierConfig } from '../tournament/TournamentTiers.js';
import { renderAdminBadge, renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { openShareCardModal } from '../ui/ShareCard.js';
import { showToast } from '../ui/Toast.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function TournamentResultScreen(container, nav, params = {}) {
  return {
    mount() {
      const results = params.results || {
        tournamentId: 'SQD101',
        tournamentName: 'Neon Micro Duel',
        tier: 'T2_10',
        totalPlayers: 10,
        prizePool: 120,
        prizeSplit: 'top3',
        localWonAll: true,
        localRank: 1,
        localPrize: 54,
        localGifts: [{ price: 50, count: 1 }],
        xpEarned: 250,
        roundsPlayed: 2,
        totalRounds: 2,
        standings: [],
        breakdown: [],
      };
      const tournament = params.tournament || TournamentManager.getTournament(results.tournamentId);
      const tier = getTierConfig(results.tier);
      const acct = results.accounting || computePoolAccounting(results.prizePool);
      const pending = getPendingPayouts();
      const isAdminOfficial = Boolean(results.isAdminOfficial);

      container.innerHTML = `
        <div class="topbar">
          <span class="tier-badge" style="color:${tier.badgeColor};box-shadow:inset 0 0 0 2px ${tier.badgeColor};background:#0B0E14;font-size:8px;">
            ${tier.rangeLabel || tier.name}
          </span>
          <h2 class="topbar-title">RESULTS</h2>
          ${renderCurrencyHeader(
            Economy.isAdmin(),
            Economy.getBalance()
          )}
        </div>

        <section class="pixel-panel ${results.localWonAll ? 'pixel-panel--gold' : 'pixel-panel--pink'} result-hero">
          ${renderPixelSvgIcon(results.localWonAll ? 'crown' : 'trophy', results.localWonAll ? '#FFB800' : '#FF2D7A', 28)}
          ${isAdminOfficial ? renderAdminBadge() : ''}
          <h1 class="result-title ${results.localWonAll ? 'result-title--champion' : 'result-title--survived'}" data-testid="tourney-result-headline">
            ${
              results.spectating
                ? 'SPECTATOR SUMMARY'
                : results.localWonAll
                ? 'CHAMPION!'
                : `RANK #${results.localRank}`
            }
          </h1>
          <div class="mono" style="font-size:8px;color:var(--text-muted);">
            ${escapeHtml(results.tournamentName)} · ${results.roundsPlayed}/${results.totalRounds}G
          </div>
          <div style="width:100%;max-width:260px;">
            ${renderBannerBar(Inventory.getEquippedBanner(), GameState.playerName, GameState.character.number, { compact: true })}
          </div>
          ${
            results.cosmeticDrop
              ? `<div class="set-badge" style="color:#9B4DFF;border-color:#9B4DFF;">
                   ${renderPixelIcon('gift', '#9B4DFF', 10)} DROP: ${escapeHtml(results.cosmeticDrop.name)}
                 </div>`
              : ''
          }
          ${
            results.localPrize > 0 && !isAdminOfficial
              ? `<button type="button" class="px-btn px-btn--gold" id="btnViewGiftOverlay" data-testid="view-gift-overlay-btn" style="min-height:36px;padding:4px 10px;">
                   ${renderPixelIcon('gift', '#0B0E14', 12)}
                   <span>VIEW GIFT (+${results.localPrize})</span>
                 </button>`
              : ''
          }
        </section>

        <section class="pixel-panel" style="margin-bottom:8px;">
          <div class="section-label">
            <span>POOL ACCOUNTING</span>
            <span class="section-value">HOST COMM 0%</span>
          </div>
          <div class="acct-grid">
            <div class="stat-cell">
              <span class="stat-cell-label">TOTAL POOL</span>
              <span class="stat-cell-val" style="color:#FFFFFF;font-size:10px;display:inline-flex;align-items:center;justify-content:center;gap:2px;">
                ${isAdminOfficial ? acct.totalPool : `${renderPixelIcon('star', '#FFB800', 10)}${acct.totalPool}`}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">TREASURY 10%</span>
              <span class="stat-cell-val" style="color:#8F9BBF;font-size:10px;">${acct.treasury}</span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">WINNERS 90%</span>
              <span class="stat-cell-val" style="color:#00B86B;font-size:10px;">${acct.winnersTotal}</span>
            </div>
          </div>
          ${
            pending.length > 0
              ? `<div class="pixel-panel" style="margin-top:8px;border-color:#FF2D7A;display:flex;justify-content:space-between;align-items:center;padding:6px;">
                   <span class="mono" style="font-size:8px;color:#FF2D7A;">PAYOUT PENDING (${pending.length})</span>
                   <button type="button" class="px-btn px-btn--pink" id="btnRetryPayouts" style="min-height:32px;padding:4px 8px;font-size:7px;">RETRY</button>
                 </div>`
              : ''
          }
        </section>

        <section class="pixel-panel" style="margin-bottom:12px;">
          <div class="section-label">
            <span>TOP 10 &amp; GIFT BREAKDOWN</span>
            <span class="section-value">${results.prizeSplit.toUpperCase()}</span>
          </div>
          <div class="lb-list" id="tourneyStandingsList" data-testid="tourney-standings-list"></div>
        </section>

        <div class="tourney-result-actions">
          <button
            type="button"
            class="px-btn px-btn--gold px-btn--full"
            id="btnTourneyShareCard"
            data-testid="tourney-share-card-btn"
          >
            ${renderPixelIcon('camera', '#0B0E14', 16)}
            <span>SHARE RESULT CARD</span>
          </button>
          <div class="home-grid">
            <button
              type="button"
              class="px-btn px-btn--green"
              id="btnHostAgain"
              data-testid="host-again-btn"
            >
              ${renderPixelIcon('repeat', '#FFFFFF', 14)}
              <span>HOST AGAIN</span>
            </button>
            <button
              type="button"
              class="px-btn"
              id="btnTourneyHome"
              data-testid="tourney-home-btn"
            >
              ${renderPixelIcon('home', '#FFFFFF', 14)}
              <span>HOME</span>
            </button>
          </div>
        </div>
      `;

      const listEl = container.querySelector('#tourneyStandingsList');
      const standings = Array.isArray(results.standings) ? results.standings : [];
      for (const row of standings) {
        const div = document.createElement('div');
        div.className = `lb-row ${row.isLocal ? `is-me ${getBannerStyleClass(Inventory.getEquippedBanner())}` : ''}`;
        const giftLabel =
          !isAdminOfficial && Array.isArray(row.gifts) && row.gifts.length > 0
            ? row.gifts.map((g) => `${g.price}x${g.count}`).join('+')
            : '';
        div.innerHTML = `
          <div class="lb-rank">#${row.rank}</div>
          <canvas class="lb-avatar pixelated" width="36" height="36"></canvas>
          <div class="lb-info">
            <div class="lb-name">${escapeHtml(row.name)} ${row.isLocal ? '(YOU)' : ''}</div>
            <div class="lb-sub">${giftLabel ? `GIFTS: ${giftLabel}` : `#${String(row.number || 42).padStart(2, '0')}`}</div>
          </div>
          <div class="lb-score" style="color:${row.prize > 0 ? '#FFB800' : 'var(--text-muted)'};display:inline-flex;align-items:center;gap:2px;">
            ${
              row.prize > 0
                ? isAdminOfficial
                  ? `+${row.prize}`
                  : `${renderPixelIcon('star', '#FFB800', 10)}<span>+${row.prize}</span>`
                : '—'
            }
          </div>
        `;
        const c = div.querySelector('canvas')?.getContext('2d');
        if (c && row.config) {
          renderCharacter(c, row.config, 0, 0, 3, { facing: 'down', showNumber: true });
        }
        listEl.appendChild(div);
      }

      const showGift = () => {
        openGiftReceivedOverlay({
          rank: results.localRank,
          gifts: results.localGifts || [],
          totalStars: results.localPrize,
          mode: results.payoutResult?.mode || 'mock_stars_credit',
          status: results.payoutResult?.status || 'CREDITED_MOCK_STARS',
        });
      };

      const viewGiftBtn = container.querySelector('#btnViewGiftOverlay');
      if (viewGiftBtn) viewGiftBtn.onclick = showGift;

      if (results.localPrize > 0 && !isAdminOfficial && results.payoutResult) {
        if (results.payoutResult.status === 'GIFT_SENT') {
          showToast('GIFT SENT', 'gold');
        } else if (results.payoutResult.status === 'PAYOUT_PENDING') {
          showToast('PAYOUT PENDING', 'error');
        }
        showGift();
      }

      const retryBtn = container.querySelector('#btnRetryPayouts');
      if (retryBtn) {
        retryBtn.onclick = () => {
          const r = retryPendingPayouts();
          showToast(r.sent > 0 ? `SENT ${r.sent} QUEUED PAYOUTS` : 'STILL PENDING', r.sent > 0 ? 'gold' : 'error');
        };
      }

      container.querySelector('#btnTourneyShareCard').onclick = () => {
        openShareCardModal({
          variant: results.localWonAll ? 'champion' : results.localPrize > 0 ? 'victory' : 'death',
          character: GameState.character,
          playerName: GameState.playerName,
          round: results.roundsPlayed,
          roundName: results.tournamentName,
          rank: results.localRank,
          totalPlayers: results.totalPlayers,
          survivedSeconds: results.roundsPlayed * 25,
          killedBy: results.killedBy || 'Eliminated',
          xpEarned: results.xpEarned || 100,
          tokensEarned: results.localPrize || 0,
        });
      };

      container.querySelector('#btnHostAgain').onclick = () => {
        nav.go('tournament-create', {
          prefill: tournament
            ? {
                name: tournament.name,
                tier: tournament.tier,
                games: tournament.games,
                entryFee: tournament.entryFee,
                hostFundedStars: tournament.hostFundedStars || 0,
                prizeSplit: tournament.prizeSplit,
                customPcts: tournament.customPcts,
                maxPlayers: tournament.maxPlayers,
                visibility: tournament.visibility,
              }
            : {},
        });
      };

      container.querySelector('#btnTourneyHome').onclick = () => nav.go('home');
    },
  };
}
