/**
 * TournamentLobbyScreen.js — Live Tournament Waiting Room:
 * Header (name, host, tier badge, visibility lock), green>yellow>red countdown,
 * live pixel avatar grid with 1–2s mock joins, live prize pool counter,
 * games sequence, [I'M READY], Host controls [START NOW / CANCEL / SHARE / SPECTATE],
 * emoji reaction bar, host reputation footer, and auto-start / 100% refund auto-cancel.
 */

import { LOBBY_REACTIONS, TOURNAMENT_GAMES } from '../config/tournamentConstants.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { createTournamentScheduler } from '../tournament/TournamentScheduler.js';
import { getTierConfig } from '../tournament/TournamentTiers.js';
import { openShareSheet } from '../ui/ShareSheet.js';
import { showToast } from '../ui/Toast.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function TournamentLobbyScreen(container, nav, params = {}) {
  let secondTimer = null;
  let joinTimer = null;
  let scheduler = null;
  let leftLobby = false;

  return {
    mount() {
      let tournament = TournamentManager.getTournament(params.tournamentId);
      if (!tournament) {
        showToast('Tournament not found', 'error');
        nav.go('tournaments');
        return;
      }

      const isHost =
        tournament.hostedByLocal || tournament.hostName === GameState.playerName;
      const tier = getTierConfig(tournament.tier);
      const isPrivate =
        tournament.visibility === 'private' || tournament.visibility === 'group';

      scheduler = createTournamentScheduler(tournament, {
        countdownSec: tournament.countdownSec || tier.countdownSec || 15,
      });

      const launchMatch = (spectate = false) => {
        if (leftLobby) return;
        leftLobby = true;
        if (secondTimer) clearInterval(secondTimer);
        if (joinTimer) clearInterval(joinTimer);
        scheduler?.stop();

        const startRes = TournamentManager.startTournament(tournament.id, { spectate });
        if (!startRes.ok) {
          leftLobby = false;
          if (startRes.reason === 'insufficient_entry') {
            showToast(`Need ${tournament.entryFee} $CLICK entry fee!`, 'error');
          } else {
            showToast('Could not start tournament', 'error');
          }
          return;
        }
        TelegramBridge.haptic('success');
        nav.go('arena', {
          roundSpec: startRes.roundSpec,
          tournamentId: tournament.id,
          spectating: spectate,
        });
      };

      const renderRoster = () => {
        tournament = TournamentManager.getTournament(tournament.id) || tournament;
        const poolEl = container.querySelector('#lobbyPoolVal');
        const countEl = container.querySelector('#lobbyPlayerCount');
        const gridEl = container.querySelector('#lobbyAvatarGrid');
        const readyBtn = container.querySelector('#btnTourneyReady');

        if (poolEl) poolEl.textContent = `${tournament.prizePool} $CLICK`;
        if (countEl) {
          countEl.textContent = `${tournament.participants.length} / ${tournament.maxPlayers}`;
        }

        const localEntry = tournament.participants.find((p) => p.isLocal);
        if (readyBtn) {
          if (!localEntry) {
            readyBtn.textContent = `JOIN & READY (-${tournament.entryFee} $CLICK)`;
          } else {
            readyBtn.textContent = localEntry.ready ? '✅ READY (LOCKED IN)' : 'TAP TO READY UP';
          }
        }

        if (!gridEl) return;
        const shown = tournament.participants.slice(-16).reverse();
        gridEl.innerHTML = '';
        for (const p of shown) {
          const cell = document.createElement('div');
          cell.className = `roster-cell ${p.isLocal ? 'is-me' : ''}`;
          cell.innerHTML = `
            <canvas class="pixelated" width="36" height="36"></canvas>
            <div class="roster-name">${escapeHtml(p.name)}</div>
          `;
          const c = cell.querySelector('canvas');
          const cctx = c?.getContext('2d');
          if (cctx && p.config) {
            renderCharacter(cctx, p.config, 0, 0, 3, { facing: 'down', showNumber: true });
          }
          gridEl.appendChild(cell);
        }
      };

      const spawnReactionFloat = (emoji) => {
        const stage = container.querySelector('#lobbyReactionsFloat');
        if (!stage) return;
        const chip = document.createElement('div');
        chip.className = 'reaction-pop';
        chip.textContent = emoji;
        chip.style.left = `${14 + Math.random() * 72}%`;
        stage.appendChild(chip);
        window.setTimeout(() => {
          if (chip.parentNode) chip.parentNode.removeChild(chip);
        }, 900);
      };

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnTourneyLobbyBack">
            ← HUB
          </button>
          <span class="tier-badge" style="color:${tier.badgeColor};border-color:${tier.badgeColor};background:${tier.badgeBg};">
            ${tier.name}
          </span>
          <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
        </div>

        <section class="px-card lobby-header-card">
          <div class="lobby-title-row">
            <h2 style="margin:0;font-size:18px;font-weight:900;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${escapeHtml(tournament.name)}
            </h2>
            ${isPrivate ? renderPixelSvgIcon('lock', '#FFB800', 18) : renderPixelSvgIcon('trophy', tier.badgeColor, 18)}
          </div>
          <div class="mono" style="font-size:11px;color:var(--text-muted);">
            Host ${escapeHtml(tournament.hostName)} · ID ${tournament.id} · ${tournament.visibility.toUpperCase()}
          </div>

          <div class="tourney-countdown is-green" id="tourneyCountdown" data-testid="tourney-lobby-countdown">
            00:${String(scheduler.getSecondsLeft()).padStart(2, '0')}
          </div>

          <div class="stat-grid-2">
            <div class="stat-cell">
              <span class="stat-cell-label">PLAYERS</span>
              <span class="stat-cell-val" id="lobbyPlayerCount" data-testid="tourney-player-count">
                ${tournament.participants.length} / ${tournament.maxPlayers}
              </span>
            </div>
            <div class="stat-cell">
              <span class="stat-cell-label">LIVE PRIZE POOL</span>
              <span class="stat-cell-val" id="lobbyPoolVal" style="color:#FFB800;" data-testid="tourney-live-pool">
                ${tournament.prizePool} $CLICK
              </span>
            </div>
          </div>

          <div class="games-strip" aria-label="Game Sequence">
            ${tournament.games
              .map((gid, i) => {
                const g = TOURNAMENT_GAMES[gid];
                return `<span class="game-chip mono">${i + 1}. ${g ? g.shortName : gid}</span>`;
              })
              .join('')}
          </div>
        </section>

        <section class="px-card roster-panel" style="position:relative;">
          <div class="section-label">
            <span>LIVE PLAYERS (MIN ${tournament.minPlayers})</span>
            <span class="section-value">JOINING LIVE</span>
          </div>
          <div class="roster-grid" id="lobbyAvatarGrid" data-testid="tourney-avatar-grid"></div>
          <div class="reaction-float-layer" id="lobbyReactionsFloat" aria-hidden="true"></div>
        </section>

        <div class="reaction-bar" aria-label="Emoji Reactions">
          ${LOBBY_REACTIONS.map(
            (em) => `<button type="button" class="reaction-btn" data-emoji="${em}">${em}</button>`
          ).join('')}
        </div>

        <div class="lobby-actions-stack">
          <button
            type="button"
            class="px-btn px-btn--green px-btn--full"
            id="btnTourneyReady"
            data-testid="tourney-ready-btn"
          >
            ✅ I'M READY
          </button>

          ${
            isHost
              ? `
            <div class="host-controls-grid">
              <button type="button" class="px-btn px-btn--gold" id="btnHostStartNow" data-testid="host-start-now-btn">
                ▶ START NOW
              </button>
              <button type="button" class="px-btn px-btn--pink" id="btnHostCancel" data-testid="host-cancel-btn">
                ❌ CANCEL
              </button>
              <button type="button" class="px-btn" id="btnHostShare" data-testid="host-share-btn">
                🔗 SHARE
              </button>
              <button type="button" class="px-btn" id="btnHostSpectate" data-testid="host-spectate-btn">
                👀 SPECTATE
              </button>
            </div>
          `
              : `
            <button type="button" class="px-btn px-btn--full" id="btnHostShare" data-testid="guest-share-btn">
              🔗 SHARE INVITE
            </button>
          `
          }
        </div>

        <div class="host-rep-footer mono">
          ★ ${Number(tournament.hostReputation || 5.0).toFixed(1)} HOST REPUTATION · AUTO-REFUND IF &lt;${tournament.minPlayers}
        </div>
      `;

      renderRoster();

      container.querySelector('#btnTourneyLobbyBack').onclick = () => nav.go('tournaments');

      container.querySelector('#btnTourneyReady').onclick = () => {
        const current = TournamentManager.getTournament(tournament.id);
        const local = current?.participants.find((p) => p.isLocal);
        if (!local) {
          const joinRes = TournamentManager.joinTournament(tournament.id);
          if (!joinRes.ok) {
            showToast(
              joinRes.reason === 'insufficient_entry'
                ? `Need ${tournament.entryFee} $CLICK!`
                : 'Unable to join',
              'error'
            );
            return;
          }
          showToast(`Joined! -${tournament.entryFee} $CLICK`, 'success');
        } else {
          TournamentManager.toggleLocalReady(tournament.id);
        }
        TelegramBridge.haptic('light');
        renderRoster();
      };

      const shareBtn = container.querySelector('#btnHostShare');
      if (shareBtn) {
        shareBtn.onclick = () => openShareSheet(TournamentManager.getTournament(tournament.id) || tournament);
      }

      if (isHost) {
        container.querySelector('#btnHostStartNow').onclick = () => launchMatch(false);
        container.querySelector('#btnHostSpectate').onclick = () => launchMatch(true);
        container.querySelector('#btnHostCancel').onclick = () => {
          const res = TournamentManager.cancelTournament(tournament.id);
          TelegramBridge.haptic('warning');
          showToast(
            res.refunded > 0
              ? `Cancelled · 100% refund (+${res.refunded} $CLICK)`
              : 'Tournament cancelled',
            'gold'
          );
          nav.go('tournaments');
        };
      }

      container.querySelectorAll('.reaction-btn').forEach((btn) => {
        btn.onclick = () => {
          TelegramBridge.haptic('light');
          spawnReactionFloat(btn.dataset.emoji);
        };
      });

      const timerEl = container.querySelector('#tourneyCountdown');
      secondTimer = window.setInterval(() => {
        const fresh = TournamentManager.getTournament(tournament.id) || tournament;
        const tick = scheduler.tickSecond(fresh.participants.length);
        if (timerEl) {
          timerEl.textContent = `00:${String(tick.secondsLeft).padStart(2, '0')}`;
          timerEl.className = `tourney-countdown is-${tick.phase}`;
        }

        if (tick.action === 'start') {
          launchMatch(false);
        } else if (tick.action === 'cancel') {
          const res = TournamentManager.cancelTournament(tournament.id, 'Minimum players not met');
          showToast(
            `Not enough players (<${tournament.minPlayers}). 100% refund (+${res.refunded} $CLICK)!`,
            'gold'
          );
          nav.go('tournaments');
        }
      }, 1000);

      joinTimer = window.setInterval(() => {
        const fresh = TournamentManager.getTournament(tournament.id) || tournament;
        const joined = scheduler.stepMockJoins(
          500,
          fresh.participants.length,
          fresh.maxPlayers
        );
        if (joined) {
          TournamentManager.addParticipant(tournament.id, joined);
          renderRoster();
        }
      }, 500);
    },

    unmount() {
      leftLobby = true;
      if (secondTimer) clearInterval(secondTimer);
      if (joinTimer) clearInterval(joinTimer);
      secondTimer = null;
      joinTimer = null;
      scheduler?.stop();
    },
  };
}
