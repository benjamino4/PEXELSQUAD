/**
 * CrowdSim.js — Spawns up to 500 players (1 local + 499 AI crowd), executes
 * 10Hz AI ticks (6Hz in LOW mode) with SpatialGrid viewport + 250px wake margin
 * culling, zero-allocation visibility buffer, and adaptive Q (LOW/NORMAL) hysteresis
 * (<30 FPS for 1s -> LOW, >50 FPS for 3s -> NORMAL).
 */

import {
  AI_LOW_TICK_INTERVAL,
  AI_TICK_INTERVAL,
  AI_WAKE_MARGIN,
  CROWD_MAX_X,
  CROWD_MAX_Y,
  CROWD_MIN_X,
  CROWD_MIN_Y,
  DEAD_VISIBLE_DURATION,
  FINISH_Y,
  HIGH_FPS_RECOVERY_SEC,
  HIGH_FPS_THRESHOLD,
  LOCAL_SPAWN_X,
  LOCAL_SPAWN_Y,
  LOW_FPS_THRESHOLD,
  LOW_FPS_TRIGGER_SEC,
  LOW_QUALITY_CULL_FACTOR,
  MAX_PLAYERS,
  PLAYER_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants.js';
import { bakeCharacterSprite, randomizeCharacter } from './CharacterEngine.js';
import { createSpatialGrid } from './SpatialGrid.js';

export { createSpatialGrid };

export function velocityToFacing(dx, dy, fallback = 'up') {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 0.001 && ay < 0.001) return fallback;
  if (ax > ay) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

export function clampPlayerToWorld(player, worldW = WORLD_WIDTH, worldH = WORLD_HEIGHT) {
  const maxX = Math.max(0, worldW - PLAYER_SIZE);
  const maxY = Math.max(0, worldH - PLAYER_SIZE);
  player.x = Math.max(0, Math.min(maxX, player.x));
  player.y = Math.max(0, Math.min(maxY, player.y));
}

export function createAdaptiveQualityState() {
  return { mode: 'NORMAL', rollingFps: 60, lowSec: 0, highSec: 0 };
}

export function stepAdaptiveQuality(aq, sampleFps, dtSec, lowThreshold = LOW_FPS_THRESHOLD) {
  aq.rollingFps = aq.rollingFps * 0.4 + sampleFps * 0.6;
  if (aq.rollingFps < lowThreshold) {
    aq.lowSec += dtSec;
    aq.highSec = 0;
    if (aq.lowSec >= LOW_FPS_TRIGGER_SEC) {
      aq.mode = 'LOW';
    }
  } else if (aq.rollingFps > HIGH_FPS_THRESHOLD) {
    aq.lowSec = 0;
    aq.highSec += dtSec;
    if (aq.mode === 'LOW' && aq.highSec >= HIGH_FPS_RECOVERY_SEC) {
      aq.mode = 'NORMAL';
    }
  } else {
    aq.lowSec = Math.max(0, aq.lowSec - dtSec * 0.5);
    aq.highSec = 0;
  }
  return aq.mode;
}

export function createCrowd(localConfig, totalPlayers = MAX_PLAYERS, rng = Math.random) {
  const count = Math.max(2, totalPlayers);
  const crowd = [];

  for (let i = 1; i < count; i++) {
    const cfg = randomizeCharacter(rng);
    bakeCharacterSprite(cfg, 'up', false);
    bakeCharacterSprite(cfg, 'down', false);

    const willFailRed = rng() < 0.3;
    const reactionDelay = willFailRed
      ? 0.22 + rng() * 0.34
      : 0.08 + rng() * 0.1;

    crowd.push({
      id: i,
      isLocal: false,
      alive: true,
      survived: false,
      finishOrder: 0,
      deathTime: -1,
      config: cfg,
      x: CROWD_MIN_X + rng() * (CROWD_MAX_X - CROWD_MIN_X),
      y: CROWD_MIN_Y + rng() * (CROWD_MAX_Y - CROWD_MIN_Y),
      facing: 'up',
      speed: 78 + rng() * 44,
      velSpeed: 0,
      reactionDelay,
      skill: 0.4 + rng() * 0.6,
      stunTimer: 0,
      swayPhase: rng() * Math.PI * 2,
      swayAmp: 12 + rng() * 24,
      swaySpeed: 1.5 + rng() * 2.0,
      moveDist: rng() * 40,
      lastTrailDist: 0,
      walkFrame: 0,
      animSeed: Math.floor(rng() * 5000),
      bobOffset: 0,
    });
  }

  bakeCharacterSprite(localConfig, 'up', false);
  bakeCharacterSprite(localConfig, 'down', false);

  const localPlayer = {
    id: 0,
    isLocal: true,
    alive: true,
    survived: false,
    finishOrder: 0,
    deathTime: -1,
    config: { ...localConfig },
    x: LOCAL_SPAWN_X,
    y: LOCAL_SPAWN_Y,
    facing: 'up',
    speed: 130,
    velSpeed: 0,
    reactionDelay: 0,
    skill: 1.0,
    stunTimer: 0,
    swayPhase: 0,
    swayAmp: 0,
    swaySpeed: 0,
    moveDist: 0,
    lastTrailDist: 0,
    walkFrame: 0,
    animSeed: 0,
    bobOffset: 0,
  };

  crowd.push(localPlayer);
  return { players: crowd, localPlayer };
}

export function rerollCrowdRedReactions(
  players,
  failRatio = 0.3,
  rng = Math.random,
  aiDelayMinMs = 80,
  aiDelayMaxMs = 200
) {
  const minS = Math.max(0.02, aiDelayMinMs / 1000);
  const maxS = Math.max(minS + 0.02, aiDelayMaxMs / 1000);
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.isLocal || !p.alive || p.survived) continue;
    const fails = rng() < failRatio;
    p.reactionDelay = fails ? 0.22 + rng() * 0.34 : minS + rng() * (maxS - minS);
  }
}

