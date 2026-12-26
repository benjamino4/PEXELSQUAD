/**
 * InteractiveLobbyWorld.js — Shared 600x800 logical interactive pixel waiting lobby
 * for both Arena Lobby and Tournament Lobby.
 *
 * Features:
 *   - Pre-rendered offscreen pixel room (floor tiles, walls, △○□ motifs, top hanging sign)
 *   - Free local movement via virtual joystick + WASD / Arrow keys
 *   - AI/joined players wandering slowly & occasionally playing real pixel emotes
 *   - Live spawning pixel-pop effect + "@name joined" pixel toast
 *   - Real baked 16x16 pixel emote rendering via EmotePlayer (max 10 concurrent, 10Hz tick)
 *   - Smooth stepped pixel wipe transition to arena spawn
 *   - Ultra low-end friendly: DPR=1, integer pixels, viewport culling, clean teardown
 */

import { EMOTES, getEmoteById } from '../data/emotes.js';
import { getPlateStyleMeta } from '../data/numbers.js';
import {
  formatPlayerNumber,
  getScaledCharacterSprite,
  randomizeCharacter,
  validateCharacterConfig,
} from '../engine/CharacterEngine.js';
import {
  createEmotePlayer,
  drawEmoteSpriteOverlay,
  MAX_CONCURRENT_EMOTES,
} from '../engine/EmotePlayer.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { createJoystick } from './Joystick.js';
import { showToast } from './Toast.js';

export const LOBBY_WORLD_W = 600;
export const LOBBY_WORLD_H = 800;
export const LOBBY_FLOOR_BOUNDS = {
  minX: 52,
  maxX: LOBBY_WORLD_W - 52,
  minY: 168,
  maxY: LOBBY_WORLD_H - 96,
};

const SPRITE_WORLD_SIZE = 48; // 12 * 4 = 48px
const SIM_TICK_MS = 100; // 10Hz simulation & emote throttle
const MAX_VISIBLE_ACTORS = 26;
const PLAYER_SPEED = 165; // logical px/sec

export function clampLobbyPos(x, y) {
  return {
    x: Math.max(LOBBY_FLOOR_BOUNDS.minX, Math.min(LOBBY_FLOOR_BOUNDS.maxX, x)),
    y: Math.max(LOBBY_FLOOR_BOUNDS.minY, Math.min(LOBBY_FLOOR_BOUNDS.maxY, y)),
  };
}

export function getCountdownColorPhase(secondsLeft, totalSec = 15) {
  if (secondsLeft <= 4) return { phase: 'red', hex: '#E63946' };
  if (secondsLeft <= Math.max(6, Math.floor(totalSec * 0.55))) {
    return { phase: 'yellow', hex: '#FFB800' };
  }
  return { phase: 'green', hex: '#00B86B' };
}

