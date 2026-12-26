/**
 * RhythmSprintModule.js — Rhythm Sprint top-down race module implementing
 * GameRegistry interface. Local + 499 AI race to FINISH_Y = 200.
 *   - Two tap zones: LEFT & RIGHT
 *   - Random 300–700ms interval pops one active button
 *   - Correct tap strides forward (+green flash); wrong/miss 600ms -> 0.4s stun (+red flash)
 *   - First 50 finishers qualify & survive; 30s timer (20s in Round 6)
 */

import {
  AI_TICK_INTERVAL,
  CROWD_MAX_Y,
  CROWD_MIN_Y,
  FINISH_Y,
  MAX_PLAYERS,
  PLAYER_SIZE,
  WALK_FRAME_DIST_PX,
} from '../config/constants.js';
import { bakeCharacterSprite } from '../engine/CharacterEngine.js';
import {
  clampPlayerToWorld,
  computePlayerRank,
  countAlivePlayers,
  isWithinWakeMargin,
  placePlayersOnStartLine,
  velocityToFacing,
} from '../engine/CrowdSim.js';
import { getTunables } from '../state/AdminTunables.js';

export function createRhythmSprintModule() {
  let ctxArena = null;
  let players = [];
  let localPlayer = null;
  let roundSpec = null;
  let rng = Math.random;

  let roundElapsedSec = 0;
  let roundTimeRemaining = 30;
  let elapsedSimTime = 0;
  let aiAccum = 0;
  let aliveCount = MAX_PLAYERS;
  let finishedCount = 0;
  let qualifyCap = 50;

  // Rhythm cue state machine
  let cueSide = null; // 'left' | 'right' | null
  let cueAgeMs = 0;
  let nextCueWaitMs = 450;
  let strideBurstY = 0;
  let combo = 0;
  let feedbackFlash = null;
  let tapEvent = null;
  let tapSeq = 0;
  let roundResult = null;

  const rollNextWaitMs = () => {
    const t = ctxArena?.tunables || getTunables();
    const min = roundSpec?.rhythmCueMinMs || t.rhythmPopMinMs || 300;
    const max = roundSpec?.rhythmCueMaxMs || t.rhythmPopMaxMs || 700;
    return Math.round(min + rng() * (max - min));
  };

  const eliminatePlayer = (player, reason = 'Sprint Cut-Off') => {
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
        rank: computePlayerRank(players, localPlayer),
        totalPlayers: players.length,
        survivorsCount: Math.max(1, finishedCount),
        survivedSeconds: roundElapsedSec,
        killedBy: reason,
        nearby,
      };
    }
  };

  return {
    id: 'rhythm_sprint',

    init(arena, crowd, _state) {
      ctxArena = arena;
      players = crowd.players;
      localPlayer = crowd.localPlayer;
      rng = arena.rng || Math.random;
      roundSpec = arena.roundSpec || {
        round: 2,
        name: 'Rhythm Sprint',
        durationSec: 30,
        speedMultiplier: 1.0,
        rhythmCueMinMs: 300,
        rhythmCueMaxMs: 700,
        rhythmWindowMs: 600,
        rhythmQualifyCap: 50,
      };

      // Place ALL players on the EXACT SAME horizontal starting line (equal slots, zero head start)
      const t = arena.tunables || getTunables();
      const startY = Math.min((t.worldSize ?? 2400) - 160, t.startLineY ?? 2060);
      for (let i = 0; i < players.length; i++) {
        players[i].stunTimer = 0;
        players[i].finishOrder = 0;
      }
      placePlayersOnStartLine(players, t.worldSize ?? 2400, startY);
      if (arena.camera && localPlayer) {
        arena.camera.x = localPlayer.x + PLAYER_SIZE / 2;
        arena.camera.y = localPlayer.y + PLAYER_SIZE / 2;
      }

      roundElapsedSec = 0;
      roundTimeRemaining = roundSpec.durationSec || 30;
      elapsedSimTime = 0;
      aiAccum = 0;
      aliveCount = countAlivePlayers(players);
      finishedCount = 0;
      qualifyCap = roundSpec.rhythmQualifyCap || 50;

      cueSide = null;
      cueAgeMs = 0;
      nextCueWaitMs = 400;
      strideBurstY = 0;
      combo = 0;
      feedbackFlash = null;
      roundResult = null;
    },

    validateMove(prev, next, dt) {
      if (ctxArena?.simulator) {
        return ctxArena.simulator.clampSpeed(prev, next, dt, 420);
      }
      return { x: next.x, y: next.y, accepted: true, reason: 'ok' };
    },

    getPlayerStatus(player) {
      if (!player) return 'unknown';
      if (!player.alive) return 'eliminated';
      if (player.survived) return 'survived';
      if (player.stunTimer > 0) return 'stunned';
      return 'sprinting';
    },

    getBannerState() {
      const rank = computePlayerRank(players, localPlayer);
      if (localPlayer.stunTimer > 0) {
        return {
          phase: 'red',
          text: 'STUMBLED! WAIT 0.4S',
          rankText: `Rank #${rank} · Qualified ${finishedCount}/${qualifyCap}`,
        };
      }
      if (cueSide === 'left') {
        return {
          phase: 'green',
          text: `TAP LEFT! (x${combo})`,
          rankText: `Rank #${rank} · Qualified ${finishedCount}/${qualifyCap}`,
        };
      }
      if (cueSide === 'right') {
        return {
          phase: 'green',
          text: `TAP RIGHT! (x${combo})`,
          rankText: `Rank #${rank} · Qualified ${finishedCount}/${qualifyCap}`,
        };
      }
      return {
        phase: 'transition',
        text: `WATCH THE BEAT (${finishedCount}/${qualifyCap})`,
        rankText: `Rank #${rank} · Qualified ${finishedCount}/${qualifyCap}`,
      };
    },

    getRhythmState() {
      return {
        cueSide,
        stunned: localPlayer ? localPlayer.stunTimer > 0 : false,
        combo,
        finishedCount,
        qualifyCap,
      };
    },

    consumeFeedbackFlash() {
      const f = feedbackFlash;
      feedbackFlash = null;
      return f;
    },

    consumeTapEvent() {
      const ev = tapEvent;
      tapEvent = null;
      return ev;
    },

    getMetrics() {
      return {
        aliveCount,
        roundTimeRemaining,
        elapsedSimTime,
        finishedCount,
      };
    },

    update(dt, input) {
      if (roundResult) return;

      elapsedSimTime += dt;
      roundElapsedSec += dt;
      roundTimeRemaining = Math.max(0, roundTimeRemaining - dt);

      const t = ctxArena?.tunables || getTunables();
      const windowMs = roundSpec?.rhythmWindowMs || t.rhythmTimeoutMs || 600;
      const stumbleSec = (t.rhythmStumbleMs || 400) / 1000;
      const activeFinishY = t.finishY ?? FINISH_Y;

      // Rhythm Cue Timer
      if (localPlayer.stunTimer > 0) {
        localPlayer.stunTimer = Math.max(0, localPlayer.stunTimer - dt);
      }

      if (cueSide) {
        cueAgeMs += dt * 1000;
        if (cueAgeMs >= windowMs) {
          // Missed cue inside timeout window -> stumble
          cueSide = null;
          cueAgeMs = 0;
          nextCueWaitMs = rollNextWaitMs();
          combo = 0;
          localPlayer.stunTimer = stumbleSec;
          feedbackFlash = 'red';
        }
      } else {
        nextCueWaitMs -= dt * 1000;
        if (nextCueWaitMs <= 0) {
          cueSide = rng() < 0.5 ? 'left' : 'right';
          cueAgeMs = 0;
        }
      }

      // Handle explicit LEFT / RIGHT tap input from Rhythm buttons or keyboard
      const tap = input.rhythmTap || null;
      if (tap && localPlayer.alive && !localPlayer.survived && localPlayer.stunTimer <= 0) {
        if (cueSide && tap === cueSide) {
          combo += 1;
          strideBurstY += 76 + Math.min(28, combo * 3);
          tapEvent = { side: tap, type: 'hit', seq: ++tapSeq };
          cueSide = null;
          cueAgeMs = 0;
          nextCueWaitMs = rollNextWaitMs();
          feedbackFlash = 'green';
          ctxArena.particles?.spawnTrailSpark(
            localPlayer.x + PLAYER_SIZE / 2,
            localPlayer.y + PLAYER_SIZE,
            localPlayer.config.trail,
            rng
          );
        } else {
          combo = 0;
          tapEvent = { side: tap, type: 'wrong', seq: ++tapSeq };
          cueSide = null;
          cueAgeMs = 0;
          nextCueWaitMs = rollNextWaitMs();
          localPlayer.stunTimer = stumbleSec;
          feedbackFlash = 'red';
        }
      }

      // Smooth stride interpolation for local player
      if (localPlayer.alive && !localPlayer.survived) {
        if (strideBurstY > 0.2) {
          const stepY = Math.min(strideBurstY, 360 * dt);
          strideBurstY -= stepY;
          const prevY = localPlayer.y;
          const checked = this.validateMove(
            { x: localPlayer.x, y: prevY },
            { x: localPlayer.x, y: prevY - stepY },
            dt
          );
          localPlayer.y = checked.y;
          clampPlayerToWorld(localPlayer);
          localPlayer.moveDist += stepY;
          localPlayer.velSpeed = dt > 0 ? stepY / dt : 0;
          localPlayer.walkFrame = Math.floor(localPlayer.moveDist / WALK_FRAME_DIST_PX) % 4;
          localPlayer.bobOffset = 0;
          localPlayer.facing = 'up';
        } else {
          localPlayer.velSpeed = 0;
          localPlayer.walkFrame = 0;
          localPlayer.bobOffset = 0;
        }

        if (localPlayer.y <= activeFinishY) {
          localPlayer.survived = true;
          finishedCount += 1;
          localPlayer.finishOrder = finishedCount;
          localPlayer.facing = 'down';
          feedbackFlash = 'green';
          roundResult = {
            ended: true,
            survived: true,
            outcome: 'survived',
            rank: finishedCount,
            totalPlayers: players.length,
            survivorsCount: qualifyCap,
            survivedSeconds: roundElapsedSec,
          };
          return;
        }
      }

      // 10Hz (6Hz LOW) AI Crowd Rhythm Stepping
      const tickInterval = ctxArena?.qualityMode === 'LOW' ? 1 / 6 : AI_TICK_INTERVAL;
      aiAccum += dt;
      if (aiAccum >= tickInterval) {
        const aiDt = tickInterval;
        aiAccum = Math.min(tickInterval, aiAccum - tickInterval);
        const tempoMult = roundSpec?.speedMultiplier || 1.0;

        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (p.isLocal || !p.alive || p.survived) continue;

          if (p.stunTimer > 0) {
            p.stunTimer = Math.max(0, p.stunTimer - aiDt);
            p.velSpeed = 0;
            continue;
          }

          const active = isWithinWakeMargin(
            p,
            ctxArena.camera,
            ctxArena.viewWorldW,
            ctxArena.viewWorldH,
            ctxArena?.qualityMode
          );
          const stumbleChance = (1 - p.skill) * 0.08 * tempoMult;
          if (rng() < stumbleChance) {
            p.stunTimer = 0.4;
            p.velSpeed = 0;
            continue;
          }

          const advance = (70 + p.skill * 78) * tempoMult * aiDt;
          const sway = active ? Math.sin((p.swayPhase += aiDt * 3)) * 12 * aiDt : 0;
          p.x += sway;
          p.y -= advance;
          clampPlayerToWorld(p);

          if (active) {
            p.moveDist += advance;
            p.velSpeed = advance / aiDt;
            p.walkFrame = Math.floor(p.moveDist / WALK_FRAME_DIST_PX) % 4;
            p.bobOffset = 0;
            p.facing = velocityToFacing(sway, -advance, 'up');
          } else {
            p.velSpeed = 0;
          }

          if (p.y <= activeFinishY) {
            p.survived = true;
            finishedCount += 1;
            p.finishOrder = finishedCount;
            p.facing = 'down';
          }
        }
      }

      // Cut-off check: Top 50 finish OR timer hits 0
      if ((finishedCount >= qualifyCap || roundTimeRemaining <= 0) && !roundResult) {
        if (!localPlayer.survived) {
          eliminatePlayer(
            localPlayer,
            finishedCount >= qualifyCap ? 'Top 50 Filled' : 'Time Expired'
          );
        }
      }
    },

    render(ctx, camera) {
      const { camLeft, camTop, viewWorldW, viewWorldH, zoom } = camera;
      const t = ctxArena?.tunables || getTunables();
      const startY = Math.min((t.worldSize ?? 2400) - 160, t.startLineY ?? 2060);
      if (startY >= camTop - 40 && startY <= camTop + viewWorldH + 40) {
        const syLine = Math.round((startY + PLAYER_SIZE - camTop) * zoom);
        ctx.fillStyle = '#FFB800';
        ctx.fillRect(0, syLine, Math.round(viewWorldW * zoom), Math.max(2, Math.round(4 * zoom)));
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, syLine - 2, Math.round(viewWorldW * zoom), 2);
      }
      // Draw Pink Guard overseers flanking the finish line
      const guardSprite = bakeCharacterSprite(
        {
          bodyColor: '#FF2D7A',
          skinTone: '#F5C6A0',
          hairStyle: 'none',
          hairColor: '#0B0E14',
          number: 1,
          shoes: '#0B0E14',
          mask: 'square',
          accessory: 'none',
          trail: '#FF2D7A',
        },
        'down',
        false
      );
      const guardPositions = [
        { x: 960, y: 120 },
        { x: 1440, y: 120 },
      ];
      const drawSize = Math.round(72 * zoom);
      const half = drawSize >> 1;

      for (let i = 0; i < guardPositions.length; i++) {
        const gp = guardPositions[i];
        if (
          gp.x < camLeft - 100 ||
          gp.x > camLeft + viewWorldW + 100 ||
          gp.y < camTop - 100 ||
          gp.y > camTop + viewWorldH + 100
        ) {
          continue;
        }
        const sx = Math.round((gp.x - camLeft) * zoom);
        const sy = Math.round((gp.y - camTop) * zoom);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(guardSprite, sx - half, sy - half, drawSize, drawSize);
      }
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      ctxArena = null;
      players = [];
      localPlayer = null;
    },
  };
}
