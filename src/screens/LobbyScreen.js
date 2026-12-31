/**
 * LobbyScreen.js — Full-screen immersive 16-bit Dormitory Hall waiting lobby
 * with real-time WebSocket multiplayer sync (positions, skins, animations,
 * live text chat & emotes), smart hybrid filler bots, collapsible mini chat
 * feed, and quick-profile popover for connected human players.
 */

import { PlayerSprite } from '../components/PixelAssets.js';
import { LOBBY_COUNTDOWN_SEC } from '../config/constants.js';
import { createDormitorySocket } from '../net/DormitorySocket.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createInteractiveLobbyWorld, getCountdownColorPhase } from '../ui/InteractiveLobbyWorld.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';

const SEASON_ENTRY_STARS = 5;
const MAX_CHAT_HISTORY = 16;

function renderSegmentedBar(filled, total = 10, colorMod = 'gold') {
  return Array.from({ length: total }, (_, i) => {
    const cls = i < filled ? `is-filled is-filled--${colorMod}` : '';
    return `<div class="pixel-progress-seg ${cls}"></div>`;
  }).join('');
}

function getSafeLocalProfile(worldState = null) {
  const cfg = Inventory.applyEquippedToCharacter(GameState.character);
  const num = Number(cfg.number) || 42;
  const code = cfg.numberCode || String(num).padStart(3, '0');
  return {
    name: String(GameState.playerName || `Player ${num}`).slice(0, 20),
    rank: Number(GameState.stats?.bestRank) || 50,
    wins: Number(GameState.stats?.seasonsWon) || 0,
    x: worldState?.x ?? 800,
    y: worldState?.y ?? 748,
    facing: worldState?.facing || 'down',
    state: worldState?.state || 'idle',
    config: {
      bodyColor: cfg.bodyColor || '#00B86B',
      skinTone: cfg.skinTone || '#F5C6A0',
      number: num,
      numberCode: code,
      hair: cfg.hair || 'short',
      hairColor: cfg.hairColor || '#1F2937',
      mask: cfg.mask || 'none',
      accessory: cfg.accessory || 'none',
      jacket: cfg.jacket || 'none',
      shoes: cfg.shoes || '#FFFFFF',
      plateStyle: cfg.plateStyle || 'plain',
    },
  };
}