export function cullVisiblePlayersInto(
  players,
  camLeft,
  camTop,
  viewWorldW,
  viewWorldH,
  out,
  spriteSize = PLAYER_SIZE,
  marginWorld = 16,
  elapsedSimTime = 0,
  cullScale = 1.0
) {
  const padX = (1 - cullScale) * viewWorldW * 0.5;
  const padY = (1 - cullScale) * viewWorldH * 0.5;
  const left = camLeft + padX - spriteSize - marginWorld;
  const right = camLeft + viewWorldW - padX + marginWorld;
  const top = camTop + padY - spriteSize - marginWorld;
  const bottom = camTop + viewWorldH - padY + marginWorld;

  const fullLeft = camLeft - spriteSize - marginWorld;
  const fullRight = camLeft + viewWorldW + marginWorld;
  const fullTop = camTop - spriteSize - marginWorld;
  const fullBottom = camTop + viewWorldH + marginWorld;

  let count = 0;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p.alive && p.deathTime >= 0 && elapsedSimTime - p.deathTime > DEAD_VISIBLE_DURATION) {
      continue;
    }
    if (p.isLocal) {
      if (p.x >= fullLeft && p.x <= fullRight && p.y >= fullTop && p.y <= fullBottom) {
        out[count++] = p;
      }
    } else if (p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) {
      out[count++] = p;
    }
  }
  out.length = count;
  return count;
}

export function isWithinWakeMargin(player, camera, viewWorldW, viewWorldH, qualityMode = 'NORMAL') {
  const margin = qualityMode === 'LOW' ? AI_WAKE_MARGIN * LOW_QUALITY_CULL_FACTOR : AI_WAKE_MARGIN;
  const wakeLeft = camera.x - viewWorldW / 2 - margin;
  const wakeRight = camera.x + viewWorldW / 2 + margin;
  const wakeTop = camera.y - viewWorldH / 2 - margin;
  const wakeBottom = camera.y + viewWorldH / 2 + margin;
  return (
    player.x >= wakeLeft &&
    player.x <= wakeRight &&
    player.y >= wakeTop &&
    player.y <= wakeBottom
  );
}

export function countAlivePlayers(players) {
  let alive = 0;
  for (let i = 0; i < players.length; i++) {
    if (players[i].alive) alive++;
  }
  return alive;
}

export function computePlayerRank(players, targetPlayer) {
  let ahead = 0;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.id === targetPlayer.id) continue;
    if (!p.alive) continue;
    if (p.y < targetPlayer.y) ahead++;
  }
  return ahead + 1;
}

export function getFinishY() {
  return FINISH_Y;
}

export function getAiTickInterval(qualityMode = 'NORMAL') {
  return qualityMode === 'LOW' ? AI_LOW_TICK_INTERVAL : AI_TICK_INTERVAL;
}

/**
 * Places ALL players (local + AI) onto the exact same horizontal starting line
 * (equal X spacing across the lane, identical Y = startY, facing up).
 * No player receives any positional head start.
 */
export function placePlayersOnStartLine(players, worldW = WORLD_WIDTH, startY = 2060) {
  if (!Array.isArray(players) || players.length === 0) return startY;
  const clampedY = Math.round(Math.max(400, Math.min(worldW - 120, startY)));
  const marginX = 90;
  const usableW = Math.max(400, worldW - marginX * 2 - PLAYER_SIZE);
  const count = players.length;

  // Deterministic center-friendly slot order so local player starts dead center
  const localIdx = players.findIndex((p) => p.isLocal);
  const ordered = players.slice();
  if (localIdx >= 0) {
    const [loc] = ordered.splice(localIdx, 1);
    ordered.splice(Math.floor(ordered.length / 2), 0, loc);
  }

  for (let i = 0; i < count; i++) {
    const p = ordered[i];
    const t = count === 1 ? 0.5 : i / (count - 1);
    p.x = Math.round(marginX + t * usableW);
    p.y = clampedY;
    p.facing = 'up';
    p.velSpeed = 0;
    p.walkFrame = 0;
    p.bobOffset = 0;
  }
  return clampedY;
}

