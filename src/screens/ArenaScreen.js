/**
 * ArenaScreen.js — Ultra low-end optimized 2400x2400 top-down Canvas 2D arena:
 *   - DPR capped at 1 (no 2x/3x rendering on mobile WebViews)
 *   - Pre-rendered static arena background blitted once per frame
 *   - 80x80 offscreen minimap redrawn at tunables.minimapHz (3Hz LOW), blitted once
 *   - 80-particle pool (40 cap in LOW mode), zero GC in RAF loop
 *   - SpatialGrid viewport + 250px wake margin culling (-30% in LOW)
 *   - Dirty-checked HUD DOM mutations (zero unnecessary layout thrash)
 *   - Pixelated single-active Rhythm Sprint pop-in/disappear blocks
 *   - Disposes all offscreen canvases on unmount; preserves window.ServerBridge
 */

import {
  CAMERA_LERP,
  FINISH_Y,
  MAX_PARTICLES,
  MAX_PLAYERS,
  PLAYER_SIZE,
  PLAYER_WORLD_SCALE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants.js';
import {
  formatPlayerNumber,
  getScaledCharacterSprite,
  renderCharacterFast,
} from '../engine/CharacterEngine.js';
import {
  createClientSimulator,
  createInputBuffer,
  ensureServerBridge,
} from '../engine/ClientSimulator.js';
import {
  createAdaptiveQualityState,
  createCrowd,
  cullVisiblePlayersInto,
  stepAdaptiveQuality,
} from '../engine/CrowdSim.js';
import { createSpatialGrid } from '../engine/SpatialGrid.js';
import { getEmoteById } from '../data/emotes.js';
import { createEmotePlayer } from '../engine/EmotePlayer.js';
import { createParticlePool } from '../engine/ParticlePool.js';
import { GameRegistry } from '../games/GameRegistry.js';
import { getTunables } from '../state/AdminTunables.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { startEmotePreviewLoop } from '../ui/EmotePreview.js';
import { createJoystick } from '../ui/Joystick.js';
import { renderPixelIcon } from '../ui/PixelIcons.js';
import { openShareCardModal } from '../ui/ShareCard.js';
import { showToast } from '../ui/Toast.js';

function computeArenaRenderScale(cssW, cssH) {
  const byH = Math.floor(Math.max(240, cssH) / 260);
  const byW = Math.floor(Math.max(240, cssW) / 170);
  return Math.max(2, Math.min(4, Math.min(byH, byW)));
}

const MINIMAP_PX = 80;

const MOTIF_PATTERNS = {
  triangle: [
    '0001000',
    '0010100',
    '0100010',
    '0100010',
    '1000001',
    '1111111',
  ],
  circle: [
    '0011100',
    '0100010',
    '1000001',
    '1000001',
    '0100010',
    '0011100',
  ],
  square: [
    '1111111',
    '1000001',
    '1000001',
    '1000001',
    '1000001',
    '1111111',
  ],
};

function createFloorTileCanvas() {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const ctx = tile.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, 128, 128);

    // Subtle pixel dither patches for retro floor texture
    ctx.fillStyle = '#101520';
    for (let y = 0; y < 128; y += 16) {
      for (let x = 0; x < 128; x += 16) {
        if (((x / 16 + y / 16) & 1) === 0) {
          ctx.fillRect(x + 4, y + 4, 2, 2);
          ctx.fillRect(x + 10, y + 10, 2, 2);
        } else {
          ctx.fillRect(x + 10, y + 4, 2, 2);
          ctx.fillRect(x + 4, y + 10, 2, 2);
        }
      }
    }

    // 16px structural floor grid
    ctx.fillStyle = '#151B26';
    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 0, 1, 128);
    for (let y = 0; y < 128; y += 16) ctx.fillRect(0, y, 128, 1);

    // Tiny grid intersection pips
    ctx.fillStyle = '#1E2738';
    for (let y = 0; y < 128; y += 32) {
      for (let x = 0; x < 128; x += 32) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return tile;
}

function createFinishStripCanvas(worldW = WORLD_WIDTH) {
  const strip = document.createElement('canvas');
  strip.width = worldW;
  strip.height = 24;
  const ctx = strip.getContext('2d');
  if (ctx) {
    // 2px black border top/bottom
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, worldW, 2);
    ctx.fillRect(0, 22, worldW, 2);

    const sq = 20;
    for (let x = 0; x < worldW; x += sq) {
      const odd = ((x / sq) | 0) % 2 === 0;
      ctx.fillStyle = odd ? '#FFFFFF' : '#0B0E14';
      ctx.fillRect(x, 2, sq, 10);
      ctx.fillStyle = odd ? '#0B0E14' : '#FFFFFF';
      ctx.fillRect(x, 12, sq, 10);
    }

    // Pink corner pips on finish strip
    ctx.fillStyle = '#FF2D7A';
    ctx.fillRect(16, 0, 8, 24);
    ctx.fillRect(worldW - 24, 0, 8, 24);
  }
  return strip;
}

function createPinkGuardSpriteCanvas(shape = 'triangle') {
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  // Hood + outline
  ctx.fillStyle = '#000000';
  ctx.fillRect(2, 0, 8, 12);
  ctx.fillRect(1, 2, 10, 8);
  // Pink jumpsuit & hood
  ctx.fillStyle = '#FF2D7A';
  ctx.fillRect(3, 1, 6, 6);
  ctx.fillRect(2, 7, 8, 3);
  ctx.fillRect(3, 10, 2, 2);
  ctx.fillRect(7, 10, 2, 2);
  // Black mask visor
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(3, 2, 6, 4);
  // White visor glyph (△ / ○ / □)
  ctx.fillStyle = '#FFFFFF';
  if (shape === 'triangle') {
    ctx.fillRect(5, 3, 2, 1);
    ctx.fillRect(4, 4, 4, 1);
  } else if (shape === 'circle') {
    ctx.fillRect(5, 3, 2, 1);
    ctx.fillRect(4, 4, 1, 1);
    ctx.fillRect(7, 4, 1, 1);
    ctx.fillRect(5, 5, 2, 1);
  } else {
    ctx.fillRect(4, 3, 4, 1);
    ctx.fillRect(4, 4, 1, 1);
    ctx.fillRect(7, 4, 1, 1);
    ctx.fillRect(4, 5, 4, 1);
  }
  // Belt
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(2, 8, 8, 1);
  return c;
}

