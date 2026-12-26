/**
 * CrowdSim.js — Spawns 500 players (1 local + 499 AI crowd), executes 10Hz AI ticks
 * with offscreen +300px sleeping, provides zero-allocation viewport culling,
 * adaptive Q (LOW/NORMAL) FPS hysteresis, and nearby survivor snapshot lookup.
 */

import {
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
  MAX_PLAYERS,
  PLAYER_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants.js';
import { bakeCharacterSprite, randomizeCharacter } from './CharacterEngine.js';

export function velocityToFacing(dx, dy, fallback = 'up') {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 0.001 && ay < 0.001) return fallback;
  if (ax > ay) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

export function clampPlayerToWorld(player) {
  const maxX = WORLD_WIDTH - PLAYER_SIZE;
  const maxY = WORLD_HEIGHT - PLAYER_SIZE;
  player.x = Math.max(0, Math.min(maxX, player.x));
  player.y = Math.max(0, Math.min(maxY, player.y));
}

export function createAdaptiveQualityState() {
  return { mode: 'NORMAL', rollingFps: 60, lowSec: 0, highSec: 0 };
}

export function stepAdaptiveQuality(aq, sampleFps, dtSec) {
  aq.rollingFps = aq.rollingFps * 0.4 + sampleFps * 0.6;
  if (aq.rollingFps < LOW_FPS_THRESHOLD) {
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
    // Pre-bake base directional sprites for instant first frame
    bakeCharacterSprite(cfg, 'up', false);
    bakeCharacterSprite(cfg, 'down', false);

    // ~30% fail rate in Red Light (reactionDelay > 220ms vs 80-160ms safe)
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
      skill: 0.4 + rng() * 0.6, // Rhythm Sprint skill 0.4..1.0
      stunTimer: 0,
      swayPhase: rng() * Math.PI * 2,
      swayAmp: 12 + rng() * 24,
      swaySpeed: 1.5 + rng() * 2.0,
      moveDist: rng() * 40,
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
    bobOffset: 0,
  };

  crowd.push(localPlayer);
  return { players: crowd, localPlayer };
}

export function rerollCrowdRedReactions(players, failRatio = 0.3, rng = Math.random) {
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.isLocal || !p.alive || p.survived) continue;
    const fails = rng() < failRatio;
    p.reactionDelay = fails ? 0.22 + rng() * 0.34 : 0.08 + rng() * 0.1;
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

export function isWithinWakeMargin(player, camera, viewWorldW, viewWorldH) {
  const wakeLeft = camera.x - viewWorldW / 2 - AI_WAKE_MARGIN;
  const wakeRight = camera.x + viewWorldW / 2 + AI_WAKE_MARGIN;
  const wakeTop = camera.y - viewWorldH / 2 - AI_WAKE_MARGIN;
  const wakeBottom = camera.y + viewWorldH / 2 + AI_WAKE_MARGIN;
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

export function getAiTickInterval() {
  return AI_TICK_INTERVAL;
}
