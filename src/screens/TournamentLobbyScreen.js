/**
 * TournamentLobbyScreen.js — Interactive Tournament Waiting Lobby embedding the
 * shared 600x800 pixel lobby room with live movement, live mock joins ("@bob joined"),
 * real pixel emotes (5s CD), green>yellow>red countdown, and host-only controls.
 */

import { TOURNAMENT_GAMES } from '../config/tournamentConstants.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { createTournamentScheduler } from '../tournament/TournamentScheduler.js';
import { getTierConfig } from '../tournament/TournamentTiers.js';
import { createInteractiveLobbyWorld } from '../ui/InteractiveLobbyWorld.js';
import { renderAdminBadge, renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { openShareSheet } from '../ui/ShareSheet.js';
import { showToast } from '../ui/Toast.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function TournamentLobbyScreen(container, nav, params = {}) {
  let secondTimer = null;
  let joinTimer = null;
  let scheduler = null;
  let lobbyWorld = null;
  let leftLobby = false;

  return {
    mount() {
      let tournament = TournamentManager.getTournament(params.tournamentId);
      if (!tournament) {
        showToast('TOURNAMENT NOT FOUND', 'error');
        nav.go('tournaments');
        return;
      }

      const isHost =
        tournament.hostedByLocal || tournament.hostName === GameState.playerName;
      const tier = getTierConfig(tournament.tier);
      const isPrivate = tournament.visibility === 'private';
      const isAdminOfficial = Boolean(tournament.isAdminOfficial);
      const totalCountdown = tournament.countdownSec || tier.countdownSec || 15;

      scheduler = createTournamentScheduler(tournament, {
        countdownSec: totalCountdown,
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
            showToast(`NEED ${tournament.entryFee} STARS`, 'error');
          } else {
            showToast('COULD NOT START', 'error');
          }
          return;
        }
        TelegramBridge.haptic('success');
        const goArena = () =>
          nav.go('arena', {
            roundSpec: startRes.roundSpec,
            tournamentId: tournament.id,
            spectating: spectate,
          });
        if (lobbyWorld) {
          lobbyWorld.playExitTransition(goArena);
        } else {
          goArena();
        }
      };

      const syncHud = () => {
        tournament = TournamentManager.getTournament(tournament.id) || tournament;
        const poolEl = container.querySelector('#lobbyPoolVal');
        const countEl = container.querySelector('#lobbyPlayerCount');
        const readyBtn = container.querySelector('#btnTourneyReady');

        if (poolEl) {
          poolEl.innerHTML = isAdminOfficial
            ? `OFFICIAL`
            : `${renderPixelIcon('star', '#FFB800', 10)} <span>${tournament.prizePool}</span>`;
        }
        if (countEl) {
          countEl.textContent = `${tournament.participants.length} / ${tournament.maxPlayers}`;
        }

        const localEntry = tournament.participants.find((p) => p.isLocal);
        if (readyBtn) {
          if (!localEntry) {
            const feeTxt = tournament.entryFee === 0 || isAdminOfficial ? 'FREE' : `-${tournament.entryFee}`;
            readyBtn.innerHTML = `${renderPixelIcon('ready', '#FFFFFF', 14)}<span>JOIN &amp; READY (${feeTxt})</span>`;
          } else if (localEntry.ready) {
            readyBtn.innerHTML = `${renderPixelIcon('check', '#FFFFFF', 14)}<span>READY (LOCKED IN)</span>`;
          } else {
            readyBtn.innerHTML = `${renderPixelIcon('ready', '#FFFFFF', 14)}<span>TAP TO READY UP</span>`;
          }
        }
        lobbyWorld?.setCountdown(scheduler.getSecondsLeft(), tournament.participants.length);
      };

      container.innerHTML = `
        <header class="lobby-unified-hud" aria-label="Tournament Lobby Status Bar">
          <div class="lobby-hud-left">
            <button type="button" class="px-btn topbar-back lobby-back-btn" id="btnTourneyLobbyBack">
              ${renderPixelIcon('back', '#FFFFFF', 14)}
              <span>HUB</span>
            </button>
            <div class="lobby-hud-title-group">
              <div class="lobby-round-row">
                <span class="tier-badge" style="color:${tier.badgeColor};box-shadow:inset 0 0 0 2px ${tier.badgeColor};background:#0B0E14;font-size:6px;padding:2px 5px;">
                  ${tier.rangeLabel || tier.name}
                </span>
                ${isAdminOfficial ? renderAdminBadge() : ''}
                ${isPrivate ? renderPixelSvgIcon('lock', '#FFB800', 12) : ''}
              </div>
              <div class="lobby-game-title">${escapeHtml(tournament.name)}</div>
              <div class="mono" style="font-size:7px;color:var(--text-muted);">
                ${tournament.games.map((gid) => TOURNAMENT_GAMES[gid]?.shortName || gid).join(' → ')} · MIN ${tournament.minPlayers}
              </div>
            </div>
          </div>

          <div class="lobby-hud-stats">
            <div class="lobby-timer-box is-green" id="tourneyTimerBox">
              <span class="lobby-timer-caption">START</span>
              <span class="mono lobby-timer-value" id="tourneyCountdown" data-testid="tourney-lobby-countdown">
                00:${String(scheduler.getSecondsLeft()).padStart(2, '0')}
              </span>
            </div>
            <span class="mono lobby-score-badge" id="lobbyPlayerCount" data-testid="tourney-player-count">
              ${tournament.participants.length} / ${tournament.maxPlayers}
            </span>
            <span class="mono lobby-score-badge lobby-score-badge--gold" id="lobbyPoolVal" data-testid="tourney-live-pool">
              ${isAdminOfficial ? 'OFFICIAL' : `${renderPixelIcon('star', '#FFB800', 10)} <span>${tournament.prizePool}</span>`}
            </span>
            <div class="lobby-hud-balance">
              ${renderCurrencyHeader(
                Economy.isAdmin(),
                Economy.getBalance()
              )}
            </div>
          </div>
        </header>

        <section class="lobby-world-wrap lobby-world-wrap--expanded">
          <canvas id="tourneyLobbyCanvas" class="pixelated lobby-world-canvas lobby-world-canvas--fill"></canvas>
          <div class="lobby-joystick-anchor">
            <div class="joystick-pad" id="tourneyJoyPad" aria-label="Move in Lobby">
              <div class="joystick-knob" id="tourneyJoyKnob"></div>
            </div>
          </div>
          <div class="lobby-emote-overlay">
            <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--wave" id="btnTLobbyWait">
              ${renderPixelIcon('ready', '#00B86B', 16)}
              <span>WAVE</span>
            </button>
            <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--taunt" id="btnTLobbyTaunt">
              ${renderPixelIcon('sparkle', '#FFB800', 16)}
              <span>TAUNT</span>
            </button>
            <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--gg" id="btnTLobbyGg">
              ${renderPixelIcon('thumbsup', '#3F8EFF', 16)}
              <span>GG</span>
            </button>
          </div>
        </section>

        <footer class="lobby-footer">
          <div class="lobby-footer-inner lobby-actions-stack">
            <button
              type="button"
              class="px-btn px-btn--green lobby-ready-btn"
              id="btnTourneyReady"
              data-testid="tourney-ready-btn"
            >
              ${renderPixelIcon('ready', '#FFFFFF', 14)}
              <span>I'M READY</span>
            </button>

            ${
              isHost
                ? `
              <div class="host-controls-grid">
                <button type="button" class="px-btn px-btn--gold" id="btnHostStartNow" data-testid="host-start-now-btn">
                  ${renderPixelIcon('play', '#0B0E14', 14)}
                  <span>START NOW</span>
                </button>
                <button type="button" class="px-btn px-btn--pink" id="btnHostCancel" data-testid="host-cancel-btn">
                  ${renderPixelIcon('cross', '#FFFFFF', 14)}
                  <span>CANCEL</span>
                </button>
                <button type="button" class="px-btn" id="btnHostShare" data-testid="host-share-btn">
                  ${renderPixelIcon('share', '#FFFFFF', 14)}
                  <span>SHARE</span>
                </button>
                <button type="button" class="px-btn" id="btnHostSpectate" data-testid="host-spectate-btn">
                  ${renderPixelIcon('eye', '#00E5FF', 14)}
                  <span>SPECTATE</span>
                </button>
              </div>
            `
                : `
              <button type="button" class="px-btn px-btn--full" id="btnHostShare" data-testid="guest-share-btn">
                ${renderPixelIcon('share', '#FFFFFF', 14)}
                <span>SHARE INVITE</span>
              </button>
            `
            }
          </div>
        </footer>
      `;

      const canvas = container.querySelector('#tourneyLobbyCanvas');
      const padEl = container.querySelector('#tourneyJoyPad');
      const knobEl = container.querySelector('#tourneyJoyKnob');

      lobbyWorld = createInteractiveLobbyWorld({
        canvas,
        joystickPadEl: padEl,
        joystickKnobEl: knobEl,
        title: tournament.name,
        subtitle: isAdminOfficial ? 'OFFICIAL' : tournament.visibility.toUpperCase(),
        gameId: tournament.games?.[0] || '',
        maxPlayers: tournament.maxPlayers,
        totalCountdownSec: totalCountdown,
        initialActors: tournament.participants,
        expandToContainer: true,
        showHeaderSign: false,
      });

      syncHud();

      container.querySelector('#btnTourneyLobbyBack').onclick = () => nav.go('tournaments');
      container.querySelector('#btnTLobbyWait').onclick = () => {
        lobbyWorld.triggerEmote('emote_waiting', 'emote_wait_wave');
        TelegramBridge.haptic('light');
      };
      container.querySelector('#btnTLobbyTaunt').onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_taunt', 'emote_taunt_point');
        if (res.ok) TelegramBridge.haptic('light');
      };
      container.querySelector('#btnTLobbyGg').onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_gg', 'emote_gg_basic');
        if (res.ok) TelegramBridge.haptic('light');
      };

      container.querySelector('#btnTourneyReady').onclick = () => {
        const current = TournamentManager.getTournament(tournament.id);
        const local = current?.participants.find((p) => p.isLocal);
        if (!local) {
          const joinRes = TournamentManager.joinTournament(tournament.id);
          if (!joinRes.ok) {
            showToast(
              joinRes.reason === 'insufficient_entry'
                ? `NEED ${tournament.entryFee} STARS`
                : 'UNABLE TO JOIN',
              'error'
            );
            return;
          }
          showToast(
            tournament.entryFee > 0 && !isAdminOfficial
              ? `JOINED (-${tournament.entryFee} STARS)`
              : 'JOINED',
            'success'
          );
        } else {
          TournamentManager.toggleLocalReady(tournament.id);
        }
        TelegramBridge.haptic('light');
        syncHud();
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
              ? `CANCELLED · +${res.refunded} STARS REFUNDED`
              : 'TOURNAMENT CANCELLED',
            'gold'
          );
          nav.go('tournaments');
        };
      }

      const timerEl = container.querySelector('#tourneyCountdown');
      const timerBoxEl = container.querySelector('#tourneyTimerBox');
      secondTimer = window.setInterval(() => {
        const fresh = TournamentManager.getTournament(tournament.id) || tournament;
        const tick = scheduler.tickSecond(fresh.participants.length);
        if (timerEl) {
          timerEl.textContent = `00:${String(tick.secondsLeft).padStart(2, '0')}`;
        }
        if (timerBoxEl) {
          timerBoxEl.className = `lobby-timer-box is-${tick.phase}`;
        }
        lobbyWorld?.setCountdown(tick.secondsLeft, fresh.participants.length);

        if (tick.action === 'start') {
          launchMatch(false);
        } else if (tick.action === 'cancel') {
          const res = TournamentManager.cancelTournament(tournament.id, 'Minimum players not met');
          showToast(`NOT ENOUGH PLAYERS · +${res.refunded} STARS REFUNDED`, 'gold');
          nav.go('tournaments');
        }
      }, 1000);

      joinTimer = window.setInterval(() => {
        const fresh = TournamentManager.getTournament(tournament.id) || tournament;
        const joined = scheduler.stepMockJoins(
          900,
          fresh.participants.length,
          fresh.maxPlayers
        );
        if (joined) {
          TournamentManager.addParticipant(tournament.id, joined);
          lobbyWorld?.spawnParticipant(joined, true);
          syncHud();
        }
      }, 900);
    },

    unmount() {
      leftLobby = true;
      lobbyWorld?.destroy();
      lobbyWorld = null;
      if (secondTimer) clearInterval(secondTimer);
      if (joinTimer) clearInterval(joinTimer);
      secondTimer = null;
      joinTimer = null;
      scheduler?.stop();
    },
  };
}
