/**
 * LobbyScreen.js — Interactive Arena waiting lobby with live pixel lobby room,
 * free player movement (joystick + WASD/Arrows), live spawning bots, real pixel
 * emotes (Waiting loop + Taunt/GG with 5s cooldown), countdown sign, and [READY].
 */

import { LOBBY_COUNTDOWN_SEC } from '../config/constants.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createInteractiveLobbyWorld, getCountdownColorPhase } from '../ui/InteractiveLobbyWorld.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

const SEASON_ENTRY_STARS = 5;

function renderSegmentedBar(filled, total = 12, colorMod = 'gold') {
  return Array.from({ length: total }, (_, i) => {
    const cls = i < filled ? `is-filled is-filled--${colorMod}` : '';
    return `<div class="pixel-progress-seg ${cls}"></div>`;
  }).join('');
}

export function LobbyScreen(container, nav) {
  let secondsLeft = LOBBY_COUNTDOWN_SEC;
  let intervalId = null;
  let joinTimerId = null;
  let launched = false;
  let lobbyWorld = null;
  let playerCount = 0;

  const launchArena = () => {
    if (launched) return;
    const roundSpec = GameState.getCurrentRoundSpec();

    if (!GameState.season.entryPaid) {
      GameState.season.entryPaid = true;
    }

    launched = true;
    if (intervalId) clearInterval(intervalId);
    if (joinTimerId) clearInterval(joinTimerId);
    TelegramBridge.haptic('success');

    if (lobbyWorld) {
      lobbyWorld.playExitTransition(() => nav.go('arena', { roundSpec }));
    } else {
      nav.go('arena', { roundSpec });
    }
  };

  return {
    mount() {
      const roundSpec = GameState.getCurrentRoundSpec();
      playerCount = Math.max(12, Math.min(500, GameState.season.playersRemaining));
      const prizePool = GameState.season.prizePool;
      const needsFee = !GameState.season.entryPaid;

      const initialSeeds = Array.from({ length: 7 }, (_, i) => ({
        id: `season_bot_${i}`,
        name: ['@PixelViper', '@NeonKoi', '@PinkOps', '@GoldDash', '@ZeroLag', '@Koi456', '@Dash99'][i],
      }));

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnLobbyBack">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">LOBBY</h2>
          ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
        </div>

        <section class="lobby-world-wrap">
          <canvas id="lobbyWorldCanvas" class="pixelated lobby-world-canvas"></canvas>
          <div class="lobby-world-hud">
            <span class="mono lobby-hud-chip" id="lobbyCountdown" data-testid="lobby-countdown">
              00:${String(secondsLeft).padStart(2, '0')}
            </span>
            <span class="mono lobby-hud-chip lobby-hud-chip--gold">
              ${renderPixelIcon('star', '#FFB800', 10)} ${prizePool}
            </span>
            <span class="mono lobby-hud-chip" id="lobbyPlayersBadge">
              ${playerCount}/500
            </span>
          </div>
          <div class="lobby-joystick-anchor">
            <div class="joystick-pad" id="lobbyJoyPad" aria-label="Move in Lobby">
              <div class="joystick-knob" id="lobbyJoyKnob"></div>
            </div>
          </div>
          <div class="lobby-emote-overlay">
            <button type="button" class="px-btn emote-trigger-btn" id="btnLobbyWait" aria-label="Wait Emote">
              ${renderPixelIcon('ready', '#00B86B', 14)}
              <span>WAVE</span>
            </button>
            <button type="button" class="px-btn emote-trigger-btn" id="btnLobbyTaunt" aria-label="Taunt Emote">
              ${renderPixelIcon('sparkle', '#FFB800', 14)}
              <span>TAUNT</span>
            </button>
            <button type="button" class="px-btn emote-trigger-btn" id="btnLobbyGg" aria-label="GG Emote">
              ${renderPixelIcon('thumbsup', '#3F8EFF', 14)}
              <span>GG</span>
            </button>
          </div>
        </section>

        <div class="pixel-progress" id="lobbySegBar" aria-hidden="true" style="margin-top:4px;">
          ${renderSegmentedBar(Math.round((secondsLeft / LOBBY_COUNTDOWN_SEC) * 12), 12, 'green')}
        </div>

        <button
          type="button"
          class="px-btn px-btn--green px-btn--full"
          id="btnLobbyReady"
          data-testid="lobby-ready-btn"
        >
          ${renderPixelIcon('ready', '#FFFFFF', 16)}
          <span>READY ${needsFee ? `(-${SEASON_ENTRY_STARS} STARS)` : '(ADVANCE)'}</span>
        </button>
      `;

      const canvas = container.querySelector('#lobbyWorldCanvas');
      const padEl = container.querySelector('#lobbyJoyPad');
      const knobEl = container.querySelector('#lobbyJoyKnob');

      lobbyWorld = createInteractiveLobbyWorld({
        canvas,
        joystickPadEl: padEl,
        joystickKnobEl: knobEl,
        title: roundSpec.name,
        subtitle: roundSpec.subtitle,
        maxPlayers: 500,
        totalCountdownSec: LOBBY_COUNTDOWN_SEC,
        initialActors: initialSeeds,
      });
      lobbyWorld.setCountdown(secondsLeft, playerCount);

      container.querySelector('#btnLobbyWait').onclick = () => {
        lobbyWorld.triggerEmote('emote_waiting', 'emote_wait_wave');
        TelegramBridge.haptic('light');
      };
      container.querySelector('#btnLobbyTaunt').onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_taunt', 'emote_taunt_point');
        if (res.ok) TelegramBridge.haptic('light');
      };
      container.querySelector('#btnLobbyGg').onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_gg', 'emote_gg_basic');
        if (res.ok) TelegramBridge.haptic('light');
      };
      container.querySelector('#btnLobbyBack').onclick = () => nav.go('home');
      container.querySelector('#btnLobbyReady').onclick = launchArena;

      const timerEl = container.querySelector('#lobbyCountdown');
      const segEl = container.querySelector('#lobbySegBar');
      const badgeEl = container.querySelector('#lobbyPlayersBadge');

      intervalId = window.setInterval(() => {
        secondsLeft = Math.max(0, secondsLeft - 1);
        lobbyWorld?.setCountdown(secondsLeft, playerCount);
        const { phase } = getCountdownColorPhase(secondsLeft, LOBBY_COUNTDOWN_SEC);
        if (timerEl) {
          timerEl.textContent = `00:${String(secondsLeft).padStart(2, '0')}`;
        }
        if (segEl) {
          const filled = Math.ceil((secondsLeft / LOBBY_COUNTDOWN_SEC) * 12);
          const color = phase === 'red' ? 'pink' : phase === 'yellow' ? 'gold' : 'green';
          segEl.innerHTML = renderSegmentedBar(filled, 12, color);
        }
        if (secondsLeft <= 0) {
          launchArena();
        }
      }, 1000);

      // Periodic live join pop-ins
      const joinNames = ['@bob', '@ByteFox', '@VoltKid', '@RubyMask', '@HexAce', '@Ghost007'];
      let jIdx = 0;
      joinTimerId = window.setInterval(() => {
        if (launched || jIdx >= joinNames.length) return;
        const name = joinNames[jIdx++];
        playerCount = Math.min(500, playerCount + 1);
        lobbyWorld?.spawnParticipant({ id: `live_${jIdx}`, name, skipCount: true }, true);
        lobbyWorld?.setCountdown(secondsLeft, playerCount);
        if (badgeEl) badgeEl.textContent = `${playerCount}/500`;
      }, 2800);
    },

    unmount() {
      launched = true;
      lobbyWorld?.destroy();
      lobbyWorld = null;
      if (intervalId) clearInterval(intervalId);
      if (joinTimerId) clearInterval(joinTimerId);
      intervalId = null;
      joinTimerId = null;
    },
  };
}