function buildLobbyRoomBuffer() {
  const buf = document.createElement('canvas');
  buf.width = LOBBY_WORLD_W;
  buf.height = LOBBY_WORLD_H;
  const ctx = buf.getContext('2d');
  if (!ctx) return buf;
  ctx.imageSmoothingEnabled = false;

  // Outer void
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, LOBBY_WORLD_W, LOBBY_WORLD_H);

  // Top & side brick walls
  ctx.fillStyle = '#161C28';
  ctx.fillRect(20, 20, LOBBY_WORLD_W - 40, 128);
  ctx.fillStyle = '#12161E';
  ctx.fillRect(20, 148, LOBBY_WORLD_W - 40, LOBBY_WORLD_H - 168);

  // Wall brick lines
  ctx.fillStyle = '#0B0E14';
  for (let y = 20; y <= 148; y += 24) {
    ctx.fillRect(20, y, LOBBY_WORLD_W - 40, 2);
  }
  for (let row = 0; row < 5; row++) {
    const offset = row % 2 === 0 ? 0 : 28;
    for (let x = 20 + offset; x < LOBBY_WORLD_W - 20; x += 56) {
      ctx.fillRect(x, 20 + row * 24, 2, 24);
    }
  }

  // Pixel floor checker grid
  const tile = 40;
  for (let y = 148; y < LOBBY_WORLD_H - 48; y += tile) {
    for (let x = 28; x < LOBBY_WORLD_W - 28; x += tile) {
      const alt = ((x / tile + y / tile) | 0) % 2 === 0;
      ctx.fillStyle = alt ? '#1A1F2C' : '#161B26';
      ctx.fillRect(x, y, tile, tile);
      // Subtle pixel corner bevel
      ctx.fillStyle = alt ? '#232A3B' : '#1D2432';
      ctx.fillRect(x, y, tile, 2);
      ctx.fillRect(x, y, 2, tile);
    }
  }

  // Center arena lane markings + △ ○ □ floor motifs
  ctx.fillStyle = '#242E42';
  ctx.fillRect(48, 430, LOBBY_WORLD_W - 96, 4);
  ctx.fillRect(298, 172, 4, LOBBY_WORLD_H - 252);

  // Draw crisp pixel △ ○ □ motifs on wall
  const drawGlyph = (pattern, ox, oy, scale, color) => {
    ctx.fillStyle = color;
    for (let r = 0; r < pattern.length; r++) {
      for (let c = 0; c < pattern[r].length; c++) {
        if (pattern[r][c] === '1') {
          ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
        }
      }
    }
  };

  const tri = [
    '0001000',
    '0010100',
    '0100010',
    '0100010',
    '1000001',
    '1111111',
  ];
  const cir = [
    '0111110',
    '1000001',
    '1000001',
    '1000001',
    '1000001',
    '0111110',
  ];
  const sqr = [
    '1111111',
    '1000001',
    '1000001',
    '1000001',
    '1000001',
    '1111111',
  ];

  drawGlyph(tri, 56, 74, 5, '#00B86B');
  drawGlyph(cir, 282, 74, 5, '#FFB800');
  drawGlyph(sqr, 508, 74, 5, '#FF2D7A');

  // Subtle floor motif stamps
  drawGlyph(cir, 265, 396, 10, '#20283A');

  // Perimeter chunky wall borders
  ctx.fillStyle = '#2D3A54';
  ctx.fillRect(20, 144, LOBBY_WORLD_W - 40, 8);
  ctx.fillRect(20, 20, 8, LOBBY_WORLD_H - 40);
  ctx.fillRect(LOBBY_WORLD_W - 28, 20, 8, LOBBY_WORLD_H - 40);
  ctx.fillRect(20, LOBBY_WORLD_H - 48, LOBBY_WORLD_W - 40, 8);

  // Corner pillars
  const pillars = [
    [20, 20],
    [LOBBY_WORLD_W - 40, 20],
    [20, LOBBY_WORLD_H - 56],
    [LOBBY_WORLD_W - 40, LOBBY_WORLD_H - 56],
  ];
  for (const [px, py] of pillars) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(px, py, 20, 36);
    ctx.fillStyle = '#FF2D7A';
    ctx.fillRect(px + 2, py + 2, 16, 8);
    ctx.fillStyle = '#2D3A54';
    ctx.fillRect(px + 2, py + 12, 16, 22);
  }

  // Spawn mat in bottom-center
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(236, 560, 128, 72);
  ctx.fillStyle = '#00B86B';
  ctx.fillRect(240, 564, 120, 64);
  ctx.fillStyle = '#12161E';
  ctx.fillRect(246, 570, 108, 52);
  ctx.fillStyle = '#00B86B';
  ctx.fillRect(294, 588, 12, 16);

  return buf;
}

const WAITING_POOL = EMOTES.filter((e) => e.context === 'waiting');
const TAUNT_POOL = EMOTES.filter((e) => e.context === 'taunt' || e.context === 'gg');
const DEFAULT_AI_NAMES = [
  '@PixelViper', '@NeonKoi', '@PinkOps', '@GoldDash', '@ZeroLag',
  '@SquidBot', '@ByteFox', '@Dash99', '@VoltKid', '@MintRunner',
  '@RubyMask', '@HexAce', '@Koi456', '@Ghost007',
];

function makeAiConfig(seedNum) {
  const r = randomizeCharacter(() => {
    seedNum = (seedNum * 1664525 + 1013904223) >>> 0;
    return seedNum / 4294967296;
  });
  const styles = ['plain', 'striped', 'outlined', 'neon', 'gold'];
  return validateCharacterConfig({
    ...r,
    plateStyle: styles[seedNum % styles.length],
  });
}

