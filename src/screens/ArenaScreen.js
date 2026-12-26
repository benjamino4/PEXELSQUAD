/**
 * ArenaScreen.js — Hosts the 2400x2400 top-down Canvas 2D arena, pre-rendered
 * floor grid, 80x80 5Hz minimap, adaptive Q (LOW/NORMAL), 120-particle pool,
 * Joystick (Red Light) or LEFT/RIGHT tap buttons (Rhythm Sprint), Death Card
 * overlay, and live debug HUD ("FPS · Visible · Alive · Round · Q").
 */

import {
  CAMERA_LERP,
  FINISH_Y,
  MAX_PLAYERS,
  MINIMAP_UPDATE_INTERVAL,
  PLAYER_SIZE,
  PLAYER_WORLD_SCALE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants.js';
import {
  formatPlayerNumber,
  getScaledCharacterSprite,
  renderCharacter,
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
import { createParticlePool } from '../engine/ParticlePool.js';
import { GameRegistry } from '../games/GameRegistry.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { createJoystick } from '../ui/Joystick.js';
import { openShareCardModal } from '../ui/ShareCard.js';

const MINIMAP_SIZE = 80;

function computeArenaRenderScale(cssW, cssH) {
  const byH = Math.floor(Math.max(240, cssH) / 260);
  const byW = Math.floor(Math.max(240, cssW) / 170);
  return Math.max(2, Math.min(4, Math.min(byH, byW)));
}

function createFloorTileCanvas() {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const ctx = tile.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#151B26';
    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 0, 1, 128);
    for (let y = 0; y < 128; y += 16) ctx.fillRect(0, y, 128, 1);
  }
  return tile;
}

