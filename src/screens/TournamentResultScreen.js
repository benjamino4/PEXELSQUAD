/**
 * TournamentResultScreen.js — Post-tournament podium & Top 10 standings with
 * pixel avatars, prize payouts, [SHARE RESULT CARD], [HOST AGAIN], and [HOME].
 */

import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { getTierConfig } from '../tournament/TournamentTiers.js';
import { openShareCardModal } from '../ui/ShareCard.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function TournamentResultScreen(container, nav, params = {}) {
  return {
    mount() {
      const results = params.results || {
        tournamentId: 'SQD101',
        tournamentName: 'Neon Micro Duel',
        tier: 'MICRO',
        totalPlayers: 24,
        prizePool: 216,
        prizeSplit: 'top3',
        localWonAll: true,
        localRank: 1,
        localPrize: 108,
        xpEarned: 250,
        roundsPlayed: 2,
        totalRounds: 2,
        standings: [],
        breakdown: [],
      };
      const tournament = params.tournament || TournamentManager.getTournament(results.tournamentId);
      const tier = getTierConfig(results.tier);

      container.innerHTML = `
        <div class="topbar">
          <span class="tier-badge" style="color:${tier.badgeColor};border-color:${tier.badgeColor};background:${tier.badgeBg};">
            ${tier.name}
          </span>
          <h2 class="topbar-title">TOURNAMENT RESULT</h2>
          <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
        </div>

        <section class="px-card ${results.localWonAll ? 'px-card--gold' : 'px-card--pink'} result-hero">
          ${renderPixelSvgIcon(results.localWonAll ? 'crown' : 'trophy', results.localWonAll ? '#FFB800' : '#FF2D7A', 28)}
          <h1 class="result-title ${results.localWonAll ? 'result-title--champion' : 'result-title--survived'}" data-testid="tourney-result-headline">
            ${
              results.spectating
                ? 'SPECTATOR SUMMARY'
                : results.localWonAll
                ? '🏆 TOURNAMENT CHAMPION!'
                : `RANK #${results.localRank} · ${results.tournamentName}`
            }
          </h1>
          <div class="mono" style="font-size:12px;color:var(--text-muted);">
            POOL ${results.prizePool} $CLICK · ${results.roundsPlayed}/${results.totalRounds} GAMES
            ${results.localPrize > 0 ? ` · WON +${results.localPrize} $CLICK` : ''}
          </div>
        </section>

        <section class="px-card" style="margin-bottom:12px;">
          <div class="section-label">
            <span>TOP 10 STANDINGS</span>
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
            📸 SHARE RESULT CARD
          </button>
          <div class="home-grid">
            <button
              type="button"
              class="px-btn px-btn--green"
              id="btnHostAgain"
              data-testid="host-again-btn"
            >
              🔁 HOST AGAIN
            </button>
            <button
              type="button"
              class="px-btn"
              id="btnTourneyHome"
              data-testid="tourney-home-btn"
            >
              🏠 HOME
            </button>
          </div>
        </div>
      `;

      const listEl = container.querySelector('#tourneyStandingsList');
      const standings = Array.isArray(results.standings) ? results.standings : [];
      for (const row of standings) {
        const div = document.createElement('div');
        div.className = `lb-row ${row.isLocal ? 'is-me' : ''}`;
        div.innerHTML = `
          <div class="lb-rank">#${row.rank}</div>
          <canvas class="lb-avatar pixelated" width="36" height="36"></canvas>
          <div class="lb-info">
            <div class="lb-name">${escapeHtml(row.name)} ${row.isLocal ? '(YOU)' : ''}</div>
            <div class="lb-sub">#${String(row.number || 42).padStart(2, '0')}</div>
          </div>
          <div class="lb-score" style="color:${row.prize > 0 ? '#FFB800' : 'var(--text-muted)'};">
            ${row.prize > 0 ? `+${row.prize} $CLICK` : '—'}
          </div>
        `;
        const c = div.querySelector('canvas')?.getContext('2d');
        if (c && row.config) {
          renderCharacter(c, row.config, 0, 0, 3, { facing: 'down', showNumber: true });
        }
        listEl.appendChild(div);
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
                prizeSplit: tournament.prizeSplit,
                maxPlayers: tournament.maxPlayers,
                visibility: tournament.visibility,
                requirePassword: tournament.requirePassword,
              }
            : {},
        });
      };

      container.querySelector('#btnTourneyHome').onclick = () => nav.go('home');
    },
  };
}
