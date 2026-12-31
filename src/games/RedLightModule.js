/**
 * RedLightModule.js — Red Light / Green Light game module implementing the
 * GameRegistry interface. Supports Round 1 (standard), Round 3 (faster sweeps),
 * and Round 5 (Double Doll). Uses LightScheduler, ClientSimulator anti-cheat,
 * 10Hz sleeping-margin CrowdSim, confetti bursts, and 1s puddles.
 */

import {
  AI_TICK_INTERVAL,
  DOLL_X,
  DOLL_Y,
  FINISH_Y,
  MAX_PLAYERS,
  MAX_SPEED,
  PLAYER_SIZE,
  RED_GRACE_MS,
  WALK_FRAME_DIST_PX,
} from '../config/constants.js';
import { getDollSprite } from '../engine/CharacterEngine.js';
import { validateRedLight } from '../engine/ClientSimulator.js';
import {
  clampPlayerToWorld,
  computePlayerRank,
  countAlivePlayers,
  isWithinWakeMargin,
  placePlayersOnStartLine,
  rerollCrowdRedReactions,
  velocityToFacing,
} from '../engine/CrowdSim.js';
import { createLightScheduler } from '../engine/LightScheduler.js';
import { computeMovementStep } from '../engine/Movement.js';
import { getTunables } from '../state/AdminTunables.js';