function drawArenaMotif(ctx, name, ox, oy, scale, color) {
  const pat = MOTIF_PATTERNS[name];
  if (!pat) return;
  ctx.fillStyle = color;
  for (let r = 0; r < pat.length; r++) {
    const row = pat[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '1') {
        ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
      }
    }
  }
}

function drawChunkyBrickWalls(ctx, worldW, worldH, camLeft, camTop, viewW, viewH) {
  const t = 16;
  const camRight = camLeft + viewW;
  const camBottom = camTop + viewH;

  const drawHWall = (y) => {
    if (camBottom < y - 2 || camTop > y + t + 2) return;
    const xStart = Math.max(0, Math.floor(camLeft / 32) * 32);
    const xEnd = Math.min(worldW, Math.ceil(camRight / 32) * 32 + 32);
    ctx.fillStyle = '#1A1F2C';
    ctx.fillRect(xStart, y, xEnd - xStart, t);
    ctx.fillStyle = '#2D3A54';
    ctx.fillRect(xStart, y + 2, xEnd - xStart, 2);
    // Staggered mortar lines
    ctx.fillStyle = '#000000';
    for (let x = xStart; x < xEnd; x += 32) {
      ctx.fillRect(x, y, 2, 8);
      ctx.fillRect(x + 16, y + 8, 2, 8);
    }
    ctx.fillRect(xStart, y + 7, xEnd - xStart, 2);
    ctx.fillRect(xStart, y, xEnd - xStart, 2);
    ctx.fillRect(xStart, y + t - 2, xEnd - xStart, 2);
  };

  const drawVWall = (x) => {
    if (camRight < x - 2 || camLeft > x + t + 2) return;
    const yStart = Math.max(0, Math.floor(camTop / 32) * 32);
    const yEnd = Math.min(worldH, Math.ceil(camBottom / 32) * 32 + 32);
    ctx.fillStyle = '#1A1F2C';
    ctx.fillRect(x, yStart, t, yEnd - yStart);
    ctx.fillStyle = '#2D3A54';
    ctx.fillRect(x + 2, yStart, 2, yEnd - yStart);
    ctx.fillStyle = '#000000';
    for (let y = yStart; y < yEnd; y += 32) {
      ctx.fillRect(x, y, t, 2);
      ctx.fillRect(x, y + 16, t, 2);
      ctx.fillRect(x + 7, y, 2, 16);
    }
    ctx.fillRect(x, yStart, 2, yEnd - yStart);
    ctx.fillRect(x + t - 2, yStart, 2, yEnd - yStart);
  };

  drawHWall(0);
  drawHWall(worldH - t);
  drawVWall(0);
  drawVWall(worldW - t);

  // Corner pips
  ctx.fillStyle = '#FF2D7A';
  ctx.fillRect(4, 4, 8, 8);
  ctx.fillRect(worldW - 12, 4, 8, 8);
  ctx.fillRect(4, worldH - 12, 8, 8);
  ctx.fillRect(worldW - 12, worldH - 12, 8, 8);
}

function drawLocalTriangleMarker(ctx, cx, topY, color) {
  // Crisp pixel downward triangle (▼) with 1px black outline — no box around sprite
  const x = cx | 0;
  const y = topY | 0;
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - 4, y - 6, 9, 2);
  ctx.fillRect(x - 3, y - 4, 7, 2);
  ctx.fillRect(x - 2, y - 2, 5, 2);
  ctx.fillRect(x - 1, y, 3, 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - 3, y - 5, 7, 1);
  ctx.fillRect(x - 2, y - 4, 5, 1);
  ctx.fillRect(x - 1, y - 3, 3, 2);
  ctx.fillRect(x, y - 1, 1, 1);
}

