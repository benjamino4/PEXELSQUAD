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
  DOLL_X,
  DOLL_Y,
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
  getEliminationPuffSprite,
  getScaledFallSprite,
  getScaledIdleSprite,
  getScaledWalkSprite,
} from '../engine/CharacterEngine.js';
import { WatcherDollSprite } from '../components/PixelAssets.js';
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
import { PerfConfig } from '../state/PerfConfig.js';
import { createEmotePlayer, drawEmoteOnCharacter } from '../engine/EmotePlayer.js';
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
import {
  COURTYARD_PALETTE,
  createCourtyardAssets,
  drawSandstoneWalls,
} from '../ui/CourtyardRenderer.js';

function computeArenaRenderScale(cssW, cssH) {
  const byH = Math.floor(Math.max(240, cssH) / 260);
  const byW = Math.floor(Math.max(240, cssW) / 170);
  return Math.max(2, Math.min(3, Math.min(byH, byW)));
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

      const isRedLight = roundSpec.gameId === 'red_light';
      const isRhythm = roundSpec.gameId === 'rhythm_sprint';
      const isTugOfWar = roundSpec.gameId === 'tug_of_war';
      const isDalgona = roundSpec.gameId === 'dalgona';
      const isGlassBridge = roundSpec.gameId === 'glass_bridge';
      const isLightsOut = roundSpec.gameId === 'lights_out';
      const isSquidArena = roundSpec.gameId === 'squid_arena';
      const isScreenSpace = Boolean(gameModule.isScreenSpace) || isDalgona || isGlassBridge || isLightsOut || isSquidArena;
      const isPractice = Boolean(roundSpec.practice);
      const debugQuery =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('debug') === '1';

      container.innerHTML = `
        <div class="arena-screen${isRedLight ? ' arena-screen--courtyard' : ''}${isScreenSpace ? ' arena-screen--dark' : ''}" id="arenaRoot" data-testid="arena-root">
          <canvas id="arenaCanvas" class="arena-canvas pixelated" data-testid="arena-canvas"></canvas>
          <div id="arenaGlow" class="arena-glow arena-glow--green" aria-hidden="true"></div>
          <div id="arenaFlash" class="arena-flash" aria-hidden="true"></div>

          <div class="arena-hud">
            <div>
              ${
                isSquidArena
                  ? `
              <div class="vs-hud-top" data-testid="vs-hud-top">
                <div class="vs-fighter vs-fighter--left">
                  <div class="vs-name-row">
                    <span class="vs-num">#${formatPlayerNumber(GameState.character.number)}</span>
                    <span class="vs-role-badge is-atk" id="vsLocalRole">ATK</span>
                  </div>
                  <div class="vs-hp-bar">
                    <div class="vs-hp-fill vs-hp-fill--local" id="vsLocalHp" style="width:100%;"></div>
                  </div>
                  <div class="vs-stam-bar">
                    <div class="vs-stam-fill" id="vsLocalStam" style="width:100%;"></div>
                  </div>
                </div>

                <div class="vs-center-box">
                  <span class="vs-strikes-label" id="vsStrikesVal">0/3 OUT</span>
                  <span class="vs-timer" id="hudTimerVal">01:15</span>
                </div>

                <div class="vs-fighter vs-fighter--right">
                  <div class="vs-name-row vs-name-row--right">
                    <span class="vs-role-badge is-def" id="vsRivalRole">DEF</span>
                    <span class="vs-num">#218</span>
                  </div>
                  <div class="vs-hp-bar vs-hp-bar--right">
                    <div class="vs-hp-fill vs-hp-fill--rival" id="vsRivalHp" style="width:100%;"></div>
                  </div>
                  <div class="vs-stam-bar vs-stam-bar--right">
                    <div class="vs-stam-fill" id="vsRivalStam" style="width:100%;"></div>
                  </div>
                </div>
              </div>
              `
                  : isTugOfWar
                  ? `
              <div class="tow-hud-top" data-testid="tow-hud-top">
                <div class="tow-scoreboard">
                  <div class="tow-team-badge" id="towBadgeA">
                    <span id="towTeamAName" style="color:#00B86B;">TEAM GREEN</span>
                    <span class="tow-team-score" id="towTeamAScore" data-testid="tow-score-a">???</span>
                  </div>
                  <div class="tow-cycle-box">
                    <span id="towCycleLabel" data-testid="tow-cycle">CYCLE 1/5</span>
                    <span class="tow-timer-big" id="towTimerBig" data-testid="tow-timer">15S</span>
                    <div class="tow-timer-segments" id="towTimerSegs">
                      ${Array.from({ length: 10 }, () => `<span class="tow-timer-seg is-green"></span>`).join('')}
                    </div>
                  </div>
                  <div class="tow-team-badge tow-team-badge--right" id="towBadgeB">
                    <span id="towTeamBName" style="color:#FF2D7A;">TEAM PINK</span>
                    <span class="tow-team-score" id="towTeamBScore" data-testid="tow-score-b">???</span>
                  </div>
                </div>
                <div class="tow-rope-bar" aria-label="Rope position">
                  <div class="tow-rope-track"></div>
                  <div class="tow-rope-winline tow-rope-winline--a" id="towWinLineA"></div>
                  <div class="tow-rope-winline tow-rope-winline--b" id="towWinLineB"></div>
                  <div class="tow-rope-center"></div>
                  <div class="tow-rope-knot" id="towRopeKnot" data-testid="tow-rope-knot"></div>
                </div>
              </div>
              `
                  : `
              <div class="hud-top">
                <div class="hud-col-left">
                  <div class="hud-box" data-testid="hud-alive">
                    ALIVE: <span id="hudAliveVal" style="color:var(--accent-green);">500</span>
                  </div>
                  <div class="hud-box" id="hudDistVal" style="font-size:10px;color:var(--text-muted);">
                    ${isDalgona ? 'CUT 0%' : isGlassBridge ? 'STEP 0/12' : isLightsOut ? 'NOISE 0%' : 'FINISH 148M'}
                  </div>
                </div>

                <div class="hud-center">
                  <div class="hud-timer">
                    <span id="hudTimerDot" class="hud-timer-pip"></span>
                    <span id="hudTimerVal">${String(Math.floor(Math.max(0, roundSpec.durationSec) / 60)).padStart(2, '0')}:${String(Math.max(0, roundSpec.durationSec) % 60).padStart(2, '0')}</span>
                  </div>
                  <div class="hud-round" data-testid="hud-round">
                    ${isPractice ? 'PRACTICE · ' : `R${roundSpec.round}/${totalRoundsLabel} · `}${isDalgona ? 'DALGONA' : isGlassBridge ? 'GLASS BRIDGE' : isLightsOut ? 'LIGHTS OUT' : isRedLight ? 'RED LIGHT' : 'RHYTHM'}
                  </div>
                </div>

                ${
                  isScreenSpace
                    ? `<button type="button" class="px-btn hud-exit-mini" id="btnScreenExit" data-testid="arena-exit-btn">${renderPixelIcon('home', '#FFFFFF', 12)}<span>EXIT</span></button>`
                    : `<div class="hud-minimap-frame">
                  <canvas
                    id="minimapCanvas"
                    width="${MINIMAP_PX}"
                    height="${MINIMAP_PX}"
                    class="hud-minimap pixelated"
                    data-testid="arena-minimap"
                    aria-label="Arena Minimap"
                  ></canvas>
                </div>`
                }
              </div>
              `
              }

              <div class="hud-banner-wrap">
                <div class="hud-banner" id="hudBanner" data-testid="hud-banner">
                  ${
                    isTugOfWar
                      ? 'TAP PULL ON GREEN/GOLD!'
                      : isDalgona
                      ? 'PICK SHAPE · 5S'
                      : isGlassBridge
                      ? 'PICK FIRST GLASS PANEL'
                      : isLightsOut
                      ? 'POWER CUT! HIDE!'
                      : isSquidArena
                      ? 'FINAL SHOWDOWN!'
                      : isRhythm
                      ? 'WATCH THE BEAT'
                      : 'GREEN LIGHT - RUN!'
                  }
                </div>
                ${
                  isLightsOut
                    ? `<div class="lights-decree-banner" id="lightsDecreeBanner" hidden>
                         <span class="lights-decree-title" id="lightsDecreeTitle">MIDNIGHT DECREE</span>
                         <span class="lights-decree-sub" id="lightsDecreeSub">TRUST NO SHADOW</span>
                       </div>
                       <div class="lights-gap-pill" id="lightsGapPill" hidden>NEXT SHADOWS IN: 4S</div>`
                    : ''
                }
              </div>
            </div>

            <div class="hud-bottom">
              ${
                isTugOfWar
                  ? `
                <div class="tow-controls" data-testid="tow-controls">
                  <div class="tow-gauge-row">
                    <div class="tow-gauge-frame" id="towGaugeFrame">
                      <canvas id="towGaugeCanvas" class="tow-gauge-canvas pixelated" width="128" height="128" data-testid="tow-gauge"></canvas>
                    </div>
                    <div class="tow-personal-stats">
                      <div>
                        <div class="muted">CYCLE</div>
                        <div class="tow-stat-val" id="towLocalCycle">0</div>
                      </div>
                      <div>
                        <div class="muted">TOTAL</div>
                        <div class="tow-stat-val" id="towLocalTotal">0</div>
                      </div>
                      <div>
                        <div class="muted">LAST</div>
                        <div class="tow-last-tap" id="towLastTap">--</div>
                      </div>
                    </div>
                  </div>
                  <div class="tow-pull-row">
                    <button type="button" class="tow-pull-btn" id="btnTowPull" data-testid="tow-pull-btn">
                      PULL!
                    </button>
                    ${
                      isSpectating
                        ? `<button type="button" class="px-btn hud-btn-mini" id="btnSpecEmote" data-testid="spectator-emote-btn">${renderPixelIcon('sparkle', '#FFB800', 12)}<span>CHEER</span></button>
                           <button type="button" class="px-btn px-btn--gold hud-btn-mini" id="btnFinishSpectate" data-testid="finish-spectate-btn">END</button>`
                        : ''
                    }
                  </div>
                </div>
              `
                  : isDalgona
                  ? `
                <div class="dalgona-hud-bottom" data-testid="dalgona-hud">
                  <div class="dalgona-feed" id="dalgonaFeed" aria-live="polite"></div>
                  <div class="dalgona-meters">
                    <div class="dalgona-meter-row">
                      <span class="dalgona-meter-label" id="dalgonaHeatLabel">HEAT</span>
                      <div class="dalgona-meter-bar">
                        <div class="dalgona-meter-fill dalgona-meter-fill--heat" id="dalgonaHeatFill" style="width:0%;"></div>
                      </div>
                      <span class="dalgona-meter-val" id="dalgonaHeatVal">0%</span>
                    </div>
                    <div class="dalgona-meter-row">
                      <span class="dalgona-meter-label">CRACK</span>
                      <div class="dalgona-meter-bar">
                        <div class="dalgona-meter-fill dalgona-meter-fill--crack" id="dalgonaCrackFill" style="width:0%;"></div>
                      </div>
                      <span class="dalgona-meter-val" id="dalgonaCrackVal">0%</span>
                    </div>
                    <div class="dalgona-meter-row">
                      <span class="dalgona-meter-label">CUT</span>
                      <div class="dalgona-meter-bar">
                        <div class="dalgona-meter-fill dalgona-meter-fill--prog" id="dalgonaProgFill" style="width:0%;"></div>
                      </div>
                      <span class="dalgona-meter-val" id="dalgonaProgVal">0%</span>
                    </div>
                  </div>
                  <div class="dalgona-hint">HOLD &amp; TRACE SLOWLY · RELEASE TO COOL NEEDLE</div>
                </div>
              `
                  : isGlassBridge
                  ? `
                <div class="glass-hud-bottom" data-testid="glass-hud">
                  <div class="glass-feed" id="glassFeed" aria-live="polite"></div>
                  <div class="glass-controls" data-testid="glass-controls">
                    <button type="button" class="glass-jump-btn glass-jump-btn--left" id="btnGlassLeft" data-testid="glass-left-btn">
                      <span class="glass-jump-main">
                        ${renderPixelIcon('arrowLeft', '#FFFFFF', 20)}
                        <span>LEFT</span>
                      </span>
                      <span class="glass-jump-hint">TAP TILE / A</span>
                    </button>
                    <button type="button" class="glass-jump-btn glass-jump-btn--right" id="btnGlassRight" data-testid="glass-right-btn">
                      <span class="glass-jump-main">
                        <span>RIGHT</span>
                        ${renderPixelIcon('arrowRight', '#0B0E14', 20)}
                      </span>
                      <span class="glass-jump-hint">TAP TILE / D</span>
                    </button>
                  </div>
                  ${isPractice ? `<div class="glass-practice-badge">PRACTICE MODE · FALLING COSTS -8S &amp; RESETS STEP</div>` : ''}
                </div>
              `
                  : isLightsOut
                  ? `
                <div class="lights-hud-bottom" data-testid="lights-hud">
                  <div class="lights-kill-feed" id="lightsFeed" aria-live="polite"></div>
                  <div class="lights-meter-card">
                    <span class="lights-stealth-badge" id="lightsStealthBadge">QUIET</span>
                    <div class="lights-bars-stack">
                      <div class="lights-bar-row">
                        <span class="lights-bar-label">NOISE</span>
                        <div class="dalgona-meter-bar">
                          <div class="dalgona-meter-fill lights-noise-fill" id="lightsNoiseFill" style="width:0%;"></div>
                        </div>
                        <span class="dalgona-meter-val" id="lightsNoiseVal">0%</span>
                      </div>
                      <div class="lights-bar-row">
                        <span class="lights-bar-label">PANIC</span>
                        <div class="dalgona-meter-bar">
                          <div class="dalgona-meter-fill lights-panic-fill" id="lightsPanicFill" style="width:0%;"></div>
                        </div>
                        <span class="dalgona-meter-val" id="lightsPanicVal">0%</span>
                      </div>
                      <div class="lights-bar-row">
                        <span class="lights-bar-label">STAM</span>
                        <div class="dalgona-meter-bar">
                          <div class="dalgona-meter-fill lights-stam-fill" id="lightsStamFill" style="width:100%;"></div>
                        </div>
                        <span class="dalgona-meter-val" id="lightsStamVal">100%</span>
                      </div>
                    </div>
                  </div>
                  <div class="hud-controls-row lights-controls-row">
                    <div class="joystick-pad" id="joyPadLights" data-testid="lights-joystick" role="application" aria-label="Stealth movement joystick">
                      <div class="joystick-ring"></div>
                      <div class="joystick-knob" id="joyKnobLights"></div>
                    </div>
                    <button
                      type="button"
                      class="hold-arcade-btn lights-sprint-btn"
                      id="btnLightsSprint"
                      data-testid="lights-sprint-btn"
                      aria-pressed="false"
                    >
                      <span class="hold-arcade-btn-main">
                        ${renderPixelIcon('bolt', '#FFFFFF', 16)}
                        <span>SPRINT</span>
                      </span>
                      <span class="hold-arcade-btn-hint">HOLD / SHIFT</span>
                    </button>
                  </div>
                  ${isPractice ? `<div class="glass-practice-badge">PRACTICE MODE · CAUGHT COSTS -8S &amp; WARPS TO BUNK</div>` : ''}
                </div>
              `
                  : isSquidArena
                  ? `
                <div class="vs-hud-bottom" data-testid="vs-controls">
                  <div class="joystick-pad" id="joyPadArena" data-testid="arena-joystick" role="application" aria-label="Movement joystick">
                    <div class="joystick-ring"></div>
                    <div class="joystick-knob" id="joyKnobArena"></div>
                  </div>
                  <div class="vs-action-pad">
                    <button type="button" class="vs-act-btn vs-act-btn--guard" id="btnArenaGuard" data-testid="arena-guard-btn">
                      <span>BRACE</span>
                      <small>SHIFT / K</small>
                    </button>
                    <button type="button" class="vs-act-btn vs-act-btn--strike" id="btnArenaStrike" data-testid="arena-strike-btn">
                      <span>LUNGE</span>
                      <small>SPACE / J</small>
                    </button>
                  </div>
                </div>
              `
                  : isRhythm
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
                    <button
                      type="button"
                      class="hold-arcade-btn"
                      id="btnHoldStill"
                      data-testid="hold-still-btn"
                      aria-pressed="false"
                    >
                      <span class="hold-arcade-btn-main" id="holdStillMain">
                        ${renderPixelIcon('lock', '#0B0E14', 16)}
                        <span>HOLD STILL</span>
                      </span>
                      <span class="hold-arcade-btn-hint" id="holdStillHint">TAP / SPACE</span>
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

          ${
            isDalgona
              ? `
          <div class="dalgona-select-overlay" id="dalgonaSelectOverlay" data-testid="dalgona-shape-select">
            <div class="dalgona-select-card">
              <div class="dalgona-select-head">
                <span>PICK A MYSTERY TIN</span>
                <span class="dalgona-select-timer" id="dalgonaSelectTimer" data-testid="dalgona-select-timer">5.0S</span>
              </div>
              <div class="dalgona-shape-grid dalgona-tin-grid">
                <button type="button" class="dalgona-tin-btn" data-tin="0" data-testid="dalgona-tin-0">
                  <span class="dalgona-tin-lid">
                    <span class="dalgona-tin-q">?</span>
                  </span>
                  <span class="dalgona-tin-label">TIN A</span>
                </button>
                <button type="button" class="dalgona-tin-btn" data-tin="1" data-testid="dalgona-tin-1">
                  <span class="dalgona-tin-lid">
                    <span class="dalgona-tin-q">?</span>
                  </span>
                  <span class="dalgona-tin-label">TIN B</span>
                </button>
                <button type="button" class="dalgona-tin-btn" data-tin="2" data-testid="dalgona-tin-2">
                  <span class="dalgona-tin-lid">
                    <span class="dalgona-tin-q">?</span>
                  </span>
                  <span class="dalgona-tin-label">TIN C</span>
                </button>
                <button type="button" class="dalgona-tin-btn" data-tin="3" data-testid="dalgona-tin-3">
                  <span class="dalgona-tin-lid">
                    <span class="dalgona-tin-q">?</span>
                  </span>
                  <span class="dalgona-tin-label">TIN D</span>
                </button>
              </div>
              <div class="dalgona-select-sub">SHAPES SEALED INSIDE · HARDER = BONUS $CLICK!</div>
            </div>
          </div>
          `
              : ''
          }

          ${
            isSquidArena
              ? `
          <div class="gambit-overlay" id="gambitOverlay" data-testid="gambit-overlay" hidden>
            <div class="gambit-panel">
              <div class="gambit-head" id="gambitHead">SECRET GAMBIT · 10S</div>
              <div class="gambit-grid">
                <button type="button" class="gambit-card gambit-card--red" data-gambit="vips_dagger">
                  <span class="gambit-card-title">VIP'S DAGGER</span>
                  <span class="gambit-card-stat">+30% ACCEL · +40% LUNGE</span>
                  <span class="gambit-card-risk">-25% MASS · 2X STRIKE</span>
                </button>
                <button type="button" class="gambit-card gambit-card--cyan" data-gambit="iron_resolve">
                  <span class="gambit-card-title">IRON RESOLVE</span>
                  <span class="gambit-card-stat">+50% MASS · +35% GRIP</span>
                  <span class="gambit-card-risk">-15% TOP SPEED</span>
                </button>
                <button type="button" class="gambit-card gambit-card--gold" data-gambit="shadow_feint">
                  <span class="gambit-card-title">SHADOW FEINT</span>
                  <span class="gambit-card-stat">INVERT 1ST HIT IMPULSE</span>
                  <span class="gambit-card-risk">REDIRECTS BEHIND YOU</span>
                </button>
              </div>
              <div class="gambit-foot" id="gambitFoot">LOCK 1 CARD · TAP OR PRESS 1 / 2 / 3</div>
            </div>
          </div>
          `
              : ''
          }

          <div class="preround-overlay" id="preroundOverlay" data-testid="preround-overlay"${isDalgona || isLightsOut || isSquidArena ? ' hidden' : ''}>
            <div class="preround-card">
              <div class="preround-label" id="preroundLabel">GET READY!</div>
              <div class="preround-num" id="preroundNum" data-testid="preround-num">10</div>
              <div class="preround-seg-bar" id="preroundSegBar">
                ${Array.from({ length: 10 }, () => `<span class="preround-seg is-green"></span>`).join('')}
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
      const mctx = minimapCanvas ? minimapCanvas.getContext('2d', { alpha: false }) : null;
      const towGaugeCanvas = container.querySelector('#towGaugeCanvas');
      const towGaugeCtx = towGaugeCanvas ? towGaugeCanvas.getContext('2d') : null;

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
      const courtyard = isRedLight ? createCourtyardAssets(worldW, finishY) : null;
      const minimapBuf = document.createElement('canvas');
      minimapBuf.width = MINIMAP_PX;
      minimapBuf.height = MINIMAP_PX;
      const mbctx = minimapBuf.getContext('2d', { alpha: false });
      offscreenToDispose = [
        floorTile,
        finishStrip,
        guardTri,
        guardCir,
        guardSq,
        minimapBuf,
        ...(courtyard ? courtyard.buffers : []),
      ];
      let floorPattern = null;
      let sandPattern = null;
      let skyPattern = null;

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

      const dalgonaSelectOverlayEl = container.querySelector('#dalgonaSelectOverlay');
      const dalgonaSelectTimerEl = container.querySelector('#dalgonaSelectTimer');
      const dalgonaHeatLabelEl = container.querySelector('#dalgonaHeatLabel');
      const dalgonaHeatFillEl = container.querySelector('#dalgonaHeatFill');
      const dalgonaHeatValEl = container.querySelector('#dalgonaHeatVal');
      const dalgonaCrackFillEl = container.querySelector('#dalgonaCrackFill');
      const dalgonaCrackValEl = container.querySelector('#dalgonaCrackVal');
      const dalgonaProgFillEl = container.querySelector('#dalgonaProgFill');
      const dalgonaProgValEl = container.querySelector('#dalgonaProgVal');
      const dalgonaFeedEl = container.querySelector('#dalgonaFeed');

      const btnGlassLeftEl = container.querySelector('#btnGlassLeft');
      const btnGlassRightEl = container.querySelector('#btnGlassRight');
      const glassFeedEl = container.querySelector('#glassFeed');
      const btnScreenExitEl = container.querySelector('#btnScreenExit');

      const lightsFeedEl = container.querySelector('#lightsFeed');
      const lightsStealthBadgeEl = container.querySelector('#lightsStealthBadge');
      const lightsNoiseFillEl = container.querySelector('#lightsNoiseFill');
      const lightsNoiseValEl = container.querySelector('#lightsNoiseVal');
      const lightsPanicFillEl = container.querySelector('#lightsPanicFill');
      const lightsPanicValEl = container.querySelector('#lightsPanicVal');
      const lightsStamFillEl = container.querySelector('#lightsStamFill');
      const lightsStamValEl = container.querySelector('#lightsStamVal');
      const lightsDecreeBannerEl = container.querySelector('#lightsDecreeBanner');
      const lightsDecreeTitleEl = container.querySelector('#lightsDecreeTitle');
      const lightsDecreeSubEl = container.querySelector('#lightsDecreeSub');
      const lightsGapPillEl = container.querySelector('#lightsGapPill');
      const btnLightsSprintEl = container.querySelector('#btnLightsSprint');

      const vsLocalHpEl = container.querySelector('#vsLocalHp');
      const vsRivalHpEl = container.querySelector('#vsRivalHp');
      const vsLocalStamEl = container.querySelector('#vsLocalStam');
      const vsRivalStamEl = container.querySelector('#vsRivalStam');
      const vsLocalRoleEl = container.querySelector('#vsLocalRole');
      const vsRivalRoleEl = container.querySelector('#vsRivalRole');
      const vsStrikesValEl = container.querySelector('#vsStrikesVal');
      const gambitOverlayEl = container.querySelector('#gambitOverlay');
      const gambitHeadEl = container.querySelector('#gambitHead');
      const gambitFootEl = container.querySelector('#gambitFoot');
      const btnArenaDashEl = container.querySelector('#btnArenaDash');
      const btnArenaGuardEl = container.querySelector('#btnArenaGuard');
      const btnArenaStrikeEl = container.querySelector('#btnArenaStrike');

      const towGaugeFrameEl = container.querySelector('#towGaugeFrame');
      const towTeamANameEl = container.querySelector('#towTeamAName');
      const towTeamBNameEl = container.querySelector('#towTeamBName');
      const towTeamAScoreEl = container.querySelector('#towTeamAScore');
      const towTeamBScoreEl = container.querySelector('#towTeamBScore');
      const towCycleLabelEl = container.querySelector('#towCycleLabel');
      const towTimerBigEl = container.querySelector('#towTimerBig');
      const towTimerSegs = container.querySelectorAll('#towTimerSegs .tow-timer-seg');
      const towRopeKnotEl = container.querySelector('#towRopeKnot');
      const towLocalCycleEl = container.querySelector('#towLocalCycle');
      const towLocalTotalEl = container.querySelector('#towLocalTotal');
      const towLastTapEl = container.querySelector('#towLastTap');
      const btnTowPullEl = container.querySelector('#btnTowPull');
      const preroundOverlayEl = container.querySelector('#preroundOverlay');
      const preroundLabelEl = container.querySelector('#preroundLabel');
      const preroundNumEl = container.querySelector('#preroundNum');
      const preroundSegs = container.querySelectorAll('#preroundSegBar .preround-seg');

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

      const initialQuality = PerfConfig.getArenaQualityMode();
      particles.setQualityMode(initialQuality);
      const arenaCtx = {
        roundSpec,
        tunables,
        camera: {
          x: crowd.localPlayer.x + PLAYER_SIZE / 2,
          y: crowd.localPlayer.y + PLAYER_SIZE / 2,
        },
        viewWorldW: 540,
        viewWorldH: 960,
        screenW: 360,
        screenH: 640,
        particles,
        simulator,
        qualityMode: initialQuality,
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

      emotePlayer.clearAll();
      gameModule.init(arenaCtx, crowd, GameState);

      const preRoundTotalSec = isDalgona || isLightsOut || isSquidArena
        ? 0
        : Math.max(5, Math.min(20, Number(tunables.preRoundCountdownSec) || 10));
      let preRoundRemainingSec = preRoundTotalSec;
      let preRoundPrevWhole = -1;
      let preRoundGoUntilMs = 0;

      let joyX = 0;
      let joyY = 0;
      let holdStill = false;
      let holdPointerPressed = false;
      let syncHoldBtnUI = null;
      let pendingRhythmTap = null;
      let pendingPullTap = false;
      let pendingGlassLeft = false;
      let pendingGlassRight = false;
      let sprintHeldBtn = false;
      let pendingArenaDash = false;
      let pendingArenaStrike = false;
      let arenaGuardHeldBtn = false;
      let pointerX = NaN;
      let pointerY = NaN;
      let pointerDown = false;
      let pointerJustDown = false;
      let pointerJustUp = false;
      let speedHackUntil = 0;
      const keysDown = new Set();
      const activePullPointers = new Set();

      const fireTowPullPress = (pointerId = 'mouse') => {
        if (!btnTowPullEl) return;
        activePullPointers.add(pointerId);
        btnTowPullEl.classList.add('is-pressed');
        btnTowPullEl.classList.remove('is-pulse');
        void btnTowPullEl.offsetWidth;
        btnTowPullEl.classList.add('is-pulse');
        if (preRoundRemainingSec > 0) return;

        // Instant zero-latency evaluation on pointerdown / touchstart
        if (typeof gameModule.triggerPullTap === 'function') {
          const res = gameModule.triggerPullTap();
          if (res?.ok && towLastTapEl) {
            towLastTapEl.textContent = res.isMiss ? 'MISS!' : `${res.zone.toUpperCase()} +${res.points}`;
            towLastTapEl.style.color =
              res.zone === 'gold' ? '#FFD700' : res.zone === 'green' ? '#00B86B' : res.zone === 'yellow' ? '#FFB800' : '#FF2D7A';
          }
          if (res?.ok && towGaugeFrameEl) {
            const cls = res.isMiss ? 'tow-flash-red' : res.zone === 'yellow' ? 'tow-flash-yellow' : 'tow-flash-green';
            towGaugeFrameEl.classList.remove('tow-flash-green', 'tow-flash-yellow', 'tow-flash-red');
            void towGaugeFrameEl.offsetWidth;
            towGaugeFrameEl.classList.add(cls);
            window.setTimeout(() => towGaugeFrameEl.classList.remove(cls), 220);
          }
        } else {
          pendingPullTap = true;
        }
      };

      const releaseTowPullPress = (pointerId = 'mouse') => {
        activePullPointers.delete(pointerId);
        if (btnTowPullEl && activePullPointers.size === 0) {
          btnTowPullEl.classList.remove('is-pressed');
        }
      };

      if (btnScreenExitEl) {
        btnScreenExitEl.onclick = () => {
          TelegramBridge.haptic('light');
          nav.go(activeTourney ? 'tournaments' : 'home');
        };
      }

      const toCanvasCoords = (e) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        };
      };

      let onCanvasPointerDown = null;
      let onCanvasPointerMove = null;
      let onCanvasPointerUp = null;

      if (isScreenSpace) {
        onCanvasPointerDown = (e) => {
          e.preventDefault();
          const pt = toCanvasCoords(e);
          pointerX = pt.x;
          pointerY = pt.y;
          pointerDown = true;
          pointerJustDown = true;
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
        };
        onCanvasPointerMove = (e) => {
          const pt = toCanvasCoords(e);
          pointerX = pt.x;
          pointerY = pt.y;
        };
        onCanvasPointerUp = (e) => {
          const pt = toCanvasCoords(e);
          pointerX = pt.x;
          pointerY = pt.y;
          pointerDown = false;
          pointerJustUp = true;
        };
        canvas.addEventListener('pointerdown', onCanvasPointerDown);
        canvas.addEventListener('pointermove', onCanvasPointerMove);
        canvas.addEventListener('pointerup', onCanvasPointerUp);
        canvas.addEventListener('pointercancel', onCanvasPointerUp);
        canvas.addEventListener('pointerleave', onCanvasPointerUp);
      }

      if (isDalgona) {
        const tinBtns = container.querySelectorAll('[data-tin]');
        tinBtns.forEach((btn) => {
          btn.onclick = () => {
            const idx = Number(btn.getAttribute('data-tin'));
            if (Number.isInteger(idx) && typeof gameModule.selectTin === 'function') {
              if (gameModule.selectTin(idx)) {
                TelegramBridge.haptic('medium');
                if (dalgonaSelectOverlayEl) dalgonaSelectOverlayEl.hidden = true;
              }
            }
          };
        });
      } else if (isGlassBridge) {
        if (btnGlassLeftEl) {
          btnGlassLeftEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (preRoundRemainingSec > 0) return;
            TelegramBridge.haptic('light');
            pendingGlassLeft = true;
          });
        }
        if (btnGlassRightEl) {
          btnGlassRightEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (preRoundRemainingSec > 0) return;
            TelegramBridge.haptic('light');
            pendingGlassRight = true;
          });
        }
      } else if (isLightsOut) {
        const joyPadL = container.querySelector('#joyPadLights');
        const joyKnobL = container.querySelector('#joyKnobLights');
        if (joyPadL && joyKnobL) {
          joystickCtrl = createJoystick(joyPadL, joyKnobL, (dx, dy) => {
            joyX = dx;
            joyY = dy;
          });
        }
        if (btnLightsSprintEl) {
          const setSprintBtn = (active) => {
            sprintHeldBtn = active;
            btnLightsSprintEl.classList.toggle('is-pressed', active);
            btnLightsSprintEl.classList.toggle('is-held', active);
            btnLightsSprintEl.setAttribute('aria-pressed', active ? 'true' : 'false');
          };
          btnLightsSprintEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            TelegramBridge.haptic('light');
            setSprintBtn(true);
          });
          btnLightsSprintEl.addEventListener('pointerup', () => setSprintBtn(false));
          btnLightsSprintEl.addEventListener('pointercancel', () => setSprintBtn(false));
          btnLightsSprintEl.addEventListener('pointerleave', () => setSprintBtn(false));
        }
      } else if (isSquidArena) {
        const joyPadA = container.querySelector('#joyPadArena');
        const joyKnobA = container.querySelector('#joyKnobArena');
        if (joyPadA && joyKnobA) {
          joystickCtrl = createJoystick(joyPadA, joyKnobA, (dx, dy) => {
            joyX = dx;
            joyY = dy;
          });
        }
        if (btnArenaDashEl) {
          btnArenaDashEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            TelegramBridge.haptic('light');
            pendingArenaDash = true;
          });
        }
        if (btnArenaStrikeEl) {
          btnArenaStrikeEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            TelegramBridge.haptic('medium');
            pendingArenaStrike = true;
          });
        }
        if (btnArenaGuardEl) {
          btnArenaGuardEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            arenaGuardHeldBtn = true;
            btnArenaGuardEl.classList.add('is-pressed');
          });
          const endGuard = () => {
            arenaGuardHeldBtn = false;
            btnArenaGuardEl.classList.remove('is-pressed');
          };
          btnArenaGuardEl.addEventListener('pointerup', endGuard);
          btnArenaGuardEl.addEventListener('pointercancel', endGuard);
          btnArenaGuardEl.addEventListener('pointerleave', endGuard);
        }
        if (gambitOverlayEl) {
          gambitOverlayEl.querySelectorAll('[data-gambit]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const gid = btn.getAttribute('data-gambit');
              if (typeof gameModule.selectGambit === 'function' && gameModule.selectGambit(gid)) {
                TelegramBridge.haptic('heavy');
              }
            });
          });
        }
      } else if (isTugOfWar) {
        if (btnTowPullEl) {
          btnTowPullEl.disabled = true;
          btnTowPullEl.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            fireTowPullPress(e.pointerId);
          });
          btnTowPullEl.addEventListener('pointerup', (e) => {
            e.preventDefault();
            releaseTowPullPress(e.pointerId);
          });
          btnTowPullEl.addEventListener('pointercancel', (e) => releaseTowPullPress(e.pointerId));
          btnTowPullEl.addEventListener('pointerleave', (e) => releaseTowPullPress(e.pointerId));
          btnTowPullEl.addEventListener('touchstart', (e) => {
            e.preventDefault();
            for (const touch of e.changedTouches) {
              fireTowPullPress(`t_${touch.identifier}`);
            }
          }, { passive: false });
          btnTowPullEl.addEventListener('touchend', (e) => {
            e.preventDefault();
            for (const touch of e.changedTouches) {
              releaseTowPullPress(`t_${touch.identifier}`);
            }
          }, { passive: false });
          btnTowPullEl.addEventListener('touchcancel', (e) => {
            for (const touch of e.changedTouches) {
              releaseTowPullPress(`t_${touch.identifier}`);
            }
          });
        }
      } else if (!isRhythm) {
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
        const holdMainEl = container.querySelector('#holdStillMain');
        const holdHintEl = container.querySelector('#holdStillHint');
        const holdIconReady = renderPixelIcon('lock', '#0B0E14', 16);
        const holdIconFrozen = renderPixelIcon('shield', '#FFFFFF', 16);
        let prevHoldVisualKey = '';

        syncHoldBtnUI = () => {
          if (!holdBtn) return;
          const visualKey = `${holdStill ? 1 : 0}:${holdPointerPressed ? 1 : 0}`;
          if (visualKey === prevHoldVisualKey) return;
          prevHoldVisualKey = visualKey;
          holdBtn.classList.toggle('is-held', holdStill);
          holdBtn.classList.toggle('is-pressed', holdPointerPressed);
          holdBtn.setAttribute('aria-pressed', holdStill ? 'true' : 'false');
          if (holdMainEl) {
            holdMainEl.innerHTML = holdStill
              ? `${holdIconFrozen}<span>FROZEN!</span>`
              : `${holdIconReady}<span>HOLD STILL</span>`;
          }
          if (holdHintEl) {
            holdHintEl.textContent = holdStill ? 'TAP TO MOVE' : 'TAP / SPACE';
          }
        };

        holdBtn.addEventListener('pointerdown', () => {
          holdPointerPressed = true;
          syncHoldBtnUI();
        });
        const releaseHoldPointer = () => {
          if (!holdPointerPressed) return;
          holdPointerPressed = false;
          syncHoldBtnUI();
        };
        holdBtn.addEventListener('pointerup', releaseHoldPointer);
        holdBtn.addEventListener('pointerleave', releaseHoldPointer);
        holdBtn.addEventListener('pointercancel', releaseHoldPointer);

        holdBtn.onclick = () => {
          holdStill = !holdStill;
          TelegramBridge.haptic(holdStill ? 'medium' : 'light');
          syncHoldBtnUI();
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
        if (isDalgona) {
          const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 };
          if (Object.prototype.hasOwnProperty.call(map, e.code) && typeof gameModule.selectTin === 'function') {
            if (gameModule.selectTin(map[e.code])) {
              TelegramBridge.haptic('medium');
              if (dalgonaSelectOverlayEl) dalgonaSelectOverlayEl.hidden = true;
            }
          }
          return;
        }
        if (isGlassBridge) {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
            e.preventDefault();
            if (!e.repeat && preRoundRemainingSec <= 0) pendingGlassLeft = true;
          } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
            e.preventDefault();
            if (!e.repeat && preRoundRemainingSec <= 0) pendingGlassRight = true;
          }
          return;
        }
        if (isSquidArena) {
          if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
            e.preventDefault();
          }
          if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
            const gids = ['vips_dagger', 'iron_resolve', 'shadow_feint'];
            const pick = gids[Number(e.code.slice(-1)) - 1];
            if (typeof gameModule.selectGambit === 'function') gameModule.selectGambit(pick);
            return;
          }
          if (e.code === 'Space' || e.code === 'KeyJ') {
            e.preventDefault();
            if (!e.repeat) pendingArenaStrike = true;
          } else if (e.code === 'KeyL') {
            if (!e.repeat) pendingArenaDash = true;
          }
          keysDown.add(e.code);
          return;
        }
        if (isTugOfWar && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          if (!e.repeat) fireTowPullPress('kbd');
          return;
        }
        if (e.code === 'Space') {
          e.preventDefault();
          holdStill = true;
          holdPointerPressed = true;
          syncHoldBtnUI?.();
          return;
        }
        if (isRhythm) {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') pendingRhythmTap = 'left';
          else if (e.code === 'ArrowRight' || e.code === 'KeyD') pendingRhythmTap = 'right';
        }
        keysDown.add(e.code);
      };

      const onKeyUp = (e) => {
        if (isLightsOut || isSquidArena) {
          keysDown.delete(e.code);
          return;
        }
        if (isScreenSpace) return;
        if (isTugOfWar && (e.code === 'Space' || e.code === 'Enter')) {
          releaseTowPullPress('kbd');
          return;
        }
        if (e.code === 'Space') {
          holdStill = false;
          holdPointerPressed = false;
          syncHoldBtnUI?.();
        }
        keysDown.delete(e.code);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      cleanupListeners = () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        if (onCanvasPointerDown) canvas.removeEventListener('pointerdown', onCanvasPointerDown);
        if (onCanvasPointerMove) canvas.removeEventListener('pointermove', onCanvasPointerMove);
        if (onCanvasPointerUp) {
          canvas.removeEventListener('pointerup', onCanvasPointerUp);
          canvas.removeEventListener('pointercancel', onCanvasPointerUp);
          canvas.removeEventListener('pointerleave', onCanvasPointerUp);
        }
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
        const dpr = PerfConfig.getClampedDpr();
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        renderScale = computeArenaRenderScale(cssW, cssH);
        arenaCtx.screenW = cssW;
        arenaCtx.screenH = cssH;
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
      let prevTowCycleText = '';
      let prevTowTimerText = '';
      let prevTowScoreA = '';
      let prevTowScoreB = '';
      let prevTowKnotPct = -999;
      let prevTowLocalCycle = -1;
      let prevTowLocalTotal = -1;
      let prevTowLastTapSeq = -1;
      let prevTowFallState = null;
      let prevDalgonaSelectText = '';
      let prevDalgonaFeedKey = '';
      let prevGlassFeedKey = '';
      let prevLightsFeedKey = '';
      let prevLightsNoisePct = -1;
      let prevLightsPanicPct = -1;
      let prevLightsStamPct = -1;
      let prevLightsDecreeKey = '';
      let prevLightsBadge = '';
      let prevLightsGapText = '';
      let prevHeatPct = -1;
      let prevCrackPct = -1;
      let prevProgPct = -1;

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
        const scaleX = MINIMAP_PX / worldW;
        const scaleY = MINIMAP_PX / worldH;

        if (isRedLight) {
          mbctx.fillStyle = COURTYARD_PALETTE.sandBase;
          mbctx.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);
          mbctx.fillStyle = COURTYARD_PALETTE.skyMid;
          mbctx.fillRect(0, 0, MINIMAP_PX, Math.max(4, Math.round(finishY * scaleY)));
          mbctx.fillStyle = COURTYARD_PALETTE.wallBase;
          mbctx.fillRect(0, 0, 2, MINIMAP_PX);
          mbctx.fillRect(MINIMAP_PX - 2, 0, 2, MINIMAP_PX);
          mbctx.fillStyle = COURTYARD_PALETTE.chalkRed;
          mbctx.fillRect(0, Math.round(finishY * scaleY), MINIMAP_PX, 2);
          mbctx.fillStyle = COURTYARD_PALETTE.chalkWhite;
          mbctx.fillRect(0, Math.round(finishY * scaleY) + 1, MINIMAP_PX, 1);
        } else {
          mbctx.fillStyle = '#0B0E14';
          mbctx.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);
          mbctx.fillStyle = '#FFFFFF';
          mbctx.fillRect(0, Math.round(finishY * scaleY), MINIMAP_PX, 2);
        }

        for (let i = 0; i < crowd.players.length; i++) {
          const p = crowd.players[i];
          if (p.isLocal) continue;
          mbctx.fillStyle = p.alive ? '#009E5B' : '#A61E2A';
          mbctx.fillRect((p.x * scaleX) | 0, (p.y * scaleY) | 0, 2, 2);
        }

        const lx = (crowd.localPlayer.x * scaleX) | 0;
        const ly = (crowd.localPlayer.y * scaleY) | 0;
        mbctx.fillStyle = '#000000';
        mbctx.fillRect(lx - 2, ly - 2, 5, 5);
        mbctx.fillStyle = '#FFFFFF';
        mbctx.fillRect(lx - 1, ly - 1, 3, 3);

        mbctx.strokeStyle = isRedLight ? 'rgba(11, 14, 20, 0.8)' : 'rgba(255, 255, 255, 0.55)';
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
          const adaptiveMode = stepAdaptiveQuality(
            aq,
            displayedFps,
            fpsSampleAccum,
            tunables.adaptiveFpsThreshold
          );
          const nextMode = PerfConfig.isLiteMode() ? 'LOW' : adaptiveMode;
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
        const pullTapNow = pendingPullTap;
        pendingPullTap = false;
        const glassLeftNow = pendingGlassLeft;
        pendingGlassLeft = false;
        const glassRightNow = pendingGlassRight;
        pendingGlassRight = false;
        const justDownNow = pointerJustDown;
        pointerJustDown = false;
        const justUpNow = pointerJustUp;
        pointerJustUp = false;

        // Synchronized Pre-Round Countdown Gate (ALL games lock controls until 0; Dalgona uses its 5s shape select instead)
        const inPreRound = preRoundRemainingSec > 0;
        if (inPreRound) {
          preRoundRemainingSec = Math.max(0, preRoundRemainingSec - dt);
          const whole = Math.ceil(preRoundRemainingSec);
          if (whole !== preRoundPrevWhole) {
            preRoundPrevWhole = whole;
            if (preroundNumEl) {
              preroundNumEl.textContent = whole > 0 ? String(whole) : 'GO!';
              const cls = whole <= 3 ? 'is-red' : whole <= Math.ceil(preRoundTotalSec * 0.6) ? 'is-yellow' : '';
              preroundNumEl.className = `preround-num ${cls}`;
            }
            if (preroundLabelEl) {
              preroundLabelEl.textContent = whole > 0 ? 'GET READY!' : 'ROUND START!';
            }
            const lit = Math.ceil((preRoundRemainingSec / preRoundTotalSec) * preroundSegs.length);
            const segCls = whole <= 3 ? 'is-red' : whole <= Math.ceil(preRoundTotalSec * 0.6) ? 'is-yellow' : 'is-green';
            for (let s = 0; s < preroundSegs.length; s++) {
              preroundSegs[s].className = s < lit ? `preround-seg ${segCls}` : 'preround-seg';
            }
          }
          if (preRoundRemainingSec <= 0) {
            preRoundGoUntilMs = now + 550;
            if (btnTowPullEl) btnTowPullEl.disabled = false;
            TelegramBridge.haptic('success');
          }
        } else if (preroundOverlayEl && !preroundOverlayEl.hidden && now >= preRoundGoUntilMs) {
          preroundOverlayEl.hidden = true;
        }

        const effectiveMoveX = inPreRound ? 0 : moveX;
        const effectiveMoveY = inPreRound ? 0 : moveY;
        const effectiveRhythmTap = inPreRound ? null : tapNow;
        const effectivePullTap = inPreRound ? false : pullTapNow;

        inputBuffer.recordIfDue(dt, effectiveMoveX, effectiveMoveY, holdStill || inPreRound, Date.now(), (pkt) => {
          bridge?.sendInput(pkt);
        });

        const zoom = renderScale / PLAYER_WORLD_SCALE;
        const viewWorldW = cssW / zoom;
        const viewWorldH = cssH / zoom;
        arenaCtx.viewWorldW = viewWorldW;
        arenaCtx.viewWorldH = viewWorldH;

        if (!inPreRound && !holdStill && Math.hypot(effectiveMoveX, effectiveMoveY) > 0.05) {
          emotePlayer.cancelOnMoveOrRoundStart('local');
        }

        const dashNow = pendingArenaDash;
        pendingArenaDash = false;
        const strikeNow = pendingArenaStrike;
        pendingArenaStrike = false;

        if (!inPreRound) {
          gameModule.update(dt, {
            moveX: effectiveMoveX,
            moveY: effectiveMoveY,
            holdStill,
            overrideSpeed,
            rhythmTap: effectiveRhythmTap,
            pullTap: effectivePullTap,
            pointerX,
            pointerY,
            pointerDown,
            pointerJustDown: justDownNow,
            pointerJustUp: justUpNow,
            leftTap: glassLeftNow,
            rightTap: glassRightNow,
            sprint: sprintHeldBtn || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
            arenaDash: dashNow,
            arenaStrike: strikeNow,
            arenaGuard: arenaGuardHeldBtn || keysDown.has('KeyK') || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
          });
        }
        particles.update(dt);

        const halfP = PLAYER_SIZE / 2;
        const targetX = crowd.localPlayer.x + halfP;
        const targetY = isTugOfWar ? Math.round(worldH / 2) : crowd.localPlayer.y + halfP;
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

        let visCount = 0;
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.imageSmoothingEnabled = false;

          let metrics;
          if (isScreenSpace) {
            gameModule.render(ctx, arenaCtx.camera);
            metrics = gameModule.getMetrics();
          } else {
            if (isRedLight && courtyard) {
            if (!sandPattern) {
              sandPattern = ctx.createPattern(courtyard.sandTile, 'repeat');
            }
            if (!skyPattern) {
              skyPattern = ctx.createPattern(courtyard.skyTile, 'repeat-x');
            }
            ctx.save();
            ctx.scale(zoom, zoom);
            ctx.translate(-camLeft, -camTop);

            // Sunlit golden-tan sandy dirt ground
            ctx.fillStyle = sandPattern || COURTYARD_PALETTE.sandBase;
            ctx.fillRect(camLeft, camTop, viewWorldW, viewWorldH);

            // Subtle faint chalk lane dashes guiding runners north toward the doll
            ctx.fillStyle = 'rgba(248, 244, 234, 0.28)';
            const laneXs = [worldW * 0.28, worldW * 0.5, worldW * 0.72];
            for (let li = 0; li < laneXs.length; li++) {
              const lx = Math.round(laneXs[li]) - 2;
              if (lx + 6 < camLeft || lx - 2 > camLeft + viewWorldW) continue;
              const startDash = Math.max(finishY + 48, Math.floor(camTop / 96) * 96);
              const endDash = Math.min(worldH - 120, camTop + viewWorldH + 96);
              for (let dy = startDash; dy < endDash; dy += 96) {
                ctx.fillRect(lx, dy, 4, 28);
              }
            }

            // Iconic painted warehouse sky wall backdrop behind the finish line
            if (camTop < courtyard.skyH + 4) {
              if (camTop < 0) {
                ctx.fillStyle = COURTYARD_PALETTE.skyTop;
                ctx.fillRect(camLeft, camTop, viewWorldW, Math.ceil(-camTop) + 2);
              }
              ctx.fillStyle = skyPattern || COURTYARD_PALETTE.skyMid;
              ctx.fillRect(0, 0, worldW, courtyard.skyH);
            }

            // Thick white-and-red painted chalk finish line stretching across the courtyard
            if (camTop <= finishY + 34 && camTop + viewWorldH >= finishY - 24) {
              ctx.drawImage(courtyard.finishLine, 0, finishY - 14);
            }

            // Tall sunlit sandstone/concrete perimeter walls framing top, left, right & bottom
            drawSandstoneWalls(ctx, worldW, worldH, camLeft, camTop, viewWorldW, viewWorldH, courtyard.skyH);

            // Giant gnarled pixel-art dead tree centered right behind the Watcher Doll
            if (camTop < finishY + 120) {
              const treeW = 232;
              const treeH = 188;
              const treeX = Math.round(DOLL_X - treeW / 2);
              const treeY = Math.max(8, Math.round(finishY - treeH - 2));
              ctx.drawImage(courtyard.deadTree, treeX, treeY, treeW, treeH);

              // Flanking Pink-Jumpsuit Masked Guards holding rifles/motion scanners
              const gW = 48;
              const gH = 64;
              const gY = Math.round(finishY - gH - 6);
              const guardSpan = roundSpec?.doubleDoll ? 300 : 128;
              // Soft ground shadows directly behind chalk finish line
              ctx.fillStyle = 'rgba(58, 38, 18, 0.30)';
              ctx.fillRect(DOLL_X - guardSpan - 18, finishY - 14, 36, 8);
              ctx.fillRect(DOLL_X + guardSpan - 18, finishY - 14, 36, 8);
              // Left guard (triangle mask, rifle aimed right/center)
              ctx.drawImage(
                courtyard.guardTriLeft,
                Math.round(DOLL_X - guardSpan - gW / 2),
                gY,
                gW,
                gH
              );
              // Right guard (triangle mask, rifle aimed left/center)
              ctx.drawImage(
                courtyard.guardTriRight,
                Math.round(DOLL_X + guardSpan - gW / 2),
                gY,
                gW,
                gH
              );
            }

            // Side-wall Pink Masked Guards standing watch along the sandstone perimeter
            for (let gy = finishY + 140; gy < worldH - 120; gy += 380) {
              if (gy + 68 < camTop || gy - 20 > camTop + viewWorldH) continue;
              if (camLeft <= 120) {
                ctx.fillStyle = 'rgba(58, 38, 18, 0.25)';
                ctx.fillRect(42, gy + 50, 28, 6);
                ctx.drawImage(courtyard.guardSqLeft, 36, gy, 39, 52);
              }
              if (camLeft + viewWorldW >= worldW - 120) {
                ctx.fillStyle = 'rgba(58, 38, 18, 0.25)';
                ctx.fillRect(worldW - 70, gy + 50, 28, 6);
                ctx.drawImage(courtyard.guardCirRight, worldW - 75, gy, 39, 52);
              }
            }
            ctx.restore();
          } else {
            if (!floorPattern) {
              floorPattern = ctx.createPattern(floorTile, 'repeat');
            }
            ctx.save();
            ctx.scale(zoom, zoom);
            ctx.translate(-camLeft, -camTop);
            ctx.fillStyle = floorPattern || '#0B0E14';
            ctx.fillRect(camLeft, camTop, viewWorldW, viewWorldH);

            // △ ○ □ pixel floor motifs along arena lane (skipped in Tug of War pit)
            if (!isTugOfWar) {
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
          }

          gameModule.render(ctx, {
            camLeft,
            camTop,
            viewWorldW,
            viewWorldH,
            zoom,
          });

          const cullFactor = arenaCtx.qualityMode === 'LOW' ? 0.7 : 1.0;
          metrics = gameModule.getMetrics();
          const padWorld = 32;
          spatialGrid.queryRectInto(
            camLeft - padWorld,
            camTop - padWorld,
            camLeft + viewWorldW + padWorld,
            camTop + viewWorldH + padWorld,
            gridCandidates
          );
          visCount = cullVisiblePlayersInto(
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

          const drawSize = Math.round(16 * renderScale);
          const nowWallMs = Date.now();
          const shadowPadX = Math.round(drawSize * 0.22);
          const shadowW = Math.round(drawSize * 0.56);

          // Pass A: subtle flat pixel shadows under feet (zero box outlines)
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            if (!p.alive) continue;
            const sx = ((p.x - camLeft) * zoom) | 0;
            const sy = ((p.y - camTop) * zoom) | 0;
            ctx.fillRect(sx + shadowPadX, sy + drawSize - 2, shadowW, 2);
          }

          const maxRivals = PerfConfig.getMaxVisibleRivals();
          let rivalsDrawn = 0;

          // Pass B: pre-baked 16x16 1:1 sprites (walk, idle bob/blink, 3-stage fall, on-body emotes, Tug of War poses)
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            if (!p.isLocal) {
              if (rivalsDrawn >= maxRivals) continue;
              rivalsDrawn += 1;
            }
            const sx = ((p.x - camLeft) * zoom) | 0;
            const sy = ((p.y - camTop) * zoom) | 0;

            if (isTugOfWar && typeof gameModule.getPlayerSprite === 'function') {
              const towSpr = gameModule.getPlayerSprite(p, now, drawSize);
              if (p.alive) {
                const footCol = p.towTeam === 'A' ? '#00B86B' : '#FF2D7A';
                ctx.fillStyle = footCol;
                ctx.fillRect(sx + shadowPadX, sy + drawSize - 1, shadowW, 2);
              }
              ctx.drawImage(towSpr, sx, sy);
              if (p.isLocal && tunables.showLocalMarker) {
                drawLocalTriangleMarker(ctx, sx + (drawSize >> 1), sy - 4, p.survived ? '#00B86B' : '#FFB800');
              }
              continue;
            }

            if (!p.alive) {
              const age = Math.max(0, metrics.elapsedSimTime - p.deathTime);
              const stage = age < 0.14 ? 1 : age < 0.28 ? 2 : 3;
              const fade = Math.max(0, 1 - age);
              if (fade > 0.02) {
                const fallSpr = getScaledFallSprite(p.config, p.facing, stage, drawSize);
                ctx.globalAlpha = fade;
                ctx.drawImage(fallSpr, sx, sy);
                if (age < 0.48) {
                  const puffStage = age < 0.16 ? 0 : age < 0.32 ? 1 : 2;
                  const puffSpr = getEliminationPuffSprite(puffStage, drawSize, p.config.bodyColor);
                  if (puffSpr) {
                    ctx.drawImage(puffSpr, sx, sy - Math.round(drawSize * 0.14));
                  }
                }
                ctx.globalAlpha = 1;
              }
              continue;
            }

            const emoteId = p.isLocal ? 'local' : p.id;
            const activeEmote = emotePlayer.getActiveEntry(emoteId, nowWallMs);
            if (activeEmote) {
              drawEmoteOnCharacter(
                ctx,
                sx,
                sy,
                drawSize,
                p.config,
                p.facing,
                activeEmote.emote,
                activeEmote.elapsedMs
              );
            } else if ((p.velSpeed || 0) > 4) {
              const walkSpr = getScaledWalkSprite(p.config, p.facing, p.walkFrame || 0, drawSize);
              ctx.drawImage(walkSpr, sx, sy);
            } else {
              const seed = p.animSeed || 0;
              const idleFrame = Math.floor((now + seed) / 520) % 2;
              const blink = ((now + seed) % 3400) > 3240;
              const idleSpr = getScaledIdleSprite(p.config, p.facing, idleFrame, blink, drawSize);
              ctx.drawImage(idleSpr, sx, sy);
            }

            if (p.isLocal && tunables.showLocalMarker) {
              const markerColor = p.survived ? '#00B86B' : holdStill ? '#FFFFFF' : '#FFB800';
              drawLocalTriangleMarker(ctx, sx + (drawSize >> 1), sy - 4, markerColor);
            }
          }

          // Pass C: pooled confetti & trail sparks (max 80, 40 LOW)
          particles.render(ctx, camLeft, camTop, viewWorldW, viewWorldH, zoom);
          } // end !isScreenSpace

          // Dirty-checked HUD DOM updates
          if (aliveEl && metrics.aliveCount !== prevAlive) {
            prevAlive = metrics.aliveCount;
            aliveEl.textContent = String(metrics.aliveCount);
          }

          if (distEl) {
            let distText;
            if (isDalgona && typeof gameModule.getState === 'function') {
              const st = gameModule.getState();
              distText = `CUT ${Math.round((st.progress || 0) * 100)}%`;
            } else if (isGlassBridge && typeof gameModule.getState === 'function') {
              const st = gameModule.getState();
              distText = `STEP ${Math.max(0, st.step)}/${st.totalSteps}`;
            } else if (isLightsOut && typeof gameModule.getState === 'function') {
              const st = gameModule.getState();
              distText =
                st.hideoutPhase === 'gap'
                  ? `NO SHADOWS ${Math.max(1, Math.ceil(st.hideoutTimer))}S`
                  : st.frenzyActive
                  ? 'FRENZY!'
                  : `NOISE ${st.noiseLevel}%`;
            } else {
              const distM = Math.max(0, Math.round((crowd.localPlayer.y - finishY) / 10));
              distText = distM === 0 ? 'CROSSED!' : `FINISH ${distM}M`;
            }
            if (distText !== prevDistText) {
              prevDistText = distText;
              distEl.textContent = distText;
            }
          }

          if (timerValEl) {
            const sec = Math.max(0, Math.ceil(metrics.roundTimeRemaining));
            const mm = String(Math.floor(sec / 60)).padStart(2, '0');
            const ss = String(sec % 60).padStart(2, '0');
            const timerText = `${mm}:${ss}`;
            if (timerText !== prevTimerText) {
              prevTimerText = timerText;
              timerValEl.textContent = timerText;
            }
          }

          const banner = gameModule.getBannerState();
          if (banner.text !== prevBannerText) {
            prevBannerText = banner.text;
            const isRedLightRound = roundSpec.gameId === 'red_light';
            const bIcon = isRedLightRound
              ? WatcherDollSprite({
                  state:
                    banner.phase === 'red'
                      ? 'red'
                      : banner.phase === 'transition'
                      ? 'warning'
                      : 'green',
                  size: 24,
                })
              : banner.phase === 'red'
              ? renderPixelIcon('lock', '#FFFFFF', 14)
              : banner.phase === 'transition'
              ? renderPixelIcon('warning', '#0B0E14', 14)
              : renderPixelIcon('play', '#FFFFFF', 14);
            bannerEl.innerHTML = `${bIcon}<span>${banner.text}</span>`;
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
          if (timerDotEl) {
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
          }

          // Tug of War gauge + dirty-checked scoreboard/rope HUD
          if (isTugOfWar && typeof gameModule.getTugOfWarState === 'function') {
            if (towGaugeCtx) {
              gameModule.renderGauge(towGaugeCtx, 128, 128);
            }
            const tw = gameModule.getTugOfWarState();
            if (towTeamANameEl && towTeamANameEl.textContent !== tw.teamAName) {
              towTeamANameEl.textContent = tw.teamAName;
              towTeamANameEl.style.color = tw.teamAColor;
            }
            if (towTeamBNameEl && towTeamBNameEl.textContent !== tw.teamBName) {
              towTeamBNameEl.textContent = tw.teamBName;
              towTeamBNameEl.style.color = tw.teamBColor;
            }
            const cycText = `CYCLE ${tw.cycle}/${tw.totalCycles}`;
            if (towCycleLabelEl && cycText !== prevTowCycleText) {
              prevTowCycleText = cycText;
              towCycleLabelEl.textContent = cycText;
            }
            const tSec = Math.max(0, Math.ceil(tw.phaseTimerSec));
            const tText = `${tSec}S`;
            if (towTimerBigEl && tText !== prevTowTimerText) {
              prevTowTimerText = tText;
              towTimerBigEl.textContent = tText;
              const frac = tw.phaseDurationSec > 0 ? tw.phaseTimerSec / tw.phaseDurationSec : 0;
              const lit = Math.ceil(frac * towTimerSegs.length);
              const segCls = frac > 0.5 ? 'is-green' : frac > 0.25 ? 'is-yellow' : 'is-red';
              for (let s = 0; s < towTimerSegs.length; s++) {
                towTimerSegs[s].className = s < lit ? `tow-timer-seg ${segCls}` : 'tow-timer-seg';
              }
            }
            const sAText = tw.scoresHidden ? '???' : String(tw.teamAScore);
            if (towTeamAScoreEl && sAText !== prevTowScoreA) {
              prevTowScoreA = sAText;
              towTeamAScoreEl.textContent = sAText;
            }
            const sBText = tw.scoresHidden ? '???' : String(tw.teamBScore);
            if (towTeamBScoreEl && sBText !== prevTowScoreB) {
              prevTowScoreB = sBText;
              towTeamBScoreEl.textContent = sBText;
            }
            const knotPct = Math.max(5, Math.min(95, Math.round(50 + tw.ropeNormPct * 0.45)));
            if (towRopeKnotEl && knotPct !== prevTowKnotPct) {
              prevTowKnotPct = knotPct;
              towRopeKnotEl.style.left = `${knotPct}%`;
            }
            if (towLocalCycleEl && tw.localCycleScore !== prevTowLocalCycle) {
              prevTowLocalCycle = tw.localCycleScore;
              towLocalCycleEl.textContent = String(tw.localCycleScore);
            }
            if (towLocalTotalEl && tw.localTotalScore !== prevTowLocalTotal) {
              prevTowLocalTotal = tw.localTotalScore;
              towLocalTotalEl.textContent = String(tw.localTotalScore);
            }
            if (btnTowPullEl && tw.localFallen !== prevTowFallState) {
              prevTowFallState = tw.localFallen;
              btnTowPullEl.classList.toggle('is-fallen', tw.localFallen);
              btnTowPullEl.textContent = tw.localFallen ? 'SLIPPED!' : 'PULL!';
            }
            const evTow = gameModule.consumeTapEvent?.();
            if (evTow && evTow.seq !== prevTowLastTapSeq) {
              prevTowLastTapSeq = evTow.seq;
              if (towLastTapEl) {
                towLastTapEl.textContent = evTow.isMiss ? 'MISS!' : `${evTow.zone.toUpperCase()} +${evTow.points}`;
                towLastTapEl.style.color =
                  evTow.zone === 'gold' ? '#FFD700' : evTow.zone === 'green' ? '#00B86B' : evTow.zone === 'yellow' ? '#FFB800' : '#FF2D7A';
              }
              if (towGaugeFrameEl) {
                const cls = evTow.isMiss ? 'tow-flash-red' : evTow.zone === 'yellow' ? 'tow-flash-yellow' : 'tow-flash-green';
                towGaugeFrameEl.classList.remove('tow-flash-green', 'tow-flash-yellow', 'tow-flash-red');
                void towGaugeFrameEl.offsetWidth;
                towGaugeFrameEl.classList.add(cls);
                window.setTimeout(() => {
                  towGaugeFrameEl.classList.remove(cls);
                }, 220);
              }
            }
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

          // Dalgona Honeycomb dirty-checked HUD sync
          if (isDalgona && typeof gameModule.getState === 'function') {
            const ds = gameModule.getState();
            if (dalgonaSelectOverlayEl) {
              const showSelect = ds.phase === 'select';
              if (dalgonaSelectOverlayEl.hidden === showSelect) {
                dalgonaSelectOverlayEl.hidden = !showSelect;
              }
              if (showSelect && dalgonaSelectTimerEl) {
                const txt = `${Math.max(0, ds.selectTimeLeft).toFixed(1)}S`;
                if (txt !== prevDalgonaSelectText) {
                  prevDalgonaSelectText = txt;
                  dalgonaSelectTimerEl.textContent = txt;
                }
              }
            }
            const heatPct = Math.round((ds.needleHeat || 0) * 100);
            if (heatPct !== prevHeatPct) {
              prevHeatPct = heatPct;
              if (dalgonaHeatFillEl) {
                dalgonaHeatFillEl.style.width = `${heatPct}%`;
                dalgonaHeatFillEl.classList.toggle('is-overheat', heatPct > 72);
              }
              if (dalgonaHeatValEl) dalgonaHeatValEl.textContent = heatPct > 72 ? 'COOL!' : `${heatPct}%`;
              if (dalgonaHeatLabelEl) dalgonaHeatLabelEl.style.color = heatPct > 72 ? '#FF2D7A' : '';
            }
            const crackPct = Math.round(ds.crackMeter || 0);
            if (crackPct !== prevCrackPct) {
              prevCrackPct = crackPct;
              if (dalgonaCrackFillEl) dalgonaCrackFillEl.style.width = `${crackPct}%`;
              if (dalgonaCrackValEl) dalgonaCrackValEl.textContent = `${crackPct}%`;
            }
            const progPct = Math.round((ds.progress || 0) * 100);
            if (progPct !== prevProgPct) {
              prevProgPct = progPct;
              if (dalgonaProgFillEl) dalgonaProgFillEl.style.width = `${progPct}%`;
              if (dalgonaProgValEl) dalgonaProgValEl.textContent = `${progPct}%`;
            }
            if (dalgonaFeedEl && Array.isArray(ds.rivalFeed)) {
              const fk = ds.rivalFeed.map((f) => f.text).join('|');
              if (fk !== prevDalgonaFeedKey) {
                prevDalgonaFeedKey = fk;
                dalgonaFeedEl.innerHTML = ds.rivalFeed
                  .slice(0, 2)
                  .map((f) => `<span class="dalgona-feed-item is-${f.kind}">${f.text}</span>`)
                  .join('');
              }
            }
          }

          // Glass Bridge live feed sync
          if (isGlassBridge && typeof gameModule.getState === 'function') {
            const gs = gameModule.getState();
            if (glassFeedEl && Array.isArray(gs.feed)) {
              const fk = gs.feed.map((f) => f.text).join('|');
              if (fk !== prevGlassFeedKey) {
                prevGlassFeedKey = fk;
                glassFeedEl.innerHTML = gs.feed
                  .slice(0, 2)
                  .map((f) => `<span class="dalgona-feed-item is-${f.kind}">${f.text}</span>`)
                  .join('');
              }
            }
          }

          // Lights Out live stealth, noise, panic, gap countdown & stacked kill-feed sync
          if (isLightsOut && typeof gameModule.getState === 'function') {
            const ls = gameModule.getState();
            const np = Math.round(ls.noiseLevel || 0);
            if (np !== prevLightsNoisePct) {
              prevLightsNoisePct = np;
              if (lightsNoiseFillEl) {
                lightsNoiseFillEl.style.width = `${np}%`;
                lightsNoiseFillEl.classList.toggle('is-loud', np > 40);
              }
              if (lightsNoiseValEl) lightsNoiseValEl.textContent = `${np}%`;
            }
            const pp = Math.round(ls.panicLevel || 0);
            if (pp !== prevLightsPanicPct) {
              prevLightsPanicPct = pp;
              if (lightsPanicFillEl) {
                lightsPanicFillEl.style.width = `${pp}%`;
                lightsPanicFillEl.classList.toggle('is-critical', pp >= 72);
              }
              if (lightsPanicValEl) lightsPanicValEl.textContent = `${pp}%`;
            }
            const sp = Math.round(ls.staminaLevel ?? 100);
            if (sp !== prevLightsStamPct) {
              prevLightsStamPct = sp;
              if (lightsStamFillEl) {
                lightsStamFillEl.style.width = `${sp}%`;
                lightsStamFillEl.classList.toggle('is-low', sp <= 25);
              }
              if (lightsStamValEl) lightsStamValEl.textContent = `${sp}%`;
            }
            if (lightsDecreeBannerEl) {
              const dec = ls.activeDecree;
              const dk = dec ? `${dec.id}:${Math.max(1, Math.ceil(dec.remaining))}` : '';
              if (dk !== prevLightsDecreeKey) {
                prevLightsDecreeKey = dk;
                lightsDecreeBannerEl.hidden = !dec;
                if (dec) {
                  if (lightsDecreeTitleEl) {
                    lightsDecreeTitleEl.textContent = `PA DECREE: ${dec.title} · ${Math.max(1, Math.ceil(dec.remaining))}S`;
                  }
                  if (lightsDecreeSubEl) {
                    lightsDecreeSubEl.textContent = dec.subtitle;
                  }
                }
              }
            }
            if (lightsGapPillEl) {
              const showGap = ls.hideoutPhase === 'gap' && ls.phase === 'play';
              lightsGapPillEl.hidden = !showGap;
              if (showGap) {
                const gapTxt = `NEXT SHADOWS IN: ${Math.max(1, Math.ceil(ls.hideoutTimer))}S`;
                if (gapTxt !== prevLightsGapText) {
                  prevLightsGapText = gapTxt;
                  lightsGapPillEl.textContent = gapTxt;
                }
              } else {
                prevLightsGapText = '';
              }
            }
            const badgeText = ls.blockedByOccupied
              ? 'OCCUPIED'
              : ls.hidden
              ? 'HIDDEN'
              : ls.frenzyActive
              ? 'FRENZY!'
              : ls.tensionLevel > 0.65
              ? 'DANGER!'
              : np > 35
              ? 'NOISY!'
              : 'QUIET';
            if (badgeText !== prevLightsBadge && lightsStealthBadgeEl) {
              prevLightsBadge = badgeText;
              lightsStealthBadgeEl.textContent = badgeText;
              lightsStealthBadgeEl.className = `lights-stealth-badge ${
                badgeText === 'HIDDEN'
                  ? 'is-hidden'
                  : badgeText === 'DANGER!' || badgeText === 'FRENZY!' || badgeText === 'OCCUPIED'
                  ? 'is-danger'
                  : badgeText === 'NOISY!'
                  ? 'is-noisy'
                  : ''
              }`;
            }
            if (lightsFeedEl && Array.isArray(ls.feed)) {
              const fk = ls.feed.map((f) => `${f.id || f.text}`).join('|');
              if (fk !== prevLightsFeedKey) {
                prevLightsFeedKey = fk;
                lightsFeedEl.innerHTML = ls.feed
                  .slice(0, 4)
                  .map(
                    (f, idx) =>
                      `<div class="lights-feed-item is-${f.kind}" style="opacity:${Math.max(
                        0.45,
                        1 - idx * 0.16
                      ).toFixed(2)};">${f.text}</div>`
                  )
                  .join('');
              }
            }
          }

          // Apex Court dual VS HP, Stamina, Roles, Chalk Strikes & Gambit Overlay sync
          if (isSquidArena && typeof gameModule.getState === 'function') {
            const fs = gameModule.getState();
            if (vsLocalHpEl) vsLocalHpEl.style.width = `${Math.max(0, fs.localHp)}%`;
            if (vsRivalHpEl) vsRivalHpEl.style.width = `${Math.max(0, fs.rivalHp)}%`;
            if (vsLocalStamEl) vsLocalStamEl.style.width = `${Math.max(0, fs.localStamina)}%`;
            if (vsRivalStamEl) vsRivalStamEl.style.width = `${Math.max(0, fs.rivalStamina)}%`;
            if (vsLocalRoleEl) {
              const lr = fs.localRole === 'attacker' ? 'ATK' : 'DEF';
              vsLocalRoleEl.textContent = lr;
              vsLocalRoleEl.className = `vs-role-badge ${lr === 'ATK' ? 'is-atk' : 'is-def'}`;
            }
            if (vsRivalRoleEl) {
              const rr = fs.rivalRole === 'attacker' ? 'ATK' : 'DEF';
              vsRivalRoleEl.textContent = rr;
              vsRivalRoleEl.className = `vs-role-badge ${rr === 'ATK' ? 'is-atk' : 'is-def'}`;
            }
            if (vsStrikesValEl) {
              vsStrikesValEl.textContent = `${fs.chalkStrikes || 0}/${fs.maxChalkStrikes || 3} OUT`;
            }
            if (gambitOverlayEl) {
              const showG = fs.phase === 'gambit' || fs.phase === 'reveal';
              gambitOverlayEl.hidden = !showG;
              if (showG) {
                if (gambitHeadEl) {
                  gambitHeadEl.textContent =
                    fs.phase === 'reveal'
                      ? 'REVEALED! BRACE FOR IMPACT!'
                      : `SECRET GAMBIT · ${Math.max(1, Math.ceil(fs.gambitTimeLeft))}S`;
                }
                if (gambitFootEl && fs.phase === 'reveal') {
                  const nm = (id) =>
                    id === 'vips_dagger' ? "VIP'S DAGGER" : id === 'iron_resolve' ? 'IRON RESOLVE' : 'SHADOW FEINT';
                  gambitFootEl.textContent = `YOU: ${nm(fs.localGambit)}  VS  #218: ${nm(fs.rivalGambit)}`;
                }
              }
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
          if (!isTugOfWar && !isScreenSpace && mctx) {
            const mmInterval =
              arenaCtx.qualityMode === 'LOW' ? minimapLowInterval : minimapNormalInterval;
            minimapAccum += dt;
            if (minimapAccum >= mmInterval) {
              minimapAccum = 0;
              redrawMinimapBuffer(camLeft, camTop, viewWorldW, viewWorldH);
            }
          }
        }

        // Check round end
        const roundRes = gameModule.getRoundResult();
        if (roundRes && !roundEndedHandled) {
          roundEndedHandled = true;
          const activeSession = TournamentManager.getActiveSession();

          if (isPractice && !activeSession) {
            if (roundRes.survived) {
              TelegramBridge.haptic('success');
              bannerEl.textContent = 'PRACTICE CLEARED!';
              showToast('PRACTICE CLEARED! NO STARS RISKED', 'gold');
              victoryNavigateTimer = window.setTimeout(() => {
                nav.go('home');
              }, 1100);
            } else {
              TelegramBridge.haptic('error');
              if (deathSpriteCanvas) {
                const elimEm = getEmoteById(Inventory.getEquippedId('emote_elimination') || 'emote_elim_fall');
                if (stopDeathEmote) stopDeathEmote();
                stopDeathEmote = startEmotePreviewLoop(deathSpriteCanvas, () => GameState.character, elimEm, {
                  scale: 5,
                  showNumber: true,
                  glowColor: () => Inventory.getPrimarySetGlowColor(),
                });
              }
              container.querySelector('#deathStatsLine').textContent =
                `PRACTICE · ${roundSpec.name || roundSpec.gameId.toUpperCase()} · ${Number(roundRes.survivedSeconds || 0).toFixed(1)}S`;
              container.querySelector('#deathRankLine').textContent = 'FREE TRAINING · NO STARS LOST';
              container.querySelector('#deathReasonLine').textContent =
                `Reason: ${roundRes.killedBy || 'Eliminated'}`;
              const shareBtn = container.querySelector('#btnDeathShare');
              const contBtn = container.querySelector('#btnDeathContinue');
              shareBtn.innerHTML = `${renderPixelIcon('home', '#FFFFFF', 14)}<span>HOME</span>`;
              contBtn.innerHTML = `${renderPixelIcon('repeat', '#FFFFFF', 14)}<span>RETRY</span>`;
              shareBtn.onclick = () => nav.go('home');
              contBtn.onclick = () => nav.go('arena', { roundSpec });
              deathOverlay.hidden = false;
            }
          } else if (activeSession) {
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
                    scale: 5,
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
                  scale: 5,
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