export function createRedLightModule() {
  let ctxArena = null;
  let players = [];
  let localPlayer = null;
  let gameStateRef = null;
  let scheduler = null;

  let roundSpec = null;
  let lightPhase = 'green';
  let redElapsedSec = 0;
  let roundElapsedSec = 0;
  let roundTimeRemaining = 30;
  let elapsedSimTime = 0;
  let aiAccum = 0;
  let aliveCount = MAX_PLAYERS;
  let roundResult = null;
  let feedbackFlash = null;
  let rng = Math.random;

  const eliminatePlayer = (player, reason = 'Red Light') => {
    if (!player.alive) return;
    player.alive = false;
    player.velSpeed = 0;
    player.bobOffset = 0;
    player.deathTime = elapsedSimTime;
    aliveCount = Math.max(0, aliveCount - 1);

    const isLow = ctxArena?.qualityMode === 'LOW';
    if (!isLow || player.isLocal) {
      ctxArena?.particles?.spawnConfettiBurst(
        player.x + PLAYER_SIZE / 2,
        player.y + PLAYER_SIZE / 2,
        player.config.bodyColor,
        rng,
        player.isLocal ? 14 : 6
      );
    }

    if (typeof window !== 'undefined' && window.ServerBridge) {
      window.ServerBridge.onElimination({
        playerId: player.id,
        killedBy: reason,
        rank: aliveCount + 1,
      });
    }

    if (player.isLocal && !roundResult) {
      feedbackFlash = 'red';
      const nearby = players
        .filter((p) => !p.isLocal && p.alive)
        .slice(0, 6)
        .map((p) => ({
          x: p.x - player.x,
          y: p.y - player.y,
          facing: p.facing,
          config: p.config,
        }));

      roundResult = {
        ended: true,
        survived: false,
        outcome: 'dead',
        rank: aliveCount + 1,
        totalPlayers: players.length,
        survivorsCount: aliveCount,
        survivedSeconds: roundElapsedSec,
        killedBy: reason,
        nearby,
      };
    }
  };

  return {
    id: 'red_light',

    init(arena, crowd, state) {
      ctxArena = arena;
      players = crowd.players;
      localPlayer = crowd.localPlayer;
      gameStateRef = state;
      rng = arena.rng || Math.random;
      roundSpec = arena.roundSpec || {
        round: 1,
        name: 'Red Light / Green Light',
        durationSec: 30,
        speedMultiplier: 1.0,
        doubleDoll: false,
      };

      const t = arena.tunables || getTunables();
      const startY = Math.min((t.worldSize ?? 2400) - 160, t.startLineY ?? 2060);
      placePlayersOnStartLine(players, t.worldSize ?? 2400, startY);
      if (arena.camera && localPlayer) {
        arena.camera.x = localPlayer.x + PLAYER_SIZE / 2;
        arena.camera.y = localPlayer.y + PLAYER_SIZE / 2;
      }

      scheduler = createLightScheduler({
        rng,
        speedMultiplier: roundSpec.speedMultiplier || 1.0,
        greenMinMs: t.greenMinMs,
        greenMaxMs: t.greenMaxMs,
        transitionMinMs: t.transitionMinMs,
        transitionMaxMs: t.transitionMaxMs,
        redMinMs: t.redMinMs,
        redMaxMs: t.redMaxMs,
        fakeTurnChance: t.fakeTurnChance,
        doubleTurnChance: t.doubleTurnChance,
      });
      lightPhase = scheduler.getPhaseLower();
      redElapsedSec = 0;
      roundElapsedSec = 0;
      roundTimeRemaining = roundSpec.durationSec || t.redLightTimerSec || 40;
      elapsedSimTime = 0;
      aiAccum = 0;
      aliveCount = countAlivePlayers(players);
      roundResult = null;
      feedbackFlash = null;
      ctxArena.simulator?.resetRedValidation();
    },

    validateMove(prev, next, dt) {
      if (ctxArena?.simulator) {
        return ctxArena.simulator.clampSpeed(prev, next, dt, MAX_SPEED);
      }
      return { x: next.x, y: next.y, accepted: true, reason: 'ok' };
    },

    getPlayerStatus(player) {
      if (!player) return 'unknown';
      if (!player.alive) return 'eliminated';
      if (player.survived) return 'survived';
      return 'running';
    },

    getBannerState() {
      const prefix = roundSpec?.doubleDoll ? 'DOUBLE DOLL · ' : '';
      if (lightPhase === 'green') {
        return {
          phase: 'green',
          text: `${prefix}GREEN LIGHT - RUN!`,
          rankText: `Rank #${computePlayerRank(players, localPlayer)}`,
        };
      }
      if (lightPhase === 'transition') {
        const toRed = scheduler?.nextTarget === 'RED';
        return {
          phase: 'transition',
          text: toRed
            ? `${prefix}WARNING - TURNING!`
            : `${prefix}GET READY - TURNING`,
          rankText: `Rank #${computePlayerRank(players, localPlayer)}`,
        };
      }
      return {
        phase: 'red',
        text: `${prefix}RED LIGHT - FREEZE!`,
        rankText: `Rank #${computePlayerRank(players, localPlayer)}`,
      };
    },

    consumeFeedbackFlash() {
      const f = feedbackFlash;
      feedbackFlash = null;
      return f;
    },

    getMetrics() {
      return {
        aliveCount,
        roundTimeRemaining,
        elapsedSimTime,
        lightPhase,
      };
    },

    update(dt, input) {
      if (roundResult) return;

      elapsedSimTime += dt;
      roundElapsedSec += dt;
      roundTimeRemaining = Math.max(0, roundTimeRemaining - dt);

      const emitted = scheduler.step(dt * 1000);
      lightPhase = scheduler.getPhaseLower();

      const t = ctxArena?.tunables || getTunables();
      const activeFinishY = t.finishY ?? FINISH_Y;
      const worldSize = t.worldSize ?? 2400;
      const activeGraceMs = t.graceMs ?? RED_GRACE_MS;

      if (emitted) {
        if (emitted.state === 'RED') {
          redElapsedSec = scheduler.elapsedMs / 1000;
          ctxArena.simulator?.resetRedValidation();
          const failRate = roundSpec?.doubleDoll ? Math.min(1, (t.aiFailRate ?? 0.3) + 0.05) : (t.aiFailRate ?? 0.3);
          rerollCrowdRedReactions(players, failRate, rng, t.aiDelayMinMs ?? 80, t.aiDelayMaxMs ?? 200);
        } else {
          redElapsedSec = 0;
          ctxArena.simulator?.resetRedValidation();
        }
      } else if (lightPhase === 'red') {
        redElapsedSec += dt;
      } else {
        redElapsedSec = 0;
      }

      // Local player movement via Movement.js (arcade_snap default)
      if (localPlayer.alive && !localPlayer.survived) {
        const prevX = localPlayer.x;
        const prevY = localPlayer.y;

        if (!input.holdStill) {
          const speed = input.overrideSpeed || t.playerSpeed || MAX_SPEED;
          const step = computeMovementStep({
            x: prevX,
            y: prevY,
            inputX: input.moveX || 0,
            inputY: input.moveY || 0,
            dt,
            speed,
            mode: t.movementMode || 'arcade_snap',
            worldW: worldSize,
            worldH: worldSize,
            spriteSize: PLAYER_SIZE,
            facingFallback: localPlayer.facing,
          });

          if (step.moved) {
            const checked = this.validateMove({ x: prevX, y: prevY }, { x: step.x, y: step.y }, dt);
            localPlayer.x = t.movementMode === 'smooth' ? checked.x : Math.round(checked.x);
            localPlayer.y = t.movementMode === 'smooth' ? checked.y : Math.round(checked.y);
            clampPlayerToWorld(localPlayer, worldSize, worldSize);

            if (checked.accepted) {
              const dist = Math.hypot(localPlayer.x - prevX, localPlayer.y - prevY);
              localPlayer.velSpeed = dt > 0 ? dist / dt : 0;
              localPlayer.moveDist += dist;
              localPlayer.walkFrame = Math.floor(localPlayer.moveDist / WALK_FRAME_DIST_PX) % 4;
              localPlayer.bobOffset = 0;
              localPlayer.facing = step.facing;
              if (localPlayer.moveDist - (localPlayer.lastTrailDist || 0) >= 14) {
                localPlayer.lastTrailDist = localPlayer.moveDist;
                ctxArena.particles?.spawnTrailSpark(
                  localPlayer.x + PLAYER_SIZE / 2,
                  localPlayer.y + PLAYER_SIZE - 2,
                  localPlayer.config.trail,
                  rng
                );
              }
              if (localPlayer.moveDist - (localPlayer.lastDustDist || 0) >= 11) {
                localPlayer.lastDustDist = localPlayer.moveDist;
                ctxArena.particles?.spawnDustPuff?.(
                  localPlayer.x + PLAYER_SIZE / 2,
                  localPlayer.y + PLAYER_SIZE - 1,
                  rng,
                  ctxArena?.qualityMode === 'LOW' ? 1 : 2
                );
              }
            } else {
              localPlayer.velSpeed = 0;
              localPlayer.walkFrame = 0;
              localPlayer.bobOffset = 0;
            }
          } else {
            localPlayer.velSpeed = 0;
            localPlayer.walkFrame = 0;
            localPlayer.bobOffset = 0;
          }

          if (localPlayer.y <= activeFinishY) {
            localPlayer.survived = true;
            localPlayer.velSpeed = 0;
            localPlayer.walkFrame = 0;
            localPlayer.bobOffset = 0;
            localPlayer.facing = 'down';
            feedbackFlash = 'green';
            roundResult = {
              ended: true,
              survived: true,
              outcome: 'survived',
              rank: computePlayerRank(players, localPlayer),
              totalPlayers: players.length,
              survivorsCount: Math.max(1, aliveCount),
              survivedSeconds: roundElapsedSec,
            };
            return;
          }
        } else {
          localPlayer.velSpeed = 0;
          localPlayer.walkFrame = 0;
          localPlayer.bobOffset = 0;
        }

        // RED light anti-cheat position delta enforcement (ignores client holdStill spoof)
        if (lightPhase === 'red') {
          const graceMs = redElapsedSec * 1000;
          if (graceMs >= activeGraceMs) {
            if (ctxArena.simulator && !ctxArena.simulator.redAnchorPos) {
              ctxArena.simulator.redAnchorPos = { x: prevX, y: prevY };
            }
            const anchor = ctxArena.simulator?.redAnchorPos || { x: prevX, y: prevY };
            if (validateRedLight(anchor, localPlayer, 'RED', graceMs) === 'dead') {
              eliminatePlayer(localPlayer, 'Red Light');
              return;
            }
          }
        }
      }

      // 10Hz (6Hz LOW) sleeping-margin Crowd AI update
      const tickInterval = ctxArena?.qualityMode === 'LOW' ? 1 / 6 : AI_TICK_INTERVAL;
      aiAccum += dt;
      if (aiAccum >= tickInterval) {
        const aiDt = tickInterval;
        aiAccum = Math.min(tickInterval, aiAccum - tickInterval);
        const redCheck = lightPhase === 'red' && redElapsedSec * 1000 >= activeGraceMs;
        const speedMult = roundSpec?.speedMultiplier || 1.0;

        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (p.isLocal || !p.alive) continue;
          if (
            !isWithinWakeMargin(
              p,
              ctxArena.camera,
              ctxArena.viewWorldW,
              ctxArena.viewWorldH,
              ctxArena?.qualityMode
            )
          ) {
            p.velSpeed = 0;
            p.bobOffset = 0;
            continue;
          }

          if (p.survived || p.y <= activeFinishY) {
            p.survived = true;
            p.velSpeed = 0;
            p.bobOffset = 0;
            p.facing = 'down';
            continue;
          }

          if (lightPhase === 'red' && redElapsedSec >= p.reactionDelay) {
            p.velSpeed = 0;
            p.walkFrame = 0;
            p.bobOffset = 0;
            continue;
          }

          p.swayPhase += aiDt * p.swaySpeed;
          const dx = Math.sin(p.swayPhase) * p.swayAmp * aiDt;
          const dy = -p.speed * Math.min(1.2, speedMult) * aiDt;
          p.x += dx;
          p.y += dy;
          clampPlayerToWorld(p, worldSize, worldSize);

          const stepDist = Math.hypot(dx, dy);
          p.velSpeed = stepDist / aiDt;
          p.moveDist += stepDist;
          p.walkFrame = Math.floor(p.moveDist / WALK_FRAME_DIST_PX) % 4;
          p.bobOffset = 0;
          p.facing = velocityToFacing(dx, dy, 'up');

          if (
            ctxArena?.qualityMode !== 'LOW' &&
            rng() < 0.08
          ) {
            ctxArena.particles?.spawnDustPuff?.(
              p.x + PLAYER_SIZE / 2,
              p.y + PLAYER_SIZE - 1,
              rng,
              1
            );
          }

          if (p.y <= activeFinishY) {
            p.survived = true;
            p.velSpeed = 0;
            p.walkFrame = 0;
            p.bobOffset = 0;
            p.facing = 'down';
          } else if (redCheck && p.velSpeed > 6) {
            eliminatePlayer(p, roundSpec?.doubleDoll ? 'Double Doll' : 'Red Light');
          }
        }
      }

      // Round timer expiration
      if (roundTimeRemaining <= 0 && !roundResult) {
        if (localPlayer.y <= FINISH_Y || localPlayer.alive) {
          // If still alive on time-out but didn't reach y=200, close call or eliminated if below y=450
          const madeIt = localPlayer.survived || localPlayer.y <= 450;
          if (madeIt) {
            localPlayer.survived = true;
            roundResult = {
              ended: true,
              survived: true,
              outcome: 'survived',
              rank: computePlayerRank(players, localPlayer),
              totalPlayers: players.length,
              survivorsCount: Math.max(1, aliveCount),
              survivedSeconds: roundElapsedSec,
            };
          } else {
            eliminatePlayer(localPlayer, 'Time Expired');
          }
        }
      }
    },

    render(ctx, camera) {
      const { camLeft, camTop, viewWorldW, viewWorldH, zoom } = camera;
      const t = ctxArena?.tunables || getTunables();
      const startY = Math.min((t.worldSize ?? 2400) - 160, t.startLineY ?? 2060);
      if (startY >= camTop - 50 && startY <= camTop + viewWorldH + 50) {
        const syLine = Math.round((startY + PLAYER_SIZE - camTop) * zoom);
        const lineW = Math.round(viewWorldW * zoom);
        const lineH = Math.max(8, Math.round(14 * zoom));
        const edgeH = Math.max(2, Math.round(3 * zoom));
        const segW = Math.max(16, Math.round(36 * zoom));
        const startOffset = ((camLeft % 72) + 72) % 72;
        const offsetPx = Math.round(startOffset * zoom);

        // Pressed dirt rim under chalk line
        ctx.fillStyle = 'rgba(138, 96, 42, 0.45)';
        ctx.fillRect(0, syLine - 2, lineW, lineH + 4);
        // Outer white chalk borders
        ctx.fillStyle = '#F8F4EA';
        ctx.fillRect(0, syLine, lineW, edgeH);
        ctx.fillRect(0, syLine + lineH - edgeH, lineW, edgeH);
        // Alternating red and white painted chalk segments
        const midY = syLine + edgeH;
        const midH = Math.max(2, lineH - edgeH * 2);
        for (let sx = -offsetPx; sx < lineW + segW; sx += segW) {
          const worldSegIdx = Math.floor((sx + camLeft * zoom) / segW);
          const isRed = (worldSegIdx & 1) === 0;
          ctx.fillStyle = isRed ? '#E63946' : '#F8F4EA';
          ctx.fillRect(sx, midY, segW, midH);
          if (isRed) {
            ctx.fillStyle = '#B32430';
            ctx.fillRect(sx, midY + midH - Math.max(1, Math.round(zoom)), segW, Math.max(1, Math.round(zoom)));
          }
        }
        // Subtle chalk dust pixels on edges
        ctx.fillStyle = '#F8F4EA';
        for (let sx = 8; sx < lineW; sx += Math.max(18, Math.round(28 * zoom))) {
          ctx.fillRect(sx, syLine - 2, 3, 2);
          ctx.fillRect(sx + 6, syLine + lineH, 3, 2);
        }
      }
      const dollPositions = roundSpec?.doubleDoll
        ? [
            { x: DOLL_X - 180, y: DOLL_Y },
            { x: DOLL_X + 180, y: DOLL_Y },
          ]
        : [{ x: DOLL_X, y: DOLL_Y }];

      const renderDollPhase =
        lightPhase === 'red'
          ? 'red'
          : lightPhase === 'transition'
          ? scheduler?.nextTarget === 'RED'
            ? 'warning'
            : 'green'
          : scheduler?.isFakeTwitchActive?.()
          ? 'warning'
          : 'green';
      const dollSprite = getDollSprite(renderDollPhase);
      const dollDrawSize = Math.round(96 * zoom);
      const dollHalf = dollDrawSize >> 1;
      const dollPx = dollDrawSize / 32;
      const eyePulseAlpha = 0.25 + 0.45 * (Math.floor(elapsedSimTime * 5) % 2);

      for (let i = 0; i < dollPositions.length; i++) {
        const dp = dollPositions[i];
        if (
          dp.x < camLeft - 120 ||
          dp.x > camLeft + viewWorldW + 120 ||
          dp.y < camTop - 120 ||
          dp.y > camTop + viewWorldH + 120
        ) {
          continue;
        }
        const sx = Math.round((dp.x - camLeft) * zoom);
        const sy = Math.round((dp.y - camTop) * zoom);
        const drawLeft = sx - dollHalf;
        const drawTop = sy - dollHalf;
        // Ground shadow anchoring doll in front of tree trunk on the dirt
        const shW = Math.round(dollDrawSize * 0.56);
        ctx.fillStyle = 'rgba(58, 38, 18, 0.34)';
        ctx.fillRect(
          sx - (shW >> 1),
          Math.round(drawTop + dollDrawSize - 6 * zoom),
          shW,
          Math.max(4, Math.round(8 * zoom))
        );
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(dollSprite, drawLeft, drawTop, dollDrawSize, dollDrawSize);

        // Glowing red scanner beam cone + pulsing #FF1E42 eyes during RED light
        if (lightPhase === 'red') {
          ctx.save();
          ctx.fillStyle = `rgba(255, 30, 66, ${eyePulseAlpha})`;
          ctx.fillRect(
            Math.round(drawLeft + 10 * dollPx),
            Math.round(drawTop + 7 * dollPx),
            Math.round(6 * dollPx),
            Math.round(4 * dollPx)
          );
          ctx.fillRect(
            Math.round(drawLeft + 16 * dollPx),
            Math.round(drawTop + 7 * dollPx),
            Math.round(6 * dollPx),
            Math.round(4 * dollPx)
          );
          ctx.fillStyle = 'rgba(255, 30, 66, 0.14)';
          ctx.beginPath();
          ctx.moveTo(sx, sy - Math.round(8 * zoom));
          ctx.lineTo(sx - Math.round(140 * zoom), sy + Math.round(280 * zoom));
          ctx.lineTo(sx + Math.round(140 * zoom), sy + Math.round(280 * zoom));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (lightPhase === 'transition' && scheduler?.nextTarget === 'RED') {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 184, 0, 0.12)';
          ctx.beginPath();
          ctx.moveTo(sx, sy - Math.round(8 * zoom));
          ctx.lineTo(sx - Math.round(110 * zoom), sy + Math.round(220 * zoom));
          ctx.lineTo(sx + Math.round(110 * zoom), sy + Math.round(220 * zoom));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      ctxArena = null;
      players = [];
      localPlayer = null;
      gameStateRef = null;
      scheduler = null;
    },
  };
}
