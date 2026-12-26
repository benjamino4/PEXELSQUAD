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
} from '../config/constants.js';
import { getDollSprite } from '../engine/CharacterEngine.js';
import { validateRedLight } from '../engine/ClientSimulator.js';
import {
  clampPlayerToWorld,
  computePlayerRank,
  countAlivePlayers,
  isWithinWakeMargin,
  rerollCrowdRedReactions,
  velocityToFacing,
} from '../engine/CrowdSim.js';
import { createLightScheduler } from '../engine/LightScheduler.js';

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

      scheduler = createLightScheduler({
        rng,
        speedMultiplier: roundSpec.speedMultiplier || 1.0,
      });
      lightPhase = scheduler.getPhaseLower();
      redElapsedSec = 0;
      roundElapsedSec = 0;
      roundTimeRemaining = roundSpec.durationSec || 30;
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
          text: `🟢 ${prefix}GREEN LIGHT — RUN!`,
          rankText: `Rank #${computePlayerRank(players, localPlayer)}`,
        };
      }
      if (lightPhase === 'transition') {
        return {
          phase: 'transition',
          text: `⚠️ ${prefix}DOLL TURNING...`,
          rankText: `Rank #${computePlayerRank(players, localPlayer)}`,
        };
      }
      return {
        phase: 'red',
        text: `🔴 ${prefix}RED LIGHT — FREEZE!`,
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

      if (emitted) {
        if (emitted.state === 'RED') {
          redElapsedSec = scheduler.elapsedMs / 1000;
          ctxArena.simulator?.resetRedValidation();
          const failRate = roundSpec?.doubleDoll ? 0.35 : 0.3;
          rerollCrowdRedReactions(players, failRate, rng);
        } else {
          redElapsedSec = 0;
          ctxArena.simulator?.resetRedValidation();
        }
      } else if (lightPhase === 'red') {
        redElapsedSec += dt;
      } else {
        redElapsedSec = 0;
      }

      // Local player movement
      if (localPlayer.alive && !localPlayer.survived) {
        let ix = input.moveX || 0;
        let iy = input.moveY || 0;
        const mag = Math.hypot(ix, iy);
        if (mag > 1) {
          ix /= mag;
          iy /= mag;
        }

        const prevX = localPlayer.x;
        const prevY = localPlayer.y;

        if (!input.holdStill && mag > 0.02) {
          const speed = input.overrideSpeed || MAX_SPEED;
          const candX = prevX + ix * speed * dt;
          const candY = prevY + iy * speed * dt;

          const checked = this.validateMove({ x: prevX, y: prevY }, { x: candX, y: candY }, dt);
          localPlayer.x = checked.x;
          localPlayer.y = checked.y;
          clampPlayerToWorld(localPlayer);

          if (checked.accepted) {
            const dist = Math.hypot(localPlayer.x - prevX, localPlayer.y - prevY);
            localPlayer.velSpeed = dt > 0 ? dist / dt : 0;
            localPlayer.moveDist += dist;
            localPlayer.bobOffset = Math.floor(localPlayer.moveDist / 10) % 2 === 0 ? 0 : -2;
            localPlayer.facing = velocityToFacing(ix, iy, localPlayer.facing);
          } else {
            localPlayer.velSpeed = 0;
            localPlayer.bobOffset = 0;
          }

          if (localPlayer.y <= FINISH_Y) {
            localPlayer.survived = true;
            localPlayer.velSpeed = 0;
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
          localPlayer.bobOffset = 0;
        }

        // RED light anti-cheat position delta enforcement (ignores client holdStill spoof)
        if (lightPhase === 'red') {
          const graceMs = redElapsedSec * 1000;
          if (graceMs >= RED_GRACE_MS) {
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

      // 10Hz sleeping-margin Crowd AI update
      aiAccum += dt;
      if (aiAccum >= AI_TICK_INTERVAL) {
        const aiDt = AI_TICK_INTERVAL;
        aiAccum = Math.min(AI_TICK_INTERVAL, aiAccum - AI_TICK_INTERVAL);
        const redCheck = lightPhase === 'red' && redElapsedSec * 1000 >= RED_GRACE_MS;
        const speedMult = roundSpec?.speedMultiplier || 1.0;

        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (p.isLocal || !p.alive) continue;
          if (!isWithinWakeMargin(p, ctxArena.camera, ctxArena.viewWorldW, ctxArena.viewWorldH)) {
            p.velSpeed = 0;
            p.bobOffset = 0;
            continue;
          }

          if (p.survived || p.y <= FINISH_Y) {
            p.survived = true;
            p.velSpeed = 0;
            p.bobOffset = 0;
            p.facing = 'down';
            continue;
          }

          if (lightPhase === 'red' && redElapsedSec >= p.reactionDelay) {
            p.velSpeed = 0;
            p.bobOffset = 0;
            continue;
          }

          p.swayPhase += aiDt * p.swaySpeed;
          const dx = Math.sin(p.swayPhase) * p.swayAmp * aiDt;
          const dy = -p.speed * Math.min(1.2, speedMult) * aiDt;
          p.x += dx;
          p.y += dy;
          clampPlayerToWorld(p);

          const stepDist = Math.hypot(dx, dy);
          p.velSpeed = stepDist / aiDt;
          p.moveDist += stepDist;
          p.bobOffset = Math.floor(p.moveDist / 10) % 2 === 0 ? 0 : -2;
          p.facing = velocityToFacing(dx, dy, 'up');

          if (p.y <= FINISH_Y) {
            p.survived = true;
            p.velSpeed = 0;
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
      const dollPositions = roundSpec?.doubleDoll
        ? [
            { x: DOLL_X - 180, y: DOLL_Y },
            { x: DOLL_X + 180, y: DOLL_Y },
          ]
        : [{ x: DOLL_X, y: DOLL_Y }];

      const dollSprite = getDollSprite(lightPhase);
      const dollDrawSize = Math.round(96 * zoom);
      const dollHalf = dollDrawSize >> 1;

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
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(dollSprite, sx - dollHalf, sy - dollHalf, dollDrawSize, dollDrawSize);

        // Glowing red scanner beam cone during RED light
        if (lightPhase === 'red') {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 45, 122, 0.12)';
          ctx.beginPath();
          ctx.moveTo(sx, sy - Math.round(8 * zoom));
          ctx.lineTo(sx - Math.round(140 * zoom), sy + Math.round(280 * zoom));
          ctx.lineTo(sx + Math.round(140 * zoom), sy + Math.round(280 * zoom));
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