export function LobbyScreen(container, nav) {
  let secondsLeft = LOBBY_COUNTDOWN_SEC;
  let intervalId = null;
  let readyLaunchTimerId = null;
  let tipHideTimerId = null;
  let launched = false;
  let isReadyLocked = false;
  let lobbyWorld = null;
  let dormSocket = null;
  let playerCount = 0;
  let chatFeedOpen = false;
  let selectedPeer = null;
  let globalKeyHandler = null;
  const chatMessages = [];

  const launchArena = () => {
    if (launched) return;
    const roundSpec = GameState.getCurrentRoundSpec();

    if (!GameState.season.entryPaid) {
      GameState.season.entryPaid = true;
    }

    launched = true;
    if (intervalId) clearInterval(intervalId);
    if (readyLaunchTimerId) clearTimeout(readyLaunchTimerId);
    if (tipHideTimerId) clearTimeout(tipHideTimerId);
    dormSocket?.destroy();
    dormSocket = null;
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
      playerCount = Math.max(22, Math.min(500, GameState.season.playersRemaining));
      const prizePool = Number(GameState.season.prizePool) || 0;
      const needsFee = !GameState.season.entryPaid;
      const nextGameName = String(roundSpec.name || 'RED LIGHT, GREEN LIGHT').toUpperCase();
      const roundLabel = String(roundSpec.subtitle || `ROUND ${roundSpec.round || 1}`).toUpperCase();

      container.innerHTML = `
        <div class="dorm-screen">
          <canvas id="lobbyWorldCanvas" class="pixelated dorm-canvas" aria-label="Dormitory Waiting Hall"></canvas>

          <div class="dorm-hud">
            <!-- Top-Left: Home + Player Count -->
            <div class="dorm-corner dorm-corner--tl">
              <button type="button" class="px-btn topbar-back dorm-btn" id="btnLobbyBack">
                ${renderPixelIcon('back', '#FFFFFF', 14)}
                <span>HOME</span>
              </button>
              <span class="mono dorm-badge dorm-badge--cyan" id="lobbyPlayersBadge">
                ${renderPixelIcon('profile', '#00E5FF', 11)}
                <span>${playerCount}/500</span>
              </span>
            </div>

            <!-- Top-Center: Next Game & Countdown Timer -->
            <div class="dorm-corner dorm-corner--tc">
              <div class="dorm-next-card">
                <div class="dorm-next-meta">
                  <span class="lobby-round-badge">${roundLabel}</span>
                  <span class="dorm-next-title">${nextGameName}</span>
                  <div class="pixel-progress dorm-seg-bar" id="lobbySegBar" aria-hidden="true">
                    ${renderSegmentedBar(Math.round((secondsLeft / LOBBY_COUNTDOWN_SEC) * 10), 10, 'green')}
                  </div>
                </div>
                <div class="lobby-timer-box dorm-timer-box is-green" id="lobbyTimerBox">
                  <span class="lobby-timer-caption">START</span>
                  <span class="mono lobby-timer-value" id="lobbyCountdown" data-testid="lobby-countdown">
                    00:${String(secondsLeft).padStart(2, '0')}
                  </span>
                </div>
              </div>
            </div>

            <!-- Top-Right: $CLICK Balance -->
            <div class="dorm-corner dorm-corner--tr">
              <div class="dorm-balance-badge">
                ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
              </div>
            </div>

            <!-- Transient Station Tip / NPC Chat Banner -->
            <div class="lobby-tip-bar dorm-tip-bar" id="lobbyTipBar" role="status" aria-live="polite" hidden>
              <span class="lobby-tip-tag" id="lobbyTipTag">INTEL</span>
              <span class="lobby-tip-text" id="lobbyTipText"></span>
            </div>

            <!-- Quick-Profile Card for Clicked Real Players -->
            <div class="dorm-profile-card" id="dormProfileCard" hidden role="dialog" aria-label="Player Profile">
              <button type="button" class="dorm-profile-close" id="btnDormProfileClose" aria-label="Close">×</button>
              <div class="dorm-profile-sprite" id="dormProfileSprite"></div>
              <div class="dorm-profile-info">
                <div class="dorm-profile-head">
                  <span class="mono dorm-profile-num" id="dormProfileNum">#042</span>
                  <span class="dorm-profile-name" id="dormProfileName">Player</span>
                </div>
                <div class="mono dorm-profile-stats">
                  <span id="dormProfileRank">RANK #50</span>
                  <span id="dormProfileWins">WINS 0</span>
                </div>
                <button type="button" class="px-btn px-btn--green dorm-profile-wave" id="btnDormProfileWave">
                  ${renderPixelIcon('ready', '#FFFFFF', 12)}
                  <span>WAVE</span>
                </button>
              </div>
            </div>

            <!-- Bottom-Left: Collapsible Mini Chat Feed + Retro Chat Input Bar + Virtual Joystick -->
            <div class="dorm-corner dorm-corner--bl dorm-corner--bl-chat">
              <div class="dorm-chat-wrap">
                <div class="dorm-chat-feed" id="dormChatFeed" hidden aria-live="polite"></div>
                <form class="dorm-chat-bar" id="dormChatForm" autocomplete="off">
                  <button type="button" class="dorm-chat-toggle" id="btnDormChatToggle" title="Toggle chat feed" aria-label="Toggle chat feed">
                    <span>CHAT</span>
                  </button>
                  <input
                    type="text"
                    id="dormChatInput"
                    class="dorm-chat-input mono"
                    maxlength="100"
                    placeholder="Enter to chat..."
                    aria-label="Chat message"
                  />
                  <button type="submit" class="dorm-chat-send" aria-label="Send message">SEND</button>
                </form>
              </div>
              <div class="dorm-joy-row">
                <div class="joystick-pad dorm-joystick" id="lobbyJoyPad" aria-label="Move in Dormitory">
                  <div class="joystick-knob" id="lobbyJoyKnob"></div>
                </div>
                <span class="mono dorm-move-hint">WASD · TAP · ENTER</span>
              </div>
            </div>

            <!-- Bottom-Center: Interactive prompt + READY button -->
            <div class="dorm-corner dorm-corner--bc">
              <button type="button" class="px-btn lobby-interact-btn dorm-interact-btn" id="btnLobbyInteract" hidden>
                ${renderPixelIcon('bolt', '#00E5FF', 12)}
                <span id="lobbyInteractLabel">[E] INTEL</span>
              </button>
              <button
                type="button"
                class="px-btn px-btn--green lobby-ready-btn dorm-ready-btn"
                id="btnLobbyReady"
                data-testid="lobby-ready-btn"
              >
                ${renderPixelIcon('ready', '#FFFFFF', 16)}
                <span id="lobbyReadyLabel">READY ${needsFee ? `(-${SEASON_ENTRY_STARS} STARS)` : '(ADVANCE)'}</span>
              </button>
            </div>

            <!-- Bottom-Right: Emote triggers synced across multiplayer room -->
            <div class="dorm-corner dorm-corner--br">
              <div class="dorm-emote-row">
                <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--wave dorm-emote-btn" id="btnLobbyWait" aria-label="Wave Emote">
                  ${renderPixelIcon('ready', '#00B86B', 14)}
                  <span>WAVE</span>
                </button>
                <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--taunt dorm-emote-btn" id="btnLobbyTaunt" aria-label="Taunt Emote">
                  ${renderPixelIcon('sparkle', '#FFB800', 14)}
                  <span>TAUNT</span>
                </button>
                <button type="button" class="px-btn emote-trigger-btn emote-trigger-btn--gg dorm-emote-btn" id="btnLobbyGg" aria-label="GG Emote">
                  ${renderPixelIcon('thumbsup', '#3F8EFF', 14)}
                  <span>GG</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      const canvas = container.querySelector('#lobbyWorldCanvas');
      const padEl = container.querySelector('#lobbyJoyPad');
      const knobEl = container.querySelector('#lobbyJoyKnob');
      const tipBarEl = container.querySelector('#lobbyTipBar');
      const tipTagEl = container.querySelector('#lobbyTipTag');
      const tipTextEl = container.querySelector('#lobbyTipText');
      const interactBtnEl = container.querySelector('#btnLobbyInteract');
      const interactLabelEl = container.querySelector('#lobbyInteractLabel');
      const chatFeedEl = container.querySelector('#dormChatFeed');
      const chatFormEl = container.querySelector('#dormChatForm');
      const chatInputEl = container.querySelector('#dormChatInput');
      const chatToggleEl = container.querySelector('#btnDormChatToggle');
      const profileCardEl = container.querySelector('#dormProfileCard');
      const profileSpriteEl = container.querySelector('#dormProfileSprite');
      const profileNumEl = container.querySelector('#dormProfileNum');
      const profileNameEl = container.querySelector('#dormProfileName');
      const profileRankEl = container.querySelector('#dormProfileRank');
      const profileWinsEl = container.querySelector('#dormProfileWins');
      const profileWaveBtn = container.querySelector('#btnDormProfileWave');
      const profileCloseBtn = container.querySelector('#btnDormProfileClose');

      const renderChatFeed = () => {
        if (!chatFeedEl) return;
        chatFeedEl.replaceChildren();
        for (const msg of chatMessages) {
          const row = document.createElement('div');
          row.className = 'dorm-chat-row';
          const tag = document.createElement('span');
          tag.className = 'dorm-chat-tag mono';
          tag.textContent = `#${msg.numberCode || '042'} ${msg.playerName || 'Player'}:`;
          const txt = document.createElement('span');
          txt.className = 'dorm-chat-text';
          txt.textContent = String(msg.text || '');
          row.appendChild(tag);
          row.appendChild(txt);
          chatFeedEl.appendChild(row);
        }
        chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
      };

      const appendChatMessage = (msg) => {
        if (!msg || !msg.text) return;
        chatMessages.push({
          playerId: msg.playerId || 'local',
          playerName: String(msg.playerName || 'Player').slice(0, 20),
          numberCode: String(msg.numberCode || '042').slice(0, 3),
          text: String(msg.text).slice(0, 100),
          ts: msg.ts || Date.now(),
        });
        if (chatMessages.length > MAX_CHAT_HISTORY) {
          chatMessages.splice(0, chatMessages.length - MAX_CHAT_HISTORY);
        }
        renderChatFeed();
        if (!chatFeedOpen && chatFeedEl) {
          chatFeedOpen = true;
          chatFeedEl.hidden = false;
        }
      };

      const openProfileCard = (peer) => {
        if (!profileCardEl || !peer) return;
        selectedPeer = peer;
        const cfg = peer.config || {};
        const numCode = cfg.numberCode || String(cfg.number || 42).padStart(3, '0');
        if (profileSpriteEl) {
          profileSpriteEl.innerHTML = PlayerSprite({
            size: 64,
            tracksuitColor: cfg.bodyColor || '#00B86B',
            skinTone: cfg.skinTone || '#F5C6A0',
            playerNumber: cfg.number || 42,
            numberCode: numCode,
            hairStyle: cfg.hair || 'short',
            hairColor: cfg.hairColor || '#1F2937',
            mask: cfg.mask || 'none',
            accessory: cfg.accessory || 'none',
            jacket: cfg.jacket || 'none',
            shoes: cfg.shoes || '#FFFFFF',
            state: 'idle',
          });
        }
        if (profileNumEl) profileNumEl.textContent = `#${numCode}`;
        if (profileNameEl) profileNameEl.textContent = String(peer.name || 'Player').slice(0, 20);
        if (profileRankEl) profileRankEl.textContent = `RANK #${Number(peer.rank) || 50}`;
        if (profileWinsEl) profileWinsEl.textContent = `WINS ${Number(peer.wins) || 0}`;
        profileCardEl.hidden = false;
      };

      if (profileCloseBtn) {
        profileCloseBtn.onclick = () => {
          selectedPeer = null;
          if (profileCardEl) profileCardEl.hidden = true;
        };
      }
      if (profileWaveBtn) {
        profileWaveBtn.onclick = () => {
          if (selectedPeer && lobbyWorld) {
            lobbyWorld.faceAndWaveAt(selectedPeer.x, selectedPeer.y);
            dormSocket?.sendEmote('emote_waiting');
            TelegramBridge.haptic('light');
          }
          if (profileCardEl) profileCardEl.hidden = true;
        };
      }

      const showTipBanner = ({ label, tip, color }) => {
        if (!tipBarEl || !tipTextEl) return;
        if (tipTagEl) {
          tipTagEl.textContent = label || 'INTEL';
          tipTagEl.style.background = color || '#00E5FF';
        }
        tipBarEl.style.borderColor = color || '#00E5FF';
        tipTextEl.textContent = tip;
        tipBarEl.hidden = false;
        TelegramBridge.haptic('light');
        if (tipHideTimerId) clearTimeout(tipHideTimerId);
        tipHideTimerId = window.setTimeout(() => {
          if (tipBarEl) tipBarEl.hidden = true;
        }, 4600);
      };

      lobbyWorld = createInteractiveLobbyWorld({
        canvas,
        joystickPadEl: padEl,
        joystickKnobEl: knobEl,
        title: roundSpec.name,
        subtitle: roundSpec.subtitle,
        gameId: roundSpec.id || roundSpec.gameId || roundSpec.type || '',
        maxPlayers: 500,
        totalCountdownSec: LOBBY_COUNTDOWN_SEC,
        expandToContainer: true,
        showHeaderSign: false,
        dormitoryMode: true,
        npcCount: 22,
        prizePool,
        onInteractTip: showTipBanner,
        onSelectPlayer: openProfileCard,
        onLocalMove: (move) => {
          dormSocket?.sendMove(move.x, move.y, move.facing, move.state, move.immediate);
        },
        onNearbyStationChange: (station) => {
          if (!interactBtnEl || !interactLabelEl) return;
          if (station) {
            interactLabelEl.textContent = `[E] ${station.label}`;
            interactBtnEl.style.boxShadow = `inset 0 0 0 2px ${station.color}, 0 3px 0 #000000`;
            interactBtnEl.hidden = false;
          } else {
            interactBtnEl.hidden = true;
          }
        },
      });
      lobbyWorld.setCountdown(secondsLeft, playerCount);

      // Connect real-time authoritative WebSocket lobby room
      dormSocket = createDormitorySocket({
        roomId: 'main_dorm',
        getLocalProfile: () => getSafeLocalProfile(lobbyWorld?.getLocalState()),
        onRoomState: (msg) => {
          const selfId = msg.selfId;
          if (Array.isArray(msg.players)) {
            for (const p of msg.players) {
              if (!p || p.id === selfId) continue;
              lobbyWorld?.upsertRemoteHuman(p);
            }
          }
          if (Array.isArray(msg.chatHistory)) {
            chatMessages.length = 0;
            for (const m of msg.chatHistory.slice(-MAX_CHAT_HISTORY)) {
              chatMessages.push({
                playerId: m.playerId,
                playerName: m.playerName,
                numberCode: m.numberCode,
                text: m.text,
                ts: m.ts,
              });
            }
            renderChatFeed();
          }
        },
        onPlayerJoined: (player) => {
          if (!player || player.id === dormSocket?.getSelfId()) return;
          lobbyWorld?.upsertRemoteHuman(player);
        },
        onPlayerMoved: (move) => {
          if (!move || move.id === dormSocket?.getSelfId()) return;
          lobbyWorld?.moveRemoteHuman(move);
        },
        onPlayerUpdated: (player) => {
          if (!player || player.id === dormSocket?.getSelfId()) return;
          lobbyWorld?.upsertRemoteHuman(player);
        },
        onPlayerLeft: (id) => {
          if (!id) return;
          lobbyWorld?.removeRemoteHuman(id);
          if (selectedPeer && selectedPeer.id === id && profileCardEl) {
            profileCardEl.hidden = true;
            selectedPeer = null;
          }
        },
        onPlayerEmote: ({ id, slot }) => {
          if (!id || id === dormSocket?.getSelfId()) return;
          lobbyWorld?.showRemoteHumanEmote(id, slot);
        },
        onChatMessage: (message) => {
          if (!message) return;
          const isSelf = message.playerId === dormSocket?.getSelfId();
          lobbyWorld?.showChatBubble(message.playerId, message.text, isSelf);
          appendChatMessage(message);
        },
      });

      // Chat input bar handlers & keyboard lock
      if (chatToggleEl && chatFeedEl) {
        chatToggleEl.onclick = () => {
          chatFeedOpen = !chatFeedOpen;
          chatFeedEl.hidden = !chatFeedOpen;
        };
      }
      if (chatInputEl) {
        chatInputEl.addEventListener('focus', () => {
          lobbyWorld?.setInputLocked(true);
        });
        chatInputEl.addEventListener('blur', () => {
          lobbyWorld?.setInputLocked(false);
        });
      }
      if (chatFormEl && chatInputEl) {
        chatFormEl.addEventListener('submit', (e) => {
          e.preventDefault();
          const text = chatInputEl.value.trim().slice(0, 100);
          chatInputEl.value = '';
          if (text) {
            const sentOverWs = dormSocket?.sendChat(text);
            if (!sentOverWs) {
              // Offline fallback: still display locally for immediate feedback
              const localProf = getSafeLocalProfile();
              lobbyWorld?.showChatBubble('local', text, true);
              appendChatMessage({
                playerId: 'local',
                playerName: localProf.name,
                numberCode: localProf.config.numberCode,
                text,
                ts: Date.now(),
              });
            }
            TelegramBridge.haptic('light');
          }
          chatInputEl.blur();
        });
      }

      globalKeyHandler = (e) => {
        if (e.key === 'Enter' && chatInputEl && document.activeElement !== chatInputEl) {
          const activeTag = String(document.activeElement?.tagName || '').toLowerCase();
          if (activeTag !== 'button' && activeTag !== 'input' && activeTag !== 'textarea') {
            e.preventDefault();
            chatInputEl.focus();
          }
        } else if (e.key === 'Escape' && chatInputEl && document.activeElement === chatInputEl) {
          chatInputEl.blur();
        }
      };
      window.addEventListener('keydown', globalKeyHandler);

      if (interactBtnEl) {
        interactBtnEl.onclick = () => {
          lobbyWorld?.interactNearby();
        };
      }
      if (tipBarEl) {
        tipBarEl.onclick = () => {
          tipBarEl.hidden = true;
        };
      }

      const pulseEmoteBtn = (btn) => {
        if (!btn) return;
        btn.classList.remove('is-triggered');
        void btn.offsetWidth;
        btn.classList.add('is-triggered');
      };

      const btnWait = container.querySelector('#btnLobbyWait');
      const btnTaunt = container.querySelector('#btnLobbyTaunt');
      const btnGg = container.querySelector('#btnLobbyGg');

      btnWait.onclick = () => {
        lobbyWorld.triggerEmote('emote_waiting', 'emote_wait_wave');
        dormSocket?.sendEmote('emote_waiting');
        pulseEmoteBtn(btnWait);
        TelegramBridge.haptic('light');
      };
      btnTaunt.onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_taunt', 'emote_taunt_point');
        if (res.ok) {
          dormSocket?.sendEmote('emote_taunt');
          pulseEmoteBtn(btnTaunt);
          TelegramBridge.haptic('light');
        }
      };
      btnGg.onclick = () => {
        const res = lobbyWorld.triggerEmote('emote_gg', 'emote_gg_basic');
        if (res.ok) {
          dormSocket?.sendEmote('emote_gg');
          pulseEmoteBtn(btnGg);
          TelegramBridge.haptic('light');
        }
      };
      container.querySelector('#btnLobbyBack').onclick = () => nav.go('home');

      const readyBtn = container.querySelector('#btnLobbyReady');
      readyBtn.onclick = () => {
        if (launched || isReadyLocked) return;
        isReadyLocked = true;
        readyBtn.disabled = true;
        readyBtn.classList.add('is-waiting');
        readyBtn.innerHTML = `
          ${renderPixelIcon('clock', '#FFB800', 16)}
          <span id="lobbyReadyLabel">WAITING FOR PLAYERS...</span>
        `;
        TelegramBridge.haptic('medium');
        secondsLeft = Math.min(secondsLeft, 2);
        lobbyWorld?.setCountdown(secondsLeft, playerCount);
        const timerElNow = container.querySelector('#lobbyCountdown');
        if (timerElNow) {
          timerElNow.textContent = `00:${String(secondsLeft).padStart(2, '0')}`;
        }
        readyLaunchTimerId = window.setTimeout(() => {
          launchArena();
        }, 1250);
      };

      const timerEl = container.querySelector('#lobbyCountdown');
      const timerBoxEl = container.querySelector('#lobbyTimerBox');
      const segEl = container.querySelector('#lobbySegBar');

      intervalId = window.setInterval(() => {
        secondsLeft = Math.max(0, secondsLeft - 1);
        lobbyWorld?.setCountdown(secondsLeft, playerCount);
        lobbyWorld?.setPrizePool(Number(GameState.season.prizePool) || 0);
        const { phase } = getCountdownColorPhase(secondsLeft, LOBBY_COUNTDOWN_SEC);
        if (timerEl) {
          timerEl.textContent = `00:${String(secondsLeft).padStart(2, '0')}`;
        }
        if (timerBoxEl) {
          timerBoxEl.classList.toggle('is-green', phase === 'green');
          timerBoxEl.classList.toggle('is-yellow', phase === 'yellow');
          timerBoxEl.classList.toggle('is-red', phase === 'red');
        }
        if (segEl) {
          const filled = Math.ceil((secondsLeft / LOBBY_COUNTDOWN_SEC) * 10);
          const color = phase === 'red' ? 'pink' : phase === 'yellow' ? 'gold' : 'green';
          segEl.innerHTML = renderSegmentedBar(filled, 10, color);
        }
        if (secondsLeft <= 0) {
          launchArena();
        }
      }, 1000);
    },

    unmount() {
      launched = true;
      if (globalKeyHandler) {
        window.removeEventListener('keydown', globalKeyHandler);
        globalKeyHandler = null;
      }
      dormSocket?.destroy();
      dormSocket = null;
      lobbyWorld?.destroy();
      lobbyWorld = null;
      if (intervalId) clearInterval(intervalId);
      if (readyLaunchTimerId) clearTimeout(readyLaunchTimerId);
      if (tipHideTimerId) clearTimeout(tipHideTimerId);
      intervalId = null;
      readyLaunchTimerId = null;
      tipHideTimerId = null;
    },
  };
}