export function ArenaScreen(container, nav, params = {}) {
  let rafId = null;
  let joystickCtrl = null;
  let activeModule = null;
  let cleanupListeners = null;
  let victoryNavigateTimer = null;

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
          <canvas id="arenaCanvas" class="arena-canvas" data-testid="arena-canvas"></canvas>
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
                    ▲ Finish 148m
                  </div>
                </div>

                <div class="hud-center">
                  <div class="hud-timer">
                    <span id="hudTimerDot" style="width:8px;height:8px;border-radius:50%;background:var(--accent-green);"></span>
                    <span id="hudTimerVal">00:${String(roundSpec.durationSec).padStart(2, '0')}</span>
                  </div>
                  <div class="hud-round" data-testid="hud-round">
                    R${roundSpec.round}/${totalRoundsLabel} · ${roundSpec.gameId === 'red_light' ? 'RED LIGHT' : 'RHYTHM'}
                  </div>
                </div>

                <canvas
                  id="minimapCanvas"
                  width="80"
                  height="80"
                  class="hud-minimap"
                  data-testid="arena-minimap"
                  aria-label="80x80 Arena Minimap"
                ></canvas>
              </div>

              <div class="hud-banner-wrap">
                <div class="hud-banner" id="hudBanner" data-testid="hud-banner">
                  🟢 GREEN LIGHT — RUN!
                </div>
              </div>
            </div>

            <div class="hud-bottom">
              ${
                isRhythm
                  ? `
                <div class="rhythm-controls">
                  <button type="button" class="rhythm-tap-btn" id="btnRhythmLeft" data-testid="rhythm-left-btn">
                    ◀ LEFT
                  </button>
                  <button type="button" class="rhythm-tap-btn" id="btnRhythmRight" data-testid="rhythm-right-btn">
                    RIGHT ▶
                  </button>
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
                        ? `<button type="button" class="px-btn px-btn--gold hud-btn-mini" id="btnFinishSpectate" data-testid="finish-spectate-btn">END SPECTATE</button>`
                        : ''
                    }
                    ${
                      debugQuery
                        ? `<button type="button" class="px-btn px-btn--pink hud-btn-mini" id="btnSpeedHack" data-testid="speed-hack-btn">⚡ HACK</button>`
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
              <div class="mono" style="font-size:11px;color:var(--text-muted);">
                PLAYER #${formatPlayerNumber(GameState.character.number)}
              </div>
              <h2 style="margin:0;font-size:26px;font-weight:900;color:var(--accent-pink);letter-spacing:0.06em;">
                ELIMINATED
              </h2>
              <canvas id="deathSpriteCanvas" class="pixelated" width="96" height="96"></canvas>
              <div class="px-card" style="width:100%;font-family:var(--font-mono);font-size:12px;">
                <div id="deathStatsLine">Round ${roundSpec.round} · Survived 0.0s</div>
                <div id="deathRankLine" style="color:var(--accent-gold);font-weight:800;">Rank #500 / 500</div>
                <div id="deathReasonLine" style="color:var(--accent-pink);">Killed by: Red Light</div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;">
                <button type="button" class="px-btn px-btn--pink" id="btnDeathShare" data-testid="death-share-btn">
                  📸 SHARE PNG
                </button>
                <button type="button" class="px-btn px-btn--green" id="btnDeathContinue" data-testid="death-continue-btn">
                  CONTINUE →
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      const canvas = container.querySelector('#arenaCanvas');
      const ctx = canvas.getContext('2d', { alpha: false });
      const minimapCanvas = container.querySelector('#minimapCanvas');
      const mctx = minimapCanvas.getContext('2d');
      const floorTile = createFloorTileCanvas();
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

      const deathOverlay = container.querySelector('#deathOverlay');
      const deathSpriteCanvas = container.querySelector('#deathSpriteCanvas');

      // Build Crowd + Arena Runtime State
      const defaultTotal = activeTourney
        ? Math.max(50, activeTourney.playersRemaining || 50)
        : GameState.season.playersRemaining || MAX_PLAYERS;
      const totalPlayers = Math.max(50, Math.min(MAX_PLAYERS, defaultTotal));
      const crowd = createCrowd(GameState.character, totalPlayers);
      const particles = createParticlePool(120);
      const simulator = createClientSimulator();
      const inputBuffer = createInputBuffer(120);
      const aq = createAdaptiveQualityState();

      const arenaCtx = {
        roundSpec,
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
            for (const sp of snapshot.players) {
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

      // Input state (joystick + keyboard + rhythm taps)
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
        const btnLeft = container.querySelector('#btnRhythmLeft');
        const btnRight = container.querySelector('#btnRhythmRight');
        btnLeft.onpointerdown = (e) => {
          e.preventDefault();
          pendingRhythmTap = 'left';
        };
        btnRight.onpointerdown = (e) => {
          e.preventDefault();
          pendingRhythmTap = 'right';
        };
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

      const onKeyDown = (e) => {
        if (e.code === 'Space') {
          e.preventDefault();
          holdStill = true;
          return;
        }
        if (isRhythm) {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
            pendingRhythmTap = 'left';
          } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
            pendingRhythmTap = 'right';
          }
        }
        keysDown.add(e.code);
      };

      const onKeyUp = (e) => {
        if (e.code === 'Space') {
          holdStill = false;
        }
        keysDown.delete(e.code);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      cleanupListeners = () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };

      // Pre-allocated visible cull buffer (zero GC per frame)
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
        // Cap DPR <= 1.25 for crisp low-end mobile performance
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        renderScale = computeArenaRenderScale(cssW, cssH);
      };
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas);

      let lastTime = performance.now();
      let fpsSampleAccum = 0;
      let fpsFrames = 0;
      let displayedFps = 60;
      let minimapAccum = MINIMAP_UPDATE_INTERVAL;
      let roundEndedHandled = false;
      victoryNavigateTimer = null;

      const triggerFlash = (type) => {
        if (!flashEl || !type) return;
        flashEl.classList.remove('is-green', 'is-red');
        flashEl.classList.add(type === 'green' ? 'is-green' : 'is-red');
        window.setTimeout(() => {
          flashEl.classList.remove('is-green', 'is-red');
        }, 160);
      };

      const redrawMinimap = (camLeft, camTop, viewW, viewH) => {
        if (!mctx) return;
        mctx.fillStyle = '#0B0E14';
        mctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

        const scaleX = MINIMAP_SIZE / WORLD_WIDTH;
        const scaleY = MINIMAP_SIZE / WORLD_HEIGHT;

        // Finish line (white)
        mctx.fillStyle = '#FFFFFF';
        mctx.fillRect(0, Math.round(FINISH_Y * scaleY), MINIMAP_SIZE, 2);

        // Players: alive green (#00B86B), dead dark red (#7F1D1D)
        for (let i = 0; i < crowd.players.length; i++) {
          const p = crowd.players[i];
          if (p.isLocal) continue;
          const mx = Math.round(p.x * scaleX);
          const my = Math.round(p.y * scaleY);
          mctx.fillStyle = p.alive ? '#00B86B' : '#7F1D1D';
          mctx.fillRect(mx, my, 2, 2);
        }

        // Local player (bright white)
        const lx = Math.round(crowd.localPlayer.x * scaleX);
        const ly = Math.round(crowd.localPlayer.y * scaleY);
        mctx.fillStyle = '#FFFFFF';
        mctx.fillRect(lx - 1, ly - 1, 3, 3);

        // Camera viewport rectangle
        mctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        mctx.lineWidth = 1;
        mctx.strokeRect(
          Math.round(camLeft * scaleX),
          Math.round(camTop * scaleY),
          Math.max(4, Math.round(viewW * scaleX)),
          Math.max(4, Math.round(viewH * scaleY))
        );
      };

      const frame = (now) => {
        const dt = Math.max(0.001, Math.min(0.05, (now - lastTime) / 1000));
        lastTime = now;

        // FPS + Adaptive Quality Q (LOW/NORMAL)
        fpsFrames += 1;
        fpsSampleAccum += dt;
        if (fpsSampleAccum >= 0.5) {
          displayedFps = Math.round(fpsFrames / fpsSampleAccum);
          arenaCtx.qualityMode = stepAdaptiveQuality(aq, displayedFps, fpsSampleAccum);
          fpsFrames = 0;
          fpsSampleAccum = 0;
        }

        // Combine joystick + keyboard directional input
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

        // Record 20Hz InputBuffer packet
        inputBuffer.recordIfDue(dt, moveX, moveY, holdStill, Date.now(), (pkt) => {
          bridge?.sendInput(pkt);
        });

        // Camera dimensions in world px
        const zoom = renderScale / PLAYER_WORLD_SCALE;
        const viewWorldW = cssW / zoom;
        const viewWorldH = cssH / zoom;
        arenaCtx.viewWorldW = viewWorldW;
        arenaCtx.viewWorldH = viewWorldH;

        // Step active mini-game + pooled confetti particles
        gameModule.update(dt, {
          moveX,
          moveY,
          holdStill,
          overrideSpeed,
          rhythmTap: tapNow,
        });
        particles.update(dt);

        // Smooth clamped camera follow around localPlayer
        const halfP = PLAYER_SIZE / 2;
        const targetX = crowd.localPlayer.x + halfP;
        const targetY = crowd.localPlayer.y + halfP;
        const halfW = viewWorldW / 2;
        const halfH = viewWorldH / 2;
        const clampedX = Math.max(halfW, Math.min(WORLD_WIDTH - halfW, targetX));
        const clampedY = Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, targetY));
        arenaCtx.camera.x += (clampedX - arenaCtx.camera.x) * CAMERA_LERP;
        arenaCtx.camera.y += (clampedY - arenaCtx.camera.y) * CAMERA_LERP;

        const camLeft = arenaCtx.camera.x - halfW;
        const camTop = arenaCtx.camera.y - halfH;

        // Render Arena Canvas
        if (ctx) {
          const dprX = canvas.width / cssW;
          const dprY = canvas.height / cssH;
          ctx.setTransform(dprX, 0, 0, dprY, 0, 0);
          ctx.imageSmoothingEnabled = false;

          // Tiled pre-rendered grid floor
          if (!floorPattern) {
            floorPattern = ctx.createPattern(floorTile, 'repeat');
          }
          ctx.save();
          ctx.scale(zoom, zoom);
          ctx.translate(-camLeft, -camTop);
          ctx.fillStyle = floorPattern || '#0B0E14';
          ctx.fillRect(camLeft, camTop, viewWorldW, viewWorldH);

          // Checkered finish line at y = 200
          const sq = 24;
          for (let x = 0; x < WORLD_WIDTH; x += sq) {
            const odd = Math.floor(x / sq) % 2 === 0;
            ctx.fillStyle = odd ? '#FFFFFF' : '#0B0E14';
            ctx.fillRect(x, FINISH_Y - 12, sq, 12);
            ctx.fillStyle = odd ? '#0B0E14' : '#FFFFFF';
            ctx.fillRect(x, FINISH_Y, sq, 12);
          }

          // Arena border walls
          ctx.strokeStyle = '#FF2D7A';
          ctx.lineWidth = 4;
          ctx.strokeRect(2, 2, WORLD_WIDTH - 4, WORLD_HEIGHT - 4);
          ctx.restore();

          // Render module props (Doll(s) or Pink Guards)
          gameModule.render(ctx, {
            camLeft,
            camTop,
            viewWorldW,
            viewWorldH,
            zoom,
          });

          // Adaptive culling (+16px margin, 30% reduced in LOW mode)
          const cullFactor = arenaCtx.qualityMode === 'LOW' ? 0.7 : 1.0;
          const metrics = gameModule.getMetrics();
          const visCount = cullVisiblePlayersInto(
            crowd.players,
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

          // Pass A: shadows
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            if (!p.alive) continue;
            const sx = Math.round((p.x - camLeft) * zoom);
            const sy = Math.round((p.y - camTop) * zoom);
            ctx.fillRect(sx + 4, sy + drawSize - 3, drawSize - 8, 3);
          }

          // Pass B: baked sprites + 1s dead pixel puddles + yellow/white 1px local outline
          for (let i = 0; i < visCount; i++) {
            const p = visiblePlayers[i];
            const sx = Math.round((p.x - camLeft) * zoom);

            if (!p.alive) {
              const age = Math.max(0, metrics.elapsedSimTime - p.deathTime);
              const fade = Math.max(0, 1 - age);
              const syBase = Math.round((p.y - camTop) * zoom);
              ctx.globalAlpha = fade * 0.8;
              ctx.fillStyle = '#991B1B';
              ctx.fillRect(sx + 3, syBase + drawSize - 6, drawSize - 6, 5);
              ctx.fillStyle = p.config.bodyColor;
              ctx.fillRect(sx + 5, syBase + drawSize - 9, drawSize - 10, 4);
              ctx.globalAlpha = 1;
              continue;
            }

            const sy = Math.round((p.y - camTop + p.bobOffset * zoom) * zoom);
            if (p.isLocal) {
              if (blink) {
                renderCharacterFast(ctx, p.config, sx, sy, renderScale, p.facing, true);
              } else {
                const spr = getScaledCharacterSprite(p.config, p.facing, drawSize);
                ctx.drawImage(spr, sx, sy);
              }
              // Crisp 1px yellow/white local player outline
              ctx.strokeStyle = holdStill || p.survived ? '#FFB800' : '#FFFFFF';
              ctx.lineWidth = 1;
              ctx.strokeRect(sx - 1, sy - 1, drawSize + 2, drawSize + 2);
              ctx.fillStyle = '#FFB800';
              ctx.fillRect(sx + (drawSize >> 1) - 2, sy - 6, 4, 3);
            } else {
              const spr = getScaledCharacterSprite(p.config, p.facing, drawSize);
              ctx.drawImage(spr, sx, sy);
            }
          }

          // Pass C: pooled confetti & trail sparks
          particles.render(ctx, camLeft, camTop, viewWorldW, viewWorldH, zoom);

          // Update HUD
          aliveEl.textContent = String(metrics.aliveCount);
          const distM = Math.max(0, Math.round((crowd.localPlayer.y - FINISH_Y) / 10));
          distEl.textContent = distM === 0 ? '★ CROSSED!' : `▲ Finish ${distM}m`;

          const sec = Math.max(0, Math.ceil(metrics.roundTimeRemaining));
          timerValEl.textContent = `00:${String(sec).padStart(2, '0')}`;

          const banner = gameModule.getBannerState();
          bannerEl.textContent = banner.text;
          bannerEl.className = `hud-banner ${
            banner.phase === 'red'
              ? 'hud-banner--red'
              : banner.phase === 'transition'
              ? 'hud-banner--transition'
              : ''
          }`;
          glowEl.className = `arena-glow arena-glow--${banner.phase}`;
          timerDotEl.style.backgroundColor =
            banner.phase === 'red'
              ? '#FF2D7A'
              : banner.phase === 'transition'
              ? '#FFB800'
              : '#00B86B';

          if (isRhythm && typeof gameModule.getRhythmState === 'function') {
            const rs = gameModule.getRhythmState();
            const btnLeft = container.querySelector('#btnRhythmLeft');
            const btnRight = container.querySelector('#btnRhythmRight');
            if (btnLeft && btnRight) {
              btnLeft.classList.toggle('is-cue', rs.cueSide === 'left');
              btnRight.classList.toggle('is-cue', rs.cueSide === 'right');
              btnLeft.classList.toggle('is-stunned', rs.stunned);
              btnRight.classList.toggle('is-stunned', rs.stunned);
            }
          }

          const flash = gameModule.consumeFeedbackFlash?.();
          if (flash) triggerFlash(flash);

          debugEl.textContent = `FPS: ${displayedFps} · Vis: ${visCount} · Alive: ${metrics.aliveCount} · R${roundSpec.round} · Q: ${arenaCtx.qualityMode}`;

          // 5Hz Throttled 80x80 Minimap
          minimapAccum += dt;
          if (minimapAccum >= MINIMAP_UPDATE_INTERVAL) {
            minimapAccum = 0;
            redrawMinimap(camLeft, camTop, viewWorldW, viewWorldH);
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
              bannerEl.textContent = `🏆 QUALIFIED FOR ROUND ${tourneyOut.nextRoundSpec.round}!`;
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
                bannerEl.textContent = '🏆 TOURNAMENT COMPLETE!';
                victoryNavigateTimer = window.setTimeout(() => {
                  nav.go('tournament-result', {
                    results: tourneyOut.results,
                    tournament: tourneyOut.tournament,
                  });
                }, 950);
              } else {
                TelegramBridge.haptic('error');
                const dsCtx = deathSpriteCanvas?.getContext('2d');
                if (dsCtx) {
                  dsCtx.clearRect(0, 0, 96, 96);
                  renderCharacter(dsCtx, GameState.character, 0, 0, 8, {
                    facing: 'down',
                    blink: true,
                    showNumber: true,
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
              bannerEl.textContent = '🏆 SURVIVED ROUND!';
              victoryNavigateTimer = window.setTimeout(() => {
                nav.go('result', { result: recorded });
              }, 950);
            } else {
              TelegramBridge.haptic('error');
              const dsCtx = deathSpriteCanvas?.getContext('2d');
              if (dsCtx) {
                dsCtx.clearRect(0, 0, 96, 96);
                renderCharacter(dsCtx, GameState.character, 0, 0, 8, {
                  facing: 'down',
                  blink: true,
                  showNumber: true,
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
    },
  };
}