export function ArenaScreen(container, nav, params = {}) {
  let rafId = null;
  let joystickCtrl = null;
  let activeModule = null;
  let cleanupListeners = null;
  let victoryNavigateTimer = null;
  let stopDeathEmote = null;
  let offscreenToDispose = [];
  const emotePlayer = createEmotePlayer();

  return {
    mount() {
      const roundSpec = params.roundSpec || GameState.getCurrentRoundSpec();
      const activeTourney = TournamentManager.getActiveSession();
      const totalRoundsLabel = roundSpec.totalRounds || 6;
      const isSpectating = Boolean(params.spectating || activeTourney?.spectating);
      const gameModule = GameRegistry.get(roundSpec.gameId);
      if (!gameModule) {
        throw new Error(`Game module "${roundSpec.gameId}" not registered`);
      }
      activeModule = gameModule;

      const isRhythm = roundSpec.gameId === 'rhythm_sprint';
      const debugQuery =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('debug') === '1';

      container.innerHTML = `
        <div class="arena-screen" id="arenaRoot" data-testid="arena-root">
          <canvas id="arenaCanvas" class="arena-canvas pixelated" data-testid="arena-canvas"></canvas>
          <div id="arenaGlow" class="arena-glow arena-glow--green" aria-hidden="true"></div>
          <div id="arenaFlash" class="arena-flash" aria-hidden="true"></div>

          <div class="arena-hud">
            <div>
              <div class="hud-top">
                <div class="hud-col-left">
                  <div class="hud-box" data-testid="hud-alive">
                    ALIVE: <span id="hudAliveVal" style="color:var(--accent-green);">500</span>
                  </div>
                  <div class="hud-box" id="hudDistVal" style="font-size:10px;color:var(--text-muted);">
                    FINISH 148M
                  </div>
                </div>

                <div class="hud-center">
                  <div class="hud-timer">
                    <span id="hudTimerDot" class="hud-timer-pip"></span>
                    <span id="hudTimerVal">00:${String(roundSpec.durationSec).padStart(2, '0')}</span>
                  </div>
                  <div class="hud-round" data-testid="hud-round">
                    R${roundSpec.round}/${totalRoundsLabel} · ${roundSpec.gameId === 'red_light' ? 'RED LIGHT' : 'RHYTHM'}
                  </div>
                </div>

                <div class="hud-minimap-frame">
                  <canvas
                    id="minimapCanvas"
                    width="${MINIMAP_PX}"
                    height="${MINIMAP_PX}"
                    class="hud-minimap pixelated"
                    data-testid="arena-minimap"
                    aria-label="Arena Minimap"
                  ></canvas>
                </div>
              </div>

              <div class="hud-banner-wrap">
                <div class="hud-banner" id="hudBanner" data-testid="hud-banner">
                  ${isRhythm ? 'WATCH THE BEAT' : 'GREEN LIGHT - RUN!'}
                </div>
              </div>
            </div>

            <div class="hud-bottom">
              ${
                isRhythm
                  ? `
                <div class="rhythm-controls">
                  <div class="rhythm-zone" id="zoneRhythmLeft" data-testid="rhythm-left-zone">
                    <button type="button" class="rhythm-tap-btn" id="btnRhythmLeft" data-testid="rhythm-left-btn">
                      ${renderPixelIcon('arrowLeft', '#FFFFFF', 18)}
                      <span>LEFT</span>
                    </button>
                  </div>
                  <div class="rhythm-zone" id="zoneRhythmRight" data-testid="rhythm-right-zone">
                    <button type="button" class="rhythm-tap-btn rhythm-tap-btn--right is-right-cue" id="btnRhythmRight" data-testid="rhythm-right-btn">
                      <span>RIGHT</span>
                      ${renderPixelIcon('arrowRight', '#0B0E14', 18)}
                    </button>
                  </div>
                </div>
                ${
                  isSpectating
                    ? `<button type="button" class="px-btn px-btn--gold hud-btn-mini" id="btnFinishSpectate" data-testid="finish-spectate-btn" style="align-self:flex-end;">END SPECTATE</button>`
                    : ''
                }
              `
                  : `
                <div class="hud-controls-row">
                  <div class="hud-left-stack">
                    <div class="joystick-row">
                      <div class="joystick-pad" id="joyPad" data-testid="virtual-joystick" role="application" aria-label="Movement joystick">
                        <div class="joystick-ring"></div>
                        <div class="joystick-knob" id="joyKnob"></div>
                      </div>
                      <div class="hud-readout" id="hudInputReadout" data-testid="input-debug">
                        0.00, 0.00
                      </div>
                    </div>
                  </div>
                  <div class="hud-right-stack">
                    ${
                      isSpectating
                        ? `<button type="button" class="px-btn hud-btn-mini" id="btnSpecEmote" data-testid="spectator-emote-btn">${renderPixelIcon('sparkle', '#FFB800', 12)}<span>CHEER</span></button>
                           <button type="button" class="px-btn px-btn--gold hud-btn-mini" id="btnFinishSpectate" data-testid="finish-spectate-btn">END SPECTATE</button>`
                        : ''
                    }
                    ${
                      debugQuery
                        ? `<button type="button" class="px-btn px-btn--pink hud-btn-mini" id="btnSpeedHack" data-testid="speed-hack-btn">${renderPixelIcon('bolt', '#FFFFFF', 12)}<span>HACK</span></button>`
                        : ''
                    }
                    <button type="button" class="px-btn hud-btn-mini" id="btnHoldStill" data-testid="hold-still-btn">
                      HOLD STILL
                    </button>
                  </div>
                </div>
              `
              }
              <div class="hud-debug" id="hudDebug" data-testid="arena-debug">
                FPS: 60 · Vis: 150 · Alive: 500 · R${roundSpec.round} · Q: NORMAL
              </div>
            </div>
          </div>

          <div class="death-overlay" id="deathOverlay" data-testid="death-card-overlay" hidden>
            <div class="death-card">
              <div class="mono" style="font-size:9px;color:var(--text-muted);">
                PLAYER #${formatPlayerNumber(GameState.character.number)}
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                ${renderPixelIcon('skull', '#FF2D7A', 20, 'px-svg--pulse')}
                <h2 style="margin:0;font-family:var(--font-display);font-size:14px;color:var(--accent-pink);text-shadow:2px 2px 0 #000;">
                  ELIMINATED
                </h2>
              </div>
              <div class="pixel-avatar-frame pixel-avatar-frame--pink" style="width:112px;height:112px;">
                <canvas id="deathSpriteCanvas" class="pixelated" width="96" height="96"></canvas>
                <div class="pixel-pedestal" aria-hidden="true"></div>
              </div>
              <div class="pixel-panel" style="width:100%;font-family:var(--font-mono);font-size:9px;">
                <div id="deathStatsLine">ROUND ${roundSpec.round} · SURVIVED 0.0S</div>
                <div id="deathRankLine" style="color:var(--accent-gold);font-weight:700;margin-top:4px;">RANK #500 / 500</div>
                <div id="deathReasonLine" style="color:var(--accent-pink);margin-top:4px;">KILLED BY: RED LIGHT</div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;">
                <button type="button" class="px-btn px-btn--pink" id="btnDeathShare" data-testid="death-share-btn">
                  ${renderPixelIcon('camera', '#FFFFFF', 14)}
                  <span>SHARE</span>
                </button>
                <button type="button" class="px-btn px-btn--green" id="btnDeathContinue" data-testid="death-continue-btn">
                  ${renderPixelIcon('play', '#FFFFFF', 14)}
                  <span>NEXT</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      const canvas = container.querySelector('#arenaCanvas');
      const ctx = canvas.getContext('2d', { alpha: false });
      const minimapCanvas = container.querySelector('#minimapCanvas');
      const mctx = minimapCanvas.getContext('2d', { alpha: false });

      // AdminTunables snapshot for this arena run
      const tunables = getTunables();
      const worldW = Math.max(800, Number(tunables.worldSize) || WORLD_WIDTH);
      const worldH = Math.max(800, Number(tunables.worldSize) || WORLD_HEIGHT);
      const finishY = Math.max(120, Math.min(worldH - 200, Number(tunables.finishY) || FINISH_Y));
      const minimapNormalInterval = 1 / Math.max(1, Number(tunables.minimapHz) || 5);
      const minimapLowInterval = 1 / Math.max(1, Math.min(3, Number(tunables.minimapHz) || 5));

      // Pre-rendered offscreen buffers (disposed on unmount)
      const floorTile = createFloorTileCanvas();
      const finishStrip = createFinishStripCanvas(worldW);
      const guardTri = createPinkGuardSpriteCanvas('triangle');
      const guardCir = createPinkGuardSpriteCanvas('circle');
      const guardSq = createPinkGuardSpriteCanvas('square');
      const guardSprites = [guardTri, guardCir, guardSq];
      const minimapBuf = document.createElement('canvas');
      minimapBuf.width = MINIMAP_PX;
      minimapBuf.height = MINIMAP_PX;
      const mbctx = minimapBuf.getContext('2d', { alpha: false });
      offscreenToDispose = [floorTile, finishStrip, guardTri, guardCir, guardSq, minimapBuf];
      let floorPattern = null;

      const glowEl = container.querySelector('#arenaGlow');
      const flashEl = container.querySelector('#arenaFlash');
      const aliveEl = container.querySelector('#hudAliveVal');
      const distEl = container.querySelector('#hudDistVal');
      const timerDotEl = container.querySelector('#hudTimerDot');
      const timerValEl = container.querySelector('#hudTimerVal');
      const bannerEl = container.querySelector('#hudBanner');
      const debugEl = container.querySelector('#hudDebug');
      const inputReadoutEl = container.querySelector('#hudInputReadout');

      const zoneLeftEl = container.querySelector('#zoneRhythmLeft');
      const zoneRightEl = container.querySelector('#zoneRhythmRight');
      const btnLeftEl = container.querySelector('#btnRhythmLeft');
      const btnRightEl = container.querySelector('#btnRhythmRight');

      const deathOverlay = container.querySelector('#deathOverlay');
      const deathSpriteCanvas = container.querySelector('#deathSpriteCanvas');

      // Build Crowd + Arena Runtime State
      const defaultTotal = activeTourney
        ? Math.max(50, activeTourney.playersRemaining || 50)
        : GameState.season.playersRemaining || MAX_PLAYERS;
      const totalPlayers = Math.max(50, Math.min(MAX_PLAYERS, defaultTotal));
      const crowd = createCrowd(GameState.character, totalPlayers);
      const spatialGrid = createSpatialGrid(240, worldW, worldH);
      const particles = createParticlePool(MAX_PARTICLES);
      const simulator = createClientSimulator(tunables.playerSpeed);
      const inputBuffer = createInputBuffer(120);
      const aq = createAdaptiveQualityState();

      const arenaCtx = {
        roundSpec,
        tunables,
        camera: {
          x: crowd.localPlayer.x + PLAYER_SIZE / 2,
          y: crowd.localPlayer.y + PLAYER_SIZE / 2,
        },
        viewWorldW: 540,
        viewWorldH: 960,
        particles,
        simulator,
        qualityMode: 'NORMAL',
        rng: Math.random,
      };

      const bridge = ensureServerBridge({
        onSnapshot(snapshot) {
          if (snapshot?.players && Array.isArray(snapshot.players)) {
            for (let i = 0; i < snapshot.players.length; i++) {
              const sp = snapshot.players[i];
              const target = crowd.players.find((p) => p.id === sp.id);
              if (target) {
                target.x = sp.x;
                target.y = sp.y;
                if (typeof sp.alive === 'boolean') target.alive = sp.alive;
              }
            }
          }
        },
      });

      gameModule.init(arenaCtx, crowd, GameState);

      let joyX = 0;
      let joyY = 0;
      let holdStill = false;
      let pendingRhythmTap = null;
      let speedHackUntil = 0;
      const keysDown = new Set();

      if (!isRhythm) {
        const joyPad = container.querySelector('#joyPad');
        const joyKnob = container.querySelector('#joyKnob');
        joystickCtrl = createJoystick(joyPad, joyKnob, (dx, dy) => {
          joyX = dx;
          joyY = dy;
          if (inputReadoutEl) {
            inputReadoutEl.textContent = `${dx.toFixed(2)}, ${dy.toFixed(2)}`;
          }
        });

        const holdBtn = container.querySelector('#btnHoldStill');
        holdBtn.onclick = () => {
          holdStill = !holdStill;
          holdBtn.classList.toggle('px-btn--gold', holdStill);
          holdBtn.textContent = holdStill ? 'FROZEN' : 'HOLD STILL';
        };

        const hackBtn = container.querySelector('#btnSpeedHack');
        if (hackBtn) {
          hackBtn.onclick = () => {
            speedHackUntil = performance.now() + 500;
          };
        }
      } else {
        // Bind taps on the full zone (so tapping empty slot triggers wrong-tap penalty)
        const triggerLeft = (e) => {
          e.preventDefault();
          pendingRhythmTap = 'left';
        };
        const triggerRight = (e) => {
          e.preventDefault();
          pendingRhythmTap = 'right';
        };
        zoneLeftEl.onpointerdown = triggerLeft;
        zoneRightEl.onpointerdown = triggerRight;
      }

      const finishSpectateBtn = container.querySelector('#btnFinishSpectate');
      if (finishSpectateBtn) {
        finishSpectateBtn.onclick = () => {
          const outcome = TournamentManager.handleArenaRoundComplete({
            survived: true,
            rank: 1,
            survivorsCount: 10,
            survivedSeconds: 10,
          });
          if (outcome?.finished) {
            nav.go('tournament-result', {
              results: outcome.results,
              tournament: outcome.tournament,
            });
          } else if (outcome?.nextRoundSpec) {
            nav.go('arena', {
              roundSpec: outcome.nextRoundSpec,
              tournamentId: outcome.tournament.id,
              spectating: true,
            });
          } else {
            nav.go('tournaments');
          }
        };
      }

      const specEmoteBtn = container.querySelector('#btnSpecEmote');
      if (specEmoteBtn) {
        specEmoteBtn.onclick = () => {
          const em = getEmoteById(Inventory.getEquippedId('emote_spectator') || 'emote_spec_clap');
          if (!em) return;
          const res = emotePlayer.play('local', em, { isLocal: true, enforceCooldown: true });
          if (!res.ok && res.reason === 'cooldown') {
            showToast(`EMOTE CD ${Math.ceil(res.remainingMs / 1000)}S`, 'info');
            return;
          }
          TelegramBridge.haptic('light');
          showToast(`${em.name.toUpperCase()}!`, 'gold');
        };
      }

      const onKeyDown = (e) => {
        if (e.code === 'Space') {
          e.preventDefault();
          holdStill = true;
          return;
        }
        if (isRhythm) {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') pendingRhythmTap = 'left';
          else if (e.code === 'ArrowRight' || e.code === 'KeyD') pendingRhythmTap = 'right';
        }
        keysDown.add(e.code);
      };

      const onKeyUp = (e) => {
        if (e.code === 'Space') holdStill = false;
        keysDown.delete(e.code);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      cleanupListeners = () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };

      // Pre-allocated zero-GC scratch buffers
      const gridCandidates = [];
      const visiblePlayers = [];
      const sortByLayer = (a, b) => {
        if (a.isLocal !== b.isLocal) return a.isLocal ? 1 : -1;
        if (a.alive !== b.alive) return a.alive ? 1 : -1;
        return a.y - b.y;
      };

      let cssW = 360;
      let cssH = 640;
      let renderScale = 2;

      const resizeCanvas = () => {
        const rect = container.getBoundingClientRect();
        cssW = Math.max(300, Math.round(rect.width || 360));
        cssH = Math.max(480, Math.round(rect.height || 640));
        // ULTRA low-end: cap DPR at 1 (no 2x/3x rendering)
        const dpr = Math.min(window.devicePixelRatio || 1, 1);
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        renderScale = computeArenaRenderScale(cssW, cssH);
      };
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas);

      // Dirty-checked HUD state (update DOM ONLY when values actually change)
      let prevAlive = -1;
      let prevDistText = '';
      let prevTimerText = '';
      let prevBannerText = '';
      let prevBannerCls = '';
      let prevGlowCls = '';
      let prevDotColor = '';
      let prevDebugText = '';
      let prevCueSide = '__init__';

      let lastTime = performance.now();
      let fpsSampleAccum = 0;
      let fpsFrames = 0;
      let displayedFps = 60;
      let minimapAccum = minimapNormalInterval;
      let gridRebuildAccum = 0.25;
      let roundEndedHandled = false;
      victoryNavigateTimer = null;

      const triggerFlash = (type) => {
        if (!flashEl || !type) return;
        flashEl.classList.remove('is-green', 'is-red');
        flashEl.classList.add(type === 'green' ? 'is-green' : 'is-red');
        window.setTimeout(() => {
          flashEl.classList.remove('is-green', 'is-red');
        }, 140);
      };

      const triggerZoneFeedback = (side, type) => {
        const el = side === 'left' ? zoneLeftEl : zoneRightEl;
        if (!el) return;
        const cls = type === 'hit' ? 'is-hit-flash' : 'is-wrong-shake';
        el.classList.remove('is-hit-flash', 'is-wrong-shake');
        // Force animation restart only on tap events (never per-frame)
        void el.offsetWidth;
        el.classList.add(cls);
        window.setTimeout(() => {
          el.classList.remove(cls);
        }, type === 'hit' ? 140 : 250);
      };

      const redrawMinimapBuffer = (camLeft, camTop, viewW, viewH) => {
        if (!mbctx || !mctx) return;
        mbctx.fillStyle = '#0B0E14';
        mbctx.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);

        const scaleX = MINIMAP_PX / worldW;
        const scaleY = MINIMAP_PX / worldH;

        mbctx.fillStyle = '#FFFFFF';
        mbctx.fillRect(0, Math.round(finishY * scaleY), MINIMAP_PX, 2);

        for (let i = 0; i < crowd.players.length; i++) {
          const p = crowd.players[i];
          if (p.isLocal) continue;
          mbctx.fillStyle = p.alive ? '#00B86B' : '#7F1D1D';
          mbctx.fillRect((p.x * scaleX) | 0, (p.y * scaleY) | 0, 2, 2);
        }

        const lx = (crowd.localPlayer.x * scaleX) | 0;
        const ly = (crowd.localPlayer.y * scaleY) | 0;
        mbctx.fillStyle = '#FFFFFF';
        mbctx.fillRect(lx - 1, ly - 1, 3, 3);

        mbctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        mbctx.lineWidth = 1;
        mbctx.strokeRect(
          (camLeft * scaleX) | 0,
          (camTop * scaleY) | 0,
          Math.max(4, (viewW * scaleX) | 0),
          Math.max(4, (viewH * scaleY) | 0)
        );

        // Single blit to visible minimap canvas
        mctx.drawImage(minimapBuf, 0, 0);
      };

      const frame = (now) => {
        const dt = Math.max(0.001, Math.min(0.05, (now - lastTime) / 1000));
        lastTime = now;

        fpsFrames += 1;
        fpsSampleAccum += dt;
        if (fpsSampleAccum >= 0.5) {
          displayedFps = Math.round(fpsFrames / fpsSampleAccum);
          const nextMode = stepAdaptiveQuality(
            aq,
            displayedFps,
            fpsSampleAccum,
            tunables.adaptiveFpsThreshold
          );
          if (nextMode !== arenaCtx.qualityMode) {
            arenaCtx.qualityMode = nextMode;
            particles.setQualityMode(nextMode);
          }
          fpsFrames = 0;
          fpsSampleAccum = 0;
        }

        let moveX = joyX;
        let moveY = joyY;
        if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) moveX -= 1;
        if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) moveX += 1;
        if (keysDown.has('ArrowUp') || keysDown.has('KeyW')) moveY -= 1;
        if (keysDown.has('ArrowDown') || keysDown.has('KeyS')) moveY += 1;

        const overrideSpeed = now < speedHackUntil ? 500 : null;
        if (overrideSpeed && Math.abs(moveX) < 0.05 && Math.abs(moveY) < 0.05) {
          moveY = -1;
        }

        const tapNow = pendingRhythmTap;
        pendingRhythmTap = null;

        inputBuffer.recordIfDue(dt, moveX, moveY, holdStill, Date.now(), (pkt) => {
          bridge?.sendInput(pkt);
        });

        const zoom = renderScale / PLAYER_WORLD_SCALE;
        const viewWorldW = cssW / zoom;
        const viewWorldH = cssH / zoom;
        arenaCtx.viewWorldW = viewWorldW;
        arenaCtx.viewWorldH = viewWorldH;

        gameModule.update(dt, {
          moveX,
          moveY,
          holdStill,
          overrideSpeed,
          rhythmTap: tapNow,
        });
        particles.update(dt);

        const halfP = PLAYER_SIZE / 2;
        const targetX = crowd.localPlayer.x + halfP;
        const targetY = crowd.localPlayer.y + halfP;
        const halfW = viewWorldW / 2;
        const halfH = viewWorldH / 2;
        const clampedX = Math.max(halfW, Math.min(worldW - halfW, targetX));
        const clampedY = Math.max(halfH, Math.min(worldH - halfH, targetY));
        arenaCtx.camera.x += (clampedX - arenaCtx.camera.x) * CAMERA_LERP;
        arenaCtx.camera.y += (clampedY - arenaCtx.camera.y) * CAMERA_LERP;

        const camLeft = arenaCtx.camera.x - halfW;
        const camTop = arenaCtx.camera.y - halfH;

        // Rebuild SpatialGrid at ~5Hz (NORMAL) / 3Hz (LOW)
        gridRebuildAccum += dt;
        const gridInterval = arenaCtx.qualityMode === 'LOW' ? 1 / 3 : 0.2;
        if (gridRebuildAccum >= gridInterval) {
          gridRebuildAccum = 0;
          spatialGrid.rebuild(crowd.players);
        }

        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.imageSmoothingEnabled = false;

          if (!floorPattern) {
            floorPattern = ctx.createPattern(floorTile, 'repeat');
          }
          ctx.save();
          ctx.scale(zoom, zoom);
          ctx.translate(-camLeft, -camTop);
          ctx.fillStyle = floorPattern || '#0B0E14';
          ctx.fillRect(camLeft, camTop, viewWorldW, viewWorldH);

          // △ ○ □ pixel floor motifs along arena lane
          const motifNames = ['triangle', 'circle', 'square'];
          for (let my = finishY + 260; my < worldH - 180; my += 360) {
            if (my + 80 < camTop || my - 20 > camTop + viewWorldH) continue;
            const mName = motifNames[((my / 360) | 0) % 3];
            drawArenaMotif(ctx, mName, ((worldW >> 1) - 21) | 0, my, 6, '#1B2333');
          }

          // Pre-rendered checkered finish line blit at tunables.finishY
          if (camTop <= finishY + 30 && camTop + viewWorldH >= finishY - 30) {
            ctx.drawImage(finishStrip, 0, finishY - 12);
          }

          // Chunky brick perimeter walls with 2px black border + corner pips
          drawChunkyBrickWalls(ctx, worldW, worldH, camLeft, camTop, viewWorldW, viewWorldH);

          // Decorative Pink Guard pixel sprites along edges & near finish line
          for (let gy = finishY - 60; gy < worldH - 120; gy += 420) {
            if (gy + 48 < camTop || gy - 48 > camTop + viewWorldH) continue;
            const gSpr = guardSprites[((gy / 420) | 0) % 3];
            if (camLeft <= 64) ctx.drawImage(gSpr, 22, gy, 36, 36);
            if (camLeft + viewWorldW >= worldW - 64) ctx.drawImage(gSpr, worldW - 58, gy, 36, 36);
          }
          ctx.restore();

          gameModule.render(ctx, {
            camLeft,
            camTop,
            viewWorldW,
            viewWorldH,
            zoom,
          });

          const cullFactor = arenaCtx.qualityMode === 'LOW' ? 0.7 : 1.0;
          const metrics = gameModule.getMetrics();
          const padWorld = 32;
          spatialGrid.queryRectInto(
            camLeft - padWorld,
            camTop - padWorld,
            camLeft + viewWorldW + padWorld,
            camTop + viewWorldH + padWorld,
            gridCandidates
          );
          const visCount = cullVisiblePlayersInto(
            gridCandidates,
            camLeft,
            camTop,
            viewWorldW,
            viewWorldH,
            visiblePlayers,
            PLAYER_SIZE,
            16 / zoom,
            metrics.elapsedSimTime,
            cullFactor
          );

          visiblePlayers.sort(sortByLayer);

          const drawSize = Math.round(12 * renderScale);
          const blink = (now % 3200) > 3060;

          // Pass A: subtle 1px-offset flat pixel shadows under feet (zero box outlines)
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            if (!p.alive) continue;
            const sx = ((p.x - camLeft) * zoom) | 0;
            const sy = ((p.y - camTop) * zoom) | 0;
            ctx.fillRect(sx + 6, sy + drawSize - 1, drawSize - 12, 2);
          }

          // Pass B: pre-baked 1:1 sprites (NO box or rectangle outline around ANY player)
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            const sx = ((p.x - camLeft) * zoom) | 0;

            if (!p.alive) {
              const age = Math.max(0, metrics.elapsedSimTime - p.deathTime);
              const fade = Math.max(0, 1 - age);
              const syBase = ((p.y - camTop) * zoom) | 0;
              ctx.globalAlpha = fade * 0.8;
              ctx.fillStyle = '#991B1B';
              ctx.fillRect(sx + 3, syBase + drawSize - 6, drawSize - 6, 5);
              ctx.fillStyle = p.config.bodyColor;
              ctx.fillRect(sx + 5, syBase + drawSize - 9, drawSize - 10, 4);
              ctx.globalAlpha = 1;
              continue;
            }

            const sy = ((p.y - camTop + p.bobOffset * zoom) * zoom) | 0;
            if (p.isLocal) {
              if (blink) {
                renderCharacterFast(ctx, p.config, sx, sy, renderScale, p.facing, true);
              } else {
                const spr = getScaledCharacterSprite(p.config, p.facing, drawSize);
                ctx.drawImage(spr, sx, sy);
              }
              if (tunables.showLocalMarker) {
                const markerColor = p.survived ? '#00B86B' : holdStill ? '#FFFFFF' : '#FFB800';
                drawLocalTriangleMarker(ctx, sx + (drawSize >> 1), sy - 4, markerColor);
              }
            } else {
              const spr = getScaledCharacterSprite(p.config, p.facing, drawSize);
              ctx.drawImage(spr, sx, sy);
            }
          }

          // Pass C: pooled confetti & trail sparks (max 80, 40 LOW)
          particles.render(ctx, camLeft, camTop, viewWorldW, viewWorldH, zoom);

          // Dirty-checked HUD DOM updates
          if (metrics.aliveCount !== prevAlive) {
            prevAlive = metrics.aliveCount;
            aliveEl.textContent = String(metrics.aliveCount);
          }

          const distM = Math.max(0, Math.round((crowd.localPlayer.y - finishY) / 10));
          const distText = distM === 0 ? 'CROSSED!' : `FINISH ${distM}M`;
          if (distText !== prevDistText) {
            prevDistText = distText;
            distEl.textContent = distText;
          }

          const sec = Math.max(0, Math.ceil(metrics.roundTimeRemaining));
          const timerText = `00:${String(sec).padStart(2, '0')}`;
          if (timerText !== prevTimerText) {
            prevTimerText = timerText;
            timerValEl.textContent = timerText;
          }

          const banner = gameModule.getBannerState();
          if (banner.text !== prevBannerText) {
            prevBannerText = banner.text;
            bannerEl.textContent = banner.text;
          }
          const bannerCls = `hud-banner ${
            banner.phase === 'red'
              ? 'hud-banner--red'
              : banner.phase === 'transition'
              ? 'hud-banner--transition'
              : ''
          }`;
          if (bannerCls !== prevBannerCls) {
            prevBannerCls = bannerCls;
            bannerEl.className = bannerCls;
          }
          const glowCls = `arena-glow arena-glow--${banner.phase}`;
          if (glowCls !== prevGlowCls) {
            prevGlowCls = glowCls;
            glowEl.className = glowCls;
          }
          const dotColor =
            banner.phase === 'red'
              ? '#FF2D7A'
              : banner.phase === 'transition'
              ? '#FFB800'
              : '#00B86B';
          if (dotColor !== prevDotColor) {
            prevDotColor = dotColor;
            timerDotEl.style.backgroundColor = dotColor;
          }

          // Pixelated single-active Rhythm Sprint button update (dirty-checked)
          if (isRhythm && typeof gameModule.getRhythmState === 'function') {
            const rs = gameModule.getRhythmState();
            const cueKey = rs.stunned ? 'stun' : rs.cueSide || 'none';
            if (cueKey !== prevCueSide) {
              prevCueSide = cueKey;
              if (btnLeftEl && btnRightEl) {
                btnLeftEl.classList.toggle('is-cue', !rs.stunned && rs.cueSide === 'left');
                btnRightEl.classList.toggle('is-cue', !rs.stunned && rs.cueSide === 'right');
              }
            }
            const ev = gameModule.consumeTapEvent?.();
            if (ev) {
              triggerZoneFeedback(ev.side, ev.type);
            }
          }

          const flash = gameModule.consumeFeedbackFlash?.();
          if (flash) triggerFlash(flash);

          const debugText = `FPS: ${displayedFps} · Vis: ${visCount} · Alive: ${metrics.aliveCount} · R${roundSpec.round} · Q: ${arenaCtx.qualityMode}`;
          if (debugText !== prevDebugText) {
            prevDebugText = debugText;
            debugEl.textContent = debugText;
          }

          // 80x80 minimap throttled to tunables.minimapHz (default 5Hz NORMAL / 3Hz LOW)
          const mmInterval =
            arenaCtx.qualityMode === 'LOW' ? minimapLowInterval : minimapNormalInterval;
          minimapAccum += dt;
          if (minimapAccum >= mmInterval) {
            minimapAccum = 0;
            redrawMinimapBuffer(camLeft, camTop, viewWorldW, viewWorldH);
          }
        }

        // Check round end
        const roundRes = gameModule.getRoundResult();
        if (roundRes && !roundEndedHandled) {
          roundEndedHandled = true;
          const activeSession = TournamentManager.getActiveSession();

          if (activeSession) {
            const tourneyOut = TournamentManager.handleArenaRoundComplete(roundRes);
            if (tourneyOut && !tourneyOut.finished) {
              TelegramBridge.haptic('success');
              bannerEl.textContent = `QUALIFIED FOR R${tourneyOut.nextRoundSpec.round}!`;
              victoryNavigateTimer = window.setTimeout(() => {
                nav.go('arena', {
                  roundSpec: tourneyOut.nextRoundSpec,
                  tournamentId: tourneyOut.tournament.id,
                  spectating: isSpectating,
                });
              }, 950);
            } else if (tourneyOut?.finished) {
              if (tourneyOut.results.localWonAll || isSpectating) {
                TelegramBridge.haptic('success');
                bannerEl.textContent = 'TOURNAMENT COMPLETE!';
                victoryNavigateTimer = window.setTimeout(() => {
                  nav.go('tournament-result', {
                    results: tourneyOut.results,
                    tournament: tourneyOut.tournament,
                  });
                }, 950);
              } else {
                TelegramBridge.haptic('error');
                if (deathSpriteCanvas) {
                  const elimEm = getEmoteById(Inventory.getEquippedId('emote_elimination') || 'emote_elim_fall');
                  if (stopDeathEmote) stopDeathEmote();
                  stopDeathEmote = startEmotePreviewLoop(deathSpriteCanvas, () => GameState.character, elimEm, {
                    scale: 6,
                    showNumber: true,
                    glowColor: () => Inventory.getPrimarySetGlowColor(),
                  });
                }
                container.querySelector('#deathStatsLine').textContent =
                  `${tourneyOut.tournament.name} · Round ${roundSpec.round}/${totalRoundsLabel}`;
                container.querySelector('#deathRankLine').textContent =
                  `Rank #${tourneyOut.results.localRank} / ${tourneyOut.results.totalPlayers}`;
                container.querySelector('#deathReasonLine').textContent =
                  `Killed by: ${roundRes.killedBy || 'Eliminated'}`;

                container.querySelector('#btnDeathShare').onclick = () => {
                  openShareCardModal({
                    variant: 'death',
                    character: GameState.character,
                    playerName: GameState.playerName,
                    round: roundSpec.round,
                    roundName: tourneyOut.tournament.name,
                    rank: tourneyOut.results.localRank,
                    totalPlayers: tourneyOut.results.totalPlayers,
                    survivedSeconds: roundRes.survivedSeconds,
                    killedBy: roundRes.killedBy || 'Red Light',
                    xpEarned: tourneyOut.results.xpEarned,
                    tokensEarned: tourneyOut.results.localPrize || 0,
                  });
                };
                container.querySelector('#btnDeathContinue').onclick = () => {
                  nav.go('tournament-result', {
                    results: tourneyOut.results,
                    tournament: tourneyOut.tournament,
                  });
                };
                deathOverlay.hidden = false;
              }
            }
          } else {
            const recorded = GameState.recordRoundOutcome(roundRes);

            if (roundRes.survived) {
              TelegramBridge.haptic('success');
              bannerEl.textContent = 'SURVIVED ROUND!';
              victoryNavigateTimer = window.setTimeout(() => {
                nav.go('result', { result: recorded });
              }, 950);
            } else {
              TelegramBridge.haptic('error');
              if (deathSpriteCanvas) {
                const elimEm = getEmoteById(Inventory.getEquippedId('emote_elimination') || 'emote_elim_fall');
                if (stopDeathEmote) stopDeathEmote();
                stopDeathEmote = startEmotePreviewLoop(deathSpriteCanvas, () => GameState.character, elimEm, {
                  scale: 6,
                  showNumber: true,
                  glowColor: () => Inventory.getPrimarySetGlowColor(),
                });
              }
              container.querySelector('#deathStatsLine').textContent =
                `Round ${recorded.round} · Survived ${Number(recorded.survivedSeconds).toFixed(1)}s`;
              container.querySelector('#deathRankLine').textContent =
                `Rank #${recorded.rank} / ${recorded.totalPlayers}`;
              container.querySelector('#deathReasonLine').textContent =
                `Killed by: ${recorded.killedBy || 'Eliminated'}`;

              container.querySelector('#btnDeathShare').onclick = () => {
                openShareCardModal({
                  variant: 'death',
                  character: GameState.character,
                  playerName: GameState.playerName,
                  round: recorded.round,
                  roundName: recorded.roundName,
                  rank: recorded.rank,
                  totalPlayers: recorded.totalPlayers,
                  survivedSeconds: recorded.survivedSeconds,
                  killedBy: recorded.killedBy || 'Red Light',
                  xpEarned: recorded.xpEarned,
                  tokensEarned: 0,
                });
              };
              container.querySelector('#btnDeathContinue').onclick = () => {
                nav.go('result', { result: recorded });
              };
              deathOverlay.hidden = false;
            }
          }
        }

        rafId = requestAnimationFrame(frame);
      };

      rafId = requestAnimationFrame(frame);
      container._onResizeArena = resizeCanvas;
    },

    unmount() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      if (victoryNavigateTimer) clearTimeout(victoryNavigateTimer);
      victoryNavigateTimer = null;
      if (stopDeathEmote) {
        stopDeathEmote();
        stopDeathEmote = null;
      }
      emotePlayer.clearAll();
      if (joystickCtrl) joystickCtrl.destroy();
      joystickCtrl = null;
      if (cleanupListeners) cleanupListeners();
      cleanupListeners = null;
      if (container._onResizeArena) {
        window.removeEventListener('resize', container._onResizeArena);
      }
      if (activeModule) {
        activeModule.cleanup();
        activeModule = null;
      }
      // Dispose offscreen canvases to free GPU/RAM on 2GB devices
      for (let i = 0; i < offscreenToDispose.length; i++) {
        const c = offscreenToDispose[i];
        c.width = 0;
        c.height = 0;
      }
      offscreenToDispose = [];
    },
  };
}