export function createInteractiveLobbyWorld({
  canvas,
  joystickPadEl = null,
  joystickKnobEl = null,
  title = 'WAITING ROOM',
  subtitle = 'ROUND 1',
  maxPlayers = 50,
  totalCountdownSec = 15,
  initialActors = [],
  onEmoteCooldown = null,
}) {
  canvas.width = LOBBY_WORLD_W;
  canvas.height = LOBBY_WORLD_H;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;

  const roomBuffer = buildLobbyRoomBuffer();
  const emotePlayer = createEmotePlayer();
  const actors = [];
  const keys = new Set();

  let secondsLeft = totalCountdownSec;
  let playerCount = Math.max(1, initialActors.length);
  let destroyed = false;
  let transitionProgress = -1; // -1 = inactive, 0..1 = pixel wipe
  let transitionCb = null;
  let lastFrameAt = performance.now();
  let simAccMs = 0;
  let rafId = null;

  // Initialize local actor
  const localActor = {
    id: 'local',
    name: GameState.playerName || 'You',
    isLocal: true,
    x: LOBBY_WORLD_W / 2,
    y: 596,
    facing: 'down',
    vx: 0,
    vy: 0,
    popTimer: 0.45,
    idleMs: 0,
    config: Inventory.applyEquippedToCharacter(GameState.character),
    bannerColor: Inventory.getEquippedBanner()?.previewColor || '#2D3A54',
    wanderTarget: null,
    nextEmoteAt: 0,
  };
  actors.push(localActor);

  const waitingEmoteId = () => Inventory.getEquippedId('emote_waiting') || 'emote_wait_wave';
  const playLocalIdleWaiting = (nowMs = Date.now()) => {
    const em = getEmoteById(waitingEmoteId());
    if (em) {
      emotePlayer.play('local', em, { isLocal: true, enforceCooldown: false, now: nowMs });
    }
  };

  function addRemoteActor(entry, announce = false) {
    if (!entry) return;
    const id = entry.id || `bot_${actors.length}_${Math.random().toString(36).slice(2, 6)}`;
    if (actors.some((a) => a.id === id)) return;
    if (actors.length >= MAX_VISIBLE_ACTORS) return;

    const x = LOBBY_FLOOR_BOUNDS.minX + 24 + Math.random() * (LOBBY_FLOOR_BOUNDS.maxX - LOBBY_FLOOR_BOUNDS.minX - 48);
    const y = LOBBY_FLOOR_BOUNDS.minY + 18 + Math.random() * (LOBBY_FLOOR_BOUNDS.maxY - LOBBY_FLOOR_BOUNDS.minY - 120);
    const actor = {
      id,
      name: entry.name || DEFAULT_AI_NAMES[actors.length % DEFAULT_AI_NAMES.length],
      isLocal: false,
      x,
      y,
      facing: ['down', 'left', 'right', 'up'][Math.floor(Math.random() * 4)],
      vx: 0,
      vy: 0,
      popTimer: 0.55,
      idleMs: Math.random() * 1000,
      config: entry.config ? validateCharacterConfig(entry.config) : makeAiConfig(actors.length * 9173 + Date.now()),
      bannerColor: entry.bannerColor || '#1A1F2C',
      wanderTarget: null,
      waitTimer: 0.8 + Math.random() * 2.5,
      nextEmoteAt: performance.now() + 1000 + Math.random() * 4500,
    };
    actors.push(actor);
    if (announce && typeof window !== 'undefined') {
      showToast(`${actor.name} joined`, 'info');
    }
  }

  // Seed initial actors (remote participants from tournament or season crowd)
  for (const p of initialActors) {
    if (p?.isLocal) continue;
    addRemoteActor(p, false);
  }

  // Joystick setup
  let joyVec = { x: 0, y: 0 };
  const joystick = joystickPadEl
    ? createJoystick(joystickPadEl, joystickKnobEl, (dx, dy) => {
        joyVec = { x: dx, y: dy };
      })
    : null;

  const onKeyDown = (e) => {
    const k = e.key?.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
      keys.add(k);
    }
  };
  const onKeyUp = (e) => {
    keys.delete(e.key?.toLowerCase());
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function getMoveInput() {
    let dx = joyVec.x;
    let dy = joyVec.y;
    if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
    if (keys.has('arrowright') || keys.has('d')) dx += 1;
    if (keys.has('arrowup') || keys.has('w')) dy -= 1;
    if (keys.has('arrowdown') || keys.has('s')) dy += 1;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    return { dx, dy };
  }

  function stepSimulation(dtSec, nowMs) {
    const wallNow = Date.now();
    // Update local player movement
    const { dx, dy } = getMoveInput();
    const moving = Math.hypot(dx, dy) > 0.08;

    if (moving && transitionProgress < 0) {
      const nextPos = clampLobbyPos(localActor.x + dx * PLAYER_SPEED * dtSec, localActor.y + dy * PLAYER_SPEED * dtSec);
      localActor.x = nextPos.x;
      localActor.y = nextPos.y;
      localActor.idleMs = 0;
      if (Math.abs(dx) > Math.abs(dy)) {
        localActor.facing = dx < 0 ? 'left' : 'right';
      } else {
        localActor.facing = dy < 0 ? 'up' : 'down';
      }
      // Cancel emote immediately when moving
      emotePlayer.cancelOnMoveOrRoundStart('local');
    } else {
      localActor.idleMs += dtSec * 1000;
      if (localActor.idleMs >= 900 && !emotePlayer.getActiveEntry('local', wallNow)) {
        playLocalIdleWaiting(wallNow);
      }
    }
    if (localActor.popTimer > 0) localActor.popTimer = Math.max(0, localActor.popTimer - dtSec);

    // Refresh local config occasionally if changed
    localActor.config = Inventory.applyEquippedToCharacter(GameState.character);

    // Update remote AI actors (wander + occasional real emotes)
    for (let i = 1; i < actors.length; i++) {
      const a = actors[i];
      if (a.popTimer > 0) a.popTimer = Math.max(0, a.popTimer - dtSec);

      if (a.wanderTarget) {
        const tx = a.wanderTarget.x - a.x;
        const ty = a.wanderTarget.y - a.y;
        const dist = Math.hypot(tx, ty);
        if (dist < 10) {
          a.wanderTarget = null;
          a.waitTimer = 1.6 + Math.random() * 2.8;
        } else {
          const spd = 48;
          const step = Math.min(dist, spd * dtSec);
          a.x += (tx / dist) * step;
          a.y += (ty / dist) * step;
          if (Math.abs(tx) > Math.abs(ty)) a.facing = tx < 0 ? 'left' : 'right';
          else a.facing = ty < 0 ? 'up' : 'down';
          emotePlayer.cancelOnMoveOrRoundStart(a.id);
        }
      } else {
        a.waitTimer -= dtSec;
        if (a.waitTimer <= 0) {
          a.wanderTarget = {
            x: LOBBY_FLOOR_BOUNDS.minX + 20 + Math.random() * (LOBBY_FLOOR_BOUNDS.maxX - LOBBY_FLOOR_BOUNDS.minX - 40),
            y: LOBBY_FLOOR_BOUNDS.minY + 14 + Math.random() * (LOBBY_FLOOR_BOUNDS.maxY - LOBBY_FLOOR_BOUNDS.minY - 70),
          };
        } else if (nowMs >= a.nextEmoteAt && !Inventory.isHideEmotes()) {
          const useTaunt = Math.random() < 0.25;
          const pool = useTaunt ? TAUNT_POOL : WAITING_POOL;
          const em = pool[Math.floor(Math.random() * pool.length)];
          if (em) {
            emotePlayer.play(a.id, em, { isLocal: false, enforceCooldown: false, now: wallNow });
          }
          a.nextEmoteAt = nowMs + 3500 + Math.random() * 4500;
        }
      }
    }
  }

  function drawSign() {
    if (!ctx) return;
    const { hex: cdColor } = getCountdownColorPhase(secondsLeft, totalCountdownSec);

    // Hanging chains
    ctx.fillStyle = '#000000';
    ctx.fillRect(148, 22, 6, 18);
    ctx.fillRect(446, 22, 6, 18);

    // Pixel board
    ctx.fillStyle = '#000000';
    ctx.fillRect(114, 34, 372, 92);
    ctx.fillStyle = '#12161E';
    ctx.fillRect(118, 38, 364, 84);
    ctx.fillStyle = cdColor;
    ctx.fillRect(118, 38, 364, 6);
    ctx.fillRect(118, 116, 364, 6);

    ctx.textAlign = 'center';
    ctx.font = 'bold 16px "Press Start 2P", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(String(title).slice(0, 18).toUpperCase(), LOBBY_WORLD_W / 2, 68);

    ctx.font = 'bold 12px "Press Start 2P", monospace';
    ctx.fillStyle = cdColor;
    const cdText = `00:${String(Math.max(0, Math.floor(secondsLeft))).padStart(2, '0')}`;
    ctx.fillText(`${String(subtitle).slice(0, 10).toUpperCase()} · ${cdText}`, LOBBY_WORLD_W / 2, 92);

    ctx.fillStyle = '#8F9BBF';
    ctx.fillText(`PLAYERS: ${playerCount} / ${maxPlayers}`, LOBBY_WORLD_W / 2, 110);
  }

  function drawActor(a, nowMs) {
    if (!ctx) return;
    const wallNow = Date.now();
    // Viewport culling check
    if (a.x < -60 || a.x > LOBBY_WORLD_W + 60 || a.y < -60 || a.y > LOBBY_WORLD_H + 60) return;

    const popScale = a.popTimer > 0 ? Math.max(0.2, 1 - a.popTimer * 0.8 + Math.sin(a.popTimer * 18) * 0.25) : 1;
    const size = Math.round(SPRITE_WORLD_SIZE * popScale);
    const activeEmote = emotePlayer.getActiveEntry(a.id, wallNow);
    const pose = activeEmote?.frame || null;
    const facing = pose?.facing || a.facing;
    const drawX = Math.round(a.x - size / 2 + (pose?.dx || 0) * 3);
    const drawY = Math.round(a.y - size + (pose?.dy || 0) * 3);

    // Pixel shadow under feet
    ctx.fillStyle = '#000000';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(Math.round(a.x - size * 0.38), Math.round(a.y - 4), Math.round(size * 0.76), 8);
    ctx.globalAlpha = 1;

    // Live spawn pixel ring pop effect
    if (a.popTimer > 0) {
      const ringSize = Math.round((1 - a.popTimer / 0.55) * 64 + 16);
      ctx.fillStyle = a.isLocal ? '#00B86B' : '#FFB800';
      ctx.fillRect(Math.round(a.x - ringSize / 2), Math.round(a.y - 8), ringSize, 4);
      ctx.fillRect(Math.round(a.x - ringSize / 2), Math.round(a.y - 8 - ringSize * 0.35), 4, Math.round(ringSize * 0.35));
      ctx.fillRect(Math.round(a.x + ringSize / 2 - 4), Math.round(a.y - 8 - ringSize * 0.35), 4, Math.round(ringSize * 0.35));
    }

    // Draw CharacterEngine sprite with pose transform
    const sprite = getScaledCharacterSprite(a.config, facing, SPRITE_WORLD_SIZE);
    if (sprite) {
      ctx.save();
      const cx = drawX + size / 2;
      const cy = drawY + size / 2;
      ctx.translate(cx, cy);
      if (pose?.tiltDeg) ctx.rotate((pose.tiltDeg * Math.PI) / 180);
      if (pose?.squash && pose.squash !== 1) ctx.scale(1 / pose.squash, pose.squash);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    }

    // Draw real baked pixel emote overlay (never text words!)
    if (activeEmote && (!Inventory.isHideEmotes() || a.isLocal)) {
      drawEmoteSpriteOverlay(ctx, a.x, drawY, size, activeEmote.emote, activeEmote.elapsedMs);
    }

    // Local player crisp pixel marker & plate tag below feet
    const plateMeta = getPlateStyleMeta(a.config?.plateStyle || 'plain');
    const numLabel = `#${formatPlayerNumber(a.config?.number || 42, a.config?.numberCode || null)}`;
    ctx.textAlign = 'center';
    ctx.font = 'bold 9px "Press Start 2P", monospace';
    const tagW = Math.max(46, numLabel.length * 10 + 12);
    const tagX = Math.round(a.x - tagW / 2);
    const tagY = Math.round(a.y + 6);

    ctx.fillStyle = '#000000';
    ctx.fillRect(tagX - 2, tagY - 2, tagW + 4, 18);
    ctx.fillStyle = a.isLocal ? plateMeta.bg : '#12161E';
    ctx.fillRect(tagX, tagY, tagW, 14);
    if (a.isLocal) {
      ctx.fillStyle = plateMeta.border || '#00B86B';
      ctx.fillRect(tagX, tagY, tagW, 2);
      ctx.fillRect(tagX, tagY + 12, tagW, 2);
    }
    ctx.fillStyle = a.isLocal ? plateMeta.ink : '#8F9BBF';
    ctx.fillText(numLabel, Math.round(a.x), tagY + 11);

    if (a.isLocal) {
      // Subtle pixel chevron above local player
      const bob = Math.floor(nowMs / 250) % 2 === 0 ? 0 : 4;
      ctx.fillStyle = '#00B86B';
      ctx.fillRect(Math.round(a.x - 6), drawY - 16 + bob, 12, 4);
      ctx.fillRect(Math.round(a.x - 2), drawY - 12 + bob, 4, 4);
    }
  }

  function renderFrame(nowMs) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(roomBuffer, 0, 0);
    drawSign();

    // Sort actors by Y depth so front sprites overlap naturally
    const sorted = actors.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < sorted.length; i++) {
      drawActor(sorted[i], nowMs);
    }

    // Smooth stepped pixel wipe transition to arena spawn
    if (transitionProgress >= 0) {
      const cols = 10;
      const rows = 14;
      const cw = LOBBY_WORLD_W / cols;
      const ch = LOBBY_WORLD_H / rows;
      ctx.fillStyle = '#0B0E14';
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const threshold = (r * cols + c) / (cols * rows) * 0.7;
          if (transitionProgress >= threshold) {
            ctx.fillRect(Math.floor(c * cw), Math.floor(r * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
          }
        }
      }
    }
  }

  function loop(nowMs) {
    if (destroyed) return;
    const dt = Math.min(0.1, (nowMs - lastFrameAt) / 1000);
    lastFrameAt = nowMs;

    simAccMs += dt * 1000;
    if (simAccMs >= SIM_TICK_MS) {
      const stepSec = Math.min(0.25, simAccMs / 1000);
      simAccMs = 0;
      stepSimulation(stepSec, nowMs);
    }

    if (transitionProgress >= 0) {
      transitionProgress = Math.min(1, transitionProgress + dt * 2.8);
      if (transitionProgress >= 1 && transitionCb) {
        const cb = transitionCb;
        transitionCb = null;
        cb();
      }
    }

    renderFrame(nowMs);
    rafId = window.requestAnimationFrame(loop);
  }

  playLocalIdleWaiting();
  renderFrame(lastFrameAt);
  rafId = window.requestAnimationFrame(loop);

  return {
    setCountdown(sec, count = playerCount) {
      secondsLeft = sec;
      playerCount = count;
    },
    setMeta({ title: nextTitle, subtitle: nextSubtitle, maxPlayers: nextMax } = {}) {
      if (nextTitle) title = nextTitle;
      if (nextSubtitle) subtitle = nextSubtitle;
      if (nextMax) maxPlayers = nextMax;
    },
    spawnParticipant(entry, announce = true) {
      playerCount = Math.min(maxPlayers, playerCount + (entry?.skipCount ? 0 : 1));
      addRemoteActor(entry, announce);
    },
    triggerEmote(contextSlot, fallbackId) {
      const em = getEmoteById(Inventory.getEquippedId(contextSlot) || fallbackId);
      if (!em) return { ok: false, reason: 'missing' };
      const enforceCooldown = contextSlot !== 'emote_waiting';
      const res = emotePlayer.play('local', em, { isLocal: true, enforceCooldown });
      if (!res.ok && res.reason === 'cooldown') {
        if (onEmoteCooldown) onEmoteCooldown(res.remainingMs);
        else showToast(`COOLDOWN ${Math.ceil(res.remainingMs / 1000)}S`, 'info');
      }
      return res;
    },
    cancelAllEmotes() {
      emotePlayer.cancelOnMoveOrRoundStart();
    },
    playExitTransition(onDone) {
      emotePlayer.cancelOnMoveOrRoundStart();
      if (transitionProgress >= 0) return;
      transitionProgress = 0;
      transitionCb = onDone;
    },
    getActorCount() {
      return actors.length;
    },
    destroy() {
      destroyed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      joystick?.destroy();
      emotePlayer.clearAll();
    },
  };
}
