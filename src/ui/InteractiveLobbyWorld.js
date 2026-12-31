/**
 * InteractiveLobbyWorld.js — Responsive interactive pixel waiting lobby
 * for both Arena Lobby (full-viewport expandable) and Tournament Lobby.
 *
 * Features:
 *   - Dynamically fills container width/height with crisp integer pixel floor tiles
 *   - Optional hanging sign (disabled in Arena Lobby to avoid duplicating unified HUD)
 *   - Free local movement via virtual joystick + WASD / Arrow keys
 *   - Interactive RULES / INTEL terminals & PRACTICE dummy with [E] / tap prompts
 *   - AI/joined players wandering slowly & occasionally playing real pixel emotes
 *   - 2-second pixel-art speech bubbles above actors on WAVE / TAUNT / GG
 *   - Smooth stepped pixel wipe transition to arena spawn
 */

import { EMOTES, getEmoteById } from '../data/emotes.js';
import { getPlateStyleMeta } from '../data/numbers.js';
import {
  formatPlayerNumber,
  getScaledIdleSprite,
  getScaledWalkSprite,
  randomizeCharacter,
  validateCharacterConfig,
} from '../engine/CharacterEngine.js';
import {
  createEmotePlayer,
  drawEmoteOnCharacter,
} from '../engine/EmotePlayer.js';
import { getExtRules } from '../admin/AdminRules.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { createJoystick } from './Joystick.js';
import { showToast } from './Toast.js';
import {
  drawPixelRectsOnCanvas,
  getDynamicPlayerRects,
} from '../components/PixelAssets.js';
import {
  buildDormitoryRoomBuffer,
  DORM_ACTOR_SLOTS,
  DORM_CENTER,
  DORM_COLLIDERS,
  DORM_FLOOR_BOUNDS,
  DORM_GUARDS,
  DORM_SPAWN,
  DORM_STATIONS,
  DORM_WORLD_H,
  DORM_WORLD_W,
  drawDormDynamicProps,
  drawPinkGuard,
  drawSuspendedPiggyBank,
  resolveDormCollisions,
} from './DormitoryWorld.js';
import {
  createDormNpcRoster,
  DORM_HUDDLES,
  DORM_PATROL_POINTS,
  faceToward,
  getAmbientLine,
  getEmoteReactionLine,
  getInteractLine,
  NPC_ARCHETYPES,
  padThreeDigit,
  separateDormActors,
} from './DormNpcAI.js';

function isPostersHiddenByPlayer() {
  try {
    return window.localStorage.getItem('pixel_squid_hide_posters') === '1';
  } catch {
    return false;
  }
}

const DEFAULT_TIPS_BY_GAME = {
  red_light: [
    'TIP: Hold still BEFORE the doll turns!',
    'TIP: Watch for the amber ! warning cue.',
    'TIP: Release movement on RED to freeze fast.',
  ],
  rhythm_sprint: [
    'TIP: Tap beats as tiles cross the target line!',
    'TIP: Chain streaks for a sprint speed boost.',
    'TIP: Missed beats slow you down — stay steady!',
  ],
  tug_of_war: [
    'TIP: Keep tension inside the glowing green zone!',
    'TIP: Tap in sync with your team pull surge.',
    'TIP: Over-pulling wastes stamina fast.',
  ],
  default: [
    'TIP: Hold still before the doll turns!',
    'TIP: Watch the top scoreboard for round cues.',
    'TIP: Trigger WAVE or TAUNT to rally the room!',
  ],
};

function getTipsForTitle(gameId = '', title = '') {
  const key = `${String(gameId || '')} ${String(title || '')}`.toLowerCase();
  if (key.includes('rhythm') || key.includes('sprint')) return DEFAULT_TIPS_BY_GAME.rhythm_sprint;
  if (key.includes('tug')) return DEFAULT_TIPS_BY_GAME.tug_of_war;
  if (key.includes('red') || key.includes('light') || key.includes('doll')) return DEFAULT_TIPS_BY_GAME.red_light;
  return DEFAULT_TIPS_BY_GAME.default;
}

export const LOBBY_WORLD_W = 600;
export const LOBBY_WORLD_H = 800;
export const LOBBY_FLOOR_BOUNDS = {
  minX: 52,
  maxX: LOBBY_WORLD_W - 52,
  minY: 168,
  maxY: LOBBY_WORLD_H - 96,
};

const SPRITE_WORLD_SIZE = 48; // 16 * 3 = 48px
const SIM_TICK_MS = 100; // 10Hz emote & AI throttle
const MAX_VISIBLE_ACTORS = 30;
const MAX_TRAIL_PARTICLES = 60;
const PLAYER_SPEED = 185; // logical px/sec
const REACTION_BUBBLE_MS = 2200;
const NPC_CHAT_BUBBLE_MS = 3400;

export function clampLobbyPos(x, y) {
  return {
    x: Math.max(LOBBY_FLOOR_BOUNDS.minX, Math.min(LOBBY_FLOOR_BOUNDS.maxX, x)),
    y: Math.max(LOBBY_FLOOR_BOUNDS.minY, Math.min(LOBBY_FLOOR_BOUNDS.maxY, y)),
  };
}

function clampToBounds(x, y, bounds) {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, y)),
  };
}

export function getCountdownColorPhase(secondsLeft, totalSec = 15) {
  if (secondsLeft <= 4) return { phase: 'red', hex: '#E63946' };
  if (secondsLeft <= Math.max(6, Math.floor(totalSec * 0.55))) {
    return { phase: 'yellow', hex: '#FFB800' };
  }
  return { phase: 'green', hex: '#00B86B' };
}

function computeFloorLayout(worldW, worldH, showHeaderSign = true) {
  const wallH = showHeaderSign ? 148 : 84;
  const floorTop = wallH + 8;
  const floorBottom = worldH - 40;
  const floorH = Math.max(220, floorBottom - floorTop);
  const cx = Math.round(worldW / 2);
  const isWide = worldW >= 820;

  const bounds = {
    minX: 52,
    maxX: worldW - 52,
    minY: floorTop + 26,
    maxY: worldH - 64,
  };

  // Place the 3 interactive glowing stations comfortably across the upper-mid floor
  const stY = Math.round(floorTop + Math.min(130, floorH * 0.28));
  const dummyY = Math.round(floorTop + Math.min(116, floorH * 0.25));
  const leftStX = Math.round(isWide ? Math.max(150, worldW * 0.22) : Math.max(110, worldW * 0.2));
  const rightStX = Math.round(isWide ? Math.min(worldW - 150, worldW * 0.78) : Math.min(worldW - 110, worldW * 0.8));

  const stations = [
    {
      id: 'terminal_rules',
      kind: 'terminal',
      label: 'RULES',
      x: leftStX,
      y: stY,
      radius: 88,
      accent: '#00E5FF',
      tipIndex: 0,
    },
    {
      id: 'practice_dummy',
      kind: 'dummy',
      label: 'PRACTICE',
      x: cx,
      y: dummyY,
      radius: 88,
      accent: '#FFB800',
      tipIndex: 1,
    },
    {
      id: 'terminal_intel',
      kind: 'terminal',
      label: 'INTEL',
      x: rightStX,
      y: stY,
      radius: 88,
      accent: '#00B86B',
      tipIndex: 2,
    },
  ];

  // Bunk beds along the left side, supply crates along the right side
  const lowerPropY = Math.round(floorTop + Math.min(floorH * 0.64, floorH - 96));
  const bunks = isWide
    ? [
        { x: Math.round(Math.max(66, worldW * 0.08)), y: lowerPropY - 22 },
        { x: Math.round(Math.max(166, worldW * 0.19)), y: lowerPropY - 22 },
      ]
    : [{ x: 64, y: lowerPropY - 26 }];

  const crateBaseX = isWide ? Math.round(worldW - 180) : Math.round(worldW - 156);
  const crateBaseY = lowerPropY - 12;

  const spawn = {
    x: cx,
    y: Math.round(Math.min(bounds.maxY - 18, floorTop + floorH * 0.78)),
  };

  // Pedestal slots for spreading out initial and newly joining participants
  const slots = [
    [Math.round(worldW * 0.2), Math.round(floorTop + floorH * 0.45)],
    [cx, Math.round(floorTop + floorH * 0.48)],
    [Math.round(worldW * 0.8), Math.round(floorTop + floorH * 0.45)],
    [Math.round(worldW * 0.34), Math.round(floorTop + floorH * 0.66)],
    [spawn.x, spawn.y],
    [Math.round(worldW * 0.66), Math.round(floorTop + floorH * 0.66)],
  ];
  if (isWide) {
    slots.push(
      [Math.round(worldW * 0.38), Math.round(floorTop + floorH * 0.34)],
      [Math.round(worldW * 0.62), Math.round(floorTop + floorH * 0.34)],
      [Math.round(worldW * 0.14), Math.round(floorTop + floorH * 0.28)],
      [Math.round(worldW * 0.86), Math.round(floorTop + floorH * 0.28)]
    );
  }

  // Wall posters positioned inside playable room without hitting the top stations
  const posterYTop = floorTop + 14;
  const posterYMid = Math.round(floorTop + floorH * 0.44);
  const posters = isWide
    ? [
        { x: 42, y: posterYTop, w: 102, h: 60 },
        { x: worldW - 144, y: posterYTop, w: 102, h: 60 },
        { x: 42, y: posterYMid, w: 102, h: 60 },
        { x: worldW - 144, y: posterYMid, w: 102, h: 60 },
        { x: Math.round(cx - 50), y: posterYTop, w: 100, h: 48 },
      ]
    : [
        { x: 42, y: posterYTop, w: 92, h: 56 },
        { x: worldW - 134, y: posterYTop, w: 92, h: 56 },
        { x: 42, y: posterYMid, w: 92, h: 56 },
        { x: worldW - 134, y: posterYMid, w: 92, h: 56 },
        { x: Math.round(cx - 46), y: posterYTop, w: 92, h: 46 },
      ];

  const gateW = 112;
  const gateX = Math.round(isWide ? worldW - gateW - 44 : worldW - gateW - 32);

  return {
    worldW,
    worldH,
    wallH,
    floorTop,
    floorBottom,
    floorH,
    cx,
    isWide,
    bounds,
    stations,
    bunks,
    crateBaseX,
    crateBaseY,
    spawn,
    slots,
    posters,
    gateX,
    gateW,
  };
}

function buildLobbyRoomBuffer(layout, showHeaderSign = true) {
  const { worldW, worldH, wallH, floorBottom, cx, isWide, stations, bunks, crateBaseX, crateBaseY, spawn, gateX, gateW } = layout;
  const buf = document.createElement('canvas');
  buf.width = worldW;
  buf.height = worldH;
  const ctx = buf.getContext('2d');
  if (!ctx) return buf;
  ctx.imageSmoothingEnabled = false;

  // Outer void
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, worldW, worldH);

  // Top brick wall & dark floor base
  ctx.fillStyle = '#161C28';
  ctx.fillRect(16, 12, worldW - 32, wallH - 12);
  ctx.fillStyle = '#12161E';
  ctx.fillRect(16, wallH, worldW - 32, worldH - wallH - 16);

  // Wall brick lines
  ctx.fillStyle = '#0B0E14';
  for (let y = 12; y <= wallH; y += 22) {
    ctx.fillRect(16, y, worldW - 32, 2);
  }
  const brickRows = Math.ceil((wallH - 12) / 22);
  for (let row = 0; row < brickRows; row++) {
    const offset = row % 2 === 0 ? 0 : 28;
    for (let x = 16 + offset; x < worldW - 16; x += 56) {
      ctx.fillRect(x, 12 + row * 22, 2, 22);
    }
  }

  // Full-width pixel floor checker grid
  const tile = 40;
  for (let y = wallH; y < floorBottom; y += tile) {
    for (let x = 24; x < worldW - 24; x += tile) {
      const alt = (((x - 24) / tile + (y - wallH) / tile) | 0) % 2 === 0;
      const tw = Math.min(tile, worldW - 24 - x);
      const th = Math.min(tile, floorBottom - y);
      ctx.fillStyle = alt ? '#1A202E' : '#151B27';
      ctx.fillRect(x, y, tw, th);
      // Subtle pixel corner bevel
      ctx.fillStyle = alt ? '#232C3F' : '#1C2434';
      ctx.fillRect(x, y, tw, 2);
      ctx.fillRect(x, y, 2, th);
    }
  }

  // Center arena lane markings
  const midY = Math.round(wallH + (floorBottom - wallH) * 0.5);
  ctx.fillStyle = '#242F45';
  ctx.fillRect(42, midY - 2, worldW - 84, 4);
  ctx.fillRect(cx - 2, wallH + 20, 4, floorBottom - wallH - 36);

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

  const tri = ['0001000', '0010100', '0100010', '0100010', '1000001', '1111111'];
  const cir = ['0111110', '1000001', '1000001', '1000001', '1000001', '0111110'];
  const sqr = ['1111111', '1000001', '1000001', '1000001', '1000001', '1111111'];

  const glyphY = showHeaderSign ? 72 : 30;
  const glyphScale = showHeaderSign ? 5 : 5;
  drawGlyph(tri, Math.round(Math.max(52, worldW * 0.08)), glyphY, glyphScale, '#00B86B');
  if (isWide || !showHeaderSign) {
    drawGlyph(cir, Math.round(cx - 17), glyphY, glyphScale, '#FFB800');
  }
  drawGlyph(sqr, Math.round(showHeaderSign ? worldW - 92 : Math.min(gateX - 58, worldW * 0.72)), glyphY, glyphScale, '#FF2D7A');

  if (isWide) {
    // Extra subtle wall emblems on wide desktop walls for rich arcade symmetry
    drawGlyph(sqr, Math.round(worldW * 0.28), glyphY + 4, 4, '#29354D');
    drawGlyph(tri, Math.round(worldW * 0.68), glyphY + 4, 4, '#29354D');
  }

  // Subtle floor motif stamp in center of room
  drawGlyph(cir, cx - 35, midY - 30, 10, '#20293D');

  // Perimeter chunky wall borders
  ctx.fillStyle = '#2D3A54';
  ctx.fillRect(16, wallH - 4, worldW - 32, 8);
  ctx.fillRect(16, 12, 8, worldH - 36);
  ctx.fillRect(worldW - 24, 12, 8, worldH - 36);
  ctx.fillRect(16, floorBottom, worldW - 32, 8);

  // Side wall pipes & glowing neon strips
  ctx.fillStyle = '#253147';
  ctx.fillRect(24, wallH + 4, 8, floorBottom - wallH - 4);
  ctx.fillRect(worldW - 32, wallH + 4, 8, floorBottom - wallH - 4);
  ctx.fillStyle = '#0B0E14';
  for (let py = wallH + 30; py < floorBottom - 16; py += 52) {
    ctx.fillRect(24, py, 12, 6);
    ctx.fillRect(worldW - 36, py, 12, 6);
  }
  ctx.fillStyle = '#FF2D7A';
  ctx.fillRect(34, wallH + 4, 2, floorBottom - wallH - 4);
  ctx.fillStyle = '#00E5FF';
  ctx.fillRect(worldW - 36, wallH + 4, 2, floorBottom - wallH - 4);

  // Corner pillars
  const pillars = [
    [16, 12],
    [worldW - 36, 12],
    [16, floorBottom - 20],
    [worldW - 36, floorBottom - 20],
  ];
  for (const [px, py] of pillars) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(px, py, 20, 32);
    ctx.fillStyle = '#FF2D7A';
    ctx.fillRect(px + 2, py + 2, 16, 7);
    ctx.fillStyle = '#2D3A54';
    ctx.fillRect(px + 2, py + 11, 16, 19);
  }

  // Soft stepped ambient spotlight pool in center of room
  const spotRings = [
    { rx: Math.round(Math.min(340, worldW * 0.34)), ry: Math.round(Math.min(180, (floorBottom - wallH) * 0.36)), alpha: 0.045 },
    { rx: Math.round(Math.min(240, worldW * 0.24)), ry: Math.round(Math.min(130, (floorBottom - wallH) * 0.26)), alpha: 0.055 },
    { rx: Math.round(Math.min(150, worldW * 0.15)), ry: Math.round(Math.min(86, (floorBottom - wallH) * 0.17)), alpha: 0.065 },
  ];
  for (const ring of spotRings) {
    ctx.fillStyle = `rgba(180, 225, 255, ${ring.alpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, midY, ring.rx, ring.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Exit Gate ("ARENA ->") on top-right wall
  const gateTop = wallH - 22;
  ctx.fillStyle = '#000000';
  ctx.fillRect(gateX, gateTop, gateW, 26);
  ctx.fillStyle = '#00B86B';
  ctx.fillRect(gateX + 4, gateTop + 4, gateW - 8, 22);
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(gateX + 8, gateTop + 8, gateW - 16, 16);
  ctx.fillStyle = '#00B86B';
  ctx.textAlign = 'center';
  ctx.font = 'bold 9px "Press Start 2P", monospace';
  ctx.fillText('ARENA →', gateX + gateW / 2, gateTop + 20);

  // Warning hazard stripes beneath Arena Exit Gate & center entry strip
  const drawHazardStrip = (hx, hy, hw, hh, stripeW = 8) => {
    ctx.save();
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(hx - 2, hy - 2, hw + 4, hh + 4);
    ctx.beginPath();
    ctx.rect(hx, hy, hw, hh);
    ctx.clip();
    ctx.fillStyle = '#181E2B';
    ctx.fillRect(hx, hy, hw, hh);
    ctx.fillStyle = '#FFB800';
    for (let sx = hx - hh; sx < hx + hw + hh; sx += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, hy + hh);
      ctx.lineTo(sx + stripeW, hy + hh);
      ctx.lineTo(sx + stripeW + hh, hy);
      ctx.lineTo(sx + hh, hy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(hx, hy, hw, 2);
  };
  drawHazardStrip(gateX - 8, wallH + 6, gateW + 16, 14, 8);
  drawHazardStrip(cx - 84, wallH + 6, 168, 10, 8);

  // Subtle floor directional chevrons guiding players toward exit gate
  ctx.fillStyle = 'rgba(0, 184, 107, 0.38)';
  const chevX = gateX + Math.round(gateW / 2);
  for (let i = 0; i < 3; i++) {
    const cy = wallH + 52 - i * 12;
    ctx.fillRect(chevX - 2, cy, 4, 4);
    ctx.fillRect(chevX - 6, cy + 4, 4, 4);
    ctx.fillRect(chevX + 2, cy + 4, 4, 4);
  }

  // Pixel-Art Bunk Bed Frame helper
  const drawBunkBed = (bx, by) => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(bx - 2, by + 50, 88, 10);
    ctx.fillStyle = '#000000';
    ctx.fillRect(bx, by, 84, 54);
    ctx.fillStyle = '#3B4861';
    ctx.fillRect(bx + 2, by + 2, 80, 50);
    ctx.fillStyle = '#8FA4C7';
    ctx.fillRect(bx + 2, by + 2, 80, 3);
    // Lower mattress
    ctx.fillStyle = '#153E36';
    ctx.fillRect(bx + 6, by + 30, 72, 16);
    ctx.fillStyle = '#1F6E58';
    ctx.fillRect(bx + 6, by + 30, 52, 14);
    ctx.fillStyle = '#34B38A';
    ctx.fillRect(bx + 6, by + 30, 52, 3);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(bx + 62, by + 32, 14, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx + 62, by + 32, 14, 3);
    // Upper mattress
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(bx + 4, by + 6, 76, 18);
    ctx.fillStyle = '#1B4B40';
    ctx.fillRect(bx + 6, by + 8, 72, 14);
    ctx.fillStyle = '#00B86B';
    ctx.fillRect(bx + 6, by + 8, 48, 12);
    ctx.fillStyle = '#6EE7B7';
    ctx.fillRect(bx + 6, by + 8, 48, 3);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(bx + 60, by + 10, 14, 9);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx + 60, by + 10, 14, 2);
    // Posts & safety rail
    ctx.fillStyle = '#64748B';
    ctx.fillRect(bx + 2, by + 2, 4, 50);
    ctx.fillRect(bx + 78, by + 2, 4, 50);
    ctx.fillRect(bx + 2, by + 24, 80, 3);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(bx + 2, by + 24, 80, 1);
    // Ladder rungs
    ctx.fillStyle = '#000000';
    ctx.fillRect(bx + 64, by + 20, 14, 32);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(bx + 65, by + 20, 3, 32);
    ctx.fillRect(bx + 74, by + 20, 3, 32);
    for (let ly = by + 25; ly < by + 50; ly += 8) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(bx + 68, ly, 6, 3);
    }
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(bx + 8, by + 44, 34, 8);
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 5px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BUNK', bx + 25, by + 50);
  };
  for (const bunk of bunks) {
    drawBunkBed(bunk.x, bunk.y);
  }

  // Metal Supply Crates on right side
  {
    const drawCrate = (cxPos, cyPos, cw, ch, baseCol, hiCol, shadeCol, stripeCol) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(cxPos + 3, cyPos + ch - 2, cw, 6);
      ctx.fillStyle = '#000000';
      ctx.fillRect(cxPos, cyPos, cw, ch);
      ctx.fillStyle = baseCol;
      ctx.fillRect(cxPos + 2, cyPos + 2, cw - 4, ch - 4);
      ctx.fillStyle = hiCol;
      ctx.fillRect(cxPos + 2, cyPos + 2, cw - 4, 4);
      ctx.fillRect(cxPos + 2, cyPos + 2, 3, ch - 4);
      ctx.fillStyle = shadeCol;
      ctx.fillRect(cxPos + 2, cyPos + ch - 6, cw - 4, 4);
      ctx.fillRect(cxPos + cw - 5, cyPos + 2, 3, ch - 4);
      ctx.fillStyle = shadeCol;
      ctx.fillRect(cxPos + 7, cyPos + 9, cw - 14, ch - 18);
      ctx.fillStyle = baseCol;
      ctx.fillRect(cxPos + 9, cyPos + 11, cw - 18, ch - 22);
      ctx.fillStyle = hiCol;
      ctx.fillRect(cxPos + 9, cyPos + Math.floor(ch / 2) - 1, cw - 18, 2);
      ctx.fillRect(cxPos + Math.floor(cw / 2) - 1, cyPos + 11, 2, ch - 22);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(cxPos + 4, cyPos + 4, 2, 2);
      ctx.fillRect(cxPos + cw - 6, cyPos + 4, 2, 2);
      ctx.fillRect(cxPos + 4, cyPos + ch - 6, 2, 2);
      ctx.fillRect(cxPos + cw - 6, cyPos + ch - 6, 2, 2);
      ctx.fillStyle = stripeCol;
      ctx.fillRect(cxPos + 10, cyPos + 5, 10, 3);
    };
    drawCrate(crateBaseX, crateBaseY, 44, 38, '#3B4861', '#7A8FB3', '#1E2638', '#FFB800');
    drawCrate(crateBaseX + 38, crateBaseY + 8, 40, 34, '#364A42', '#6EA38C', '#1A2722', '#FF2D7A');
    drawCrate(crateBaseX + 16, crateBaseY - 22, 36, 26, '#485670', '#96AACB', '#252F42', '#00E5FF');
    if (isWide) {
      drawCrate(crateBaseX - 54, crateBaseY + 10, 42, 34, '#43385A', '#8E7AB8', '#241E33', '#FFB800');
    }
  }

  // Local Player Spawn Pad
  {
    const sx = spawn.x;
    const sy = spawn.y;
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(sx - 38, sy - 24, 76, 48);
    ctx.fillStyle = '#182433';
    ctx.fillRect(sx - 34, sy - 20, 68, 40);
    ctx.fillStyle = '#0F1722';
    for (let gy = sy - 14; gy <= sy + 14; gy += 6) {
      ctx.fillRect(sx - 28, gy, 56, 2);
    }
    ctx.fillStyle = '#00B86B';
    ctx.fillRect(sx - 36, sy - 22, 12, 3);
    ctx.fillRect(sx - 36, sy - 22, 3, 10);
    ctx.fillRect(sx + 24, sy - 22, 12, 3);
    ctx.fillRect(sx + 33, sy - 22, 3, 10);
    ctx.fillRect(sx - 36, sy + 19, 12, 3);
    ctx.fillRect(sx - 36, sy + 12, 3, 10);
    ctx.fillRect(sx + 24, sy + 19, 12, 3);
    ctx.fillRect(sx + 33, sy + 12, 3, 10);
    ctx.fillStyle = 'rgba(0, 184, 107, 0.14)';
    ctx.fillRect(sx - 30, sy - 16, 60, 32);
  }

  // Base mats under the 3 interactive stations
  for (const st of stations) {
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(st.x - 36, st.y - 18, 72, 42);
    ctx.fillStyle = '#1B2434';
    ctx.fillRect(st.x - 32, st.y - 14, 64, 34);
    ctx.fillStyle = '#2A364E';
    ctx.fillRect(st.x - 32, st.y - 14, 64, 2);
    ctx.fillRect(st.x - 32, st.y - 14, 2, 34);
  }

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

const DORM_SPRITE_W = 24;
const DORM_SPRITE_H = 32;
const DORM_PLAYER_SPEED = 118; // unified 16-bit world px/sec (feels crisp & brisk at 2.2x zoom)
const DORM_ACTOR_RADIUS = 10;

// Cached crisp 24x32 16-bit offscreen canvases keyed by visual config + dir + state + frame
const dormSpriteCache = new Map();
function getCachedDormPlayerSprite(config, facing = 'down', state = 'idle', frame = 0) {
  if (typeof document === 'undefined') return null;
  const dir = facing === 'up' ? 'back' : facing === 'left' ? 'left' : facing === 'right' ? 'right' : 'front';
  const key = [
    config?.bodyColor || '#00B86B',
    config?.skinTone || '#F5C6A0',
    config?.number || 42,
    config?.numberCode || '',
    config?.hair || 'short',
    config?.hairColor || '#2B1B0E',
    config?.mask || 'none',
    config?.accessory || 'none',
    config?.jacket || 'none',
    config?.shoes || '#FFFFFF',
    dir,
    state,
    frame,
  ].join('|');

  const cached = dormSpriteCache.get(key);
  if (cached) return cached;

  const off = document.createElement('canvas');
  off.width = DORM_SPRITE_W;
  off.height = DORM_SPRITE_H;
  const octx = off.getContext('2d');
  octx.imageSmoothingEnabled = false;
  const rects = getDynamicPlayerRects({
    tracksuitColor: config?.bodyColor || '#00B86B',
    skinTone: config?.skinTone || '#F5C6A0',
    playerNumber: config?.number ?? 42,
    numberCode: config?.numberCode || null,
    hairStyle: config?.hair || 'short',
    hairColor: config?.hairColor || '#2B1B0E',
    mask: config?.mask || 'none',
    accessory: config?.accessory || 'none',
    jacket: config?.jacket || 'none',
    shoes: config?.shoes || '#FFFFFF',
    direction: dir,
    state,
    frame,
  });
  drawPixelRectsOnCanvas(octx, rects, 0, 0, 1);

  if (dormSpriteCache.size > 400) {
    const firstKey = dormSpriteCache.keys().next().value;
    dormSpriteCache.delete(firstKey);
  }
  dormSpriteCache.set(key, off);
  return off;
}

export function createInteractiveLobbyWorld({
  canvas,
  joystickPadEl = null,
  joystickKnobEl = null,
  title = 'WAITING ROOM',
  subtitle = 'ROUND 1',
  gameId = '',
  maxPlayers = 50,
  totalCountdownSec = 15,
  initialActors = [],
  expandToContainer = false,
  showHeaderSign = true,
  dormitoryMode = false,
  prizePool: initialPrizePool = 0,
  npcCount = 0,
  onEmoteCooldown = null,
  onInteractTip = null,
  onNearbyStationChange = null,
  onLocalMove = null,
  onSelectPlayer = null,
}) {
  let prizePool = Math.max(0, Number(initialPrizePool) || 0);
  let camZoom = 2.2;
  let viewCssW = 800;
  let viewCssH = 600;
  let camX = DORM_SPAWN.x;
  let camY = DORM_SPAWN.y - 40;
  let clickTarget = null; // { x, y, stuckMs }
  let nearbyNpcId = null;
  let nearbyPromptKey = null;
  let nextAmbientChatterAt = 0;
  let inputLocked = false;
  let lastLocalWasMoving = false;
  const hybridTargetPop = Math.max(0, Number(npcCount) || 0);
  const fillerBotBank = [];

  const computeDormZoom = (cssW) => {
    if (cssW >= 1280) return 2.35;
    if (cssW >= 960) return 2.15;
    if (cssW >= 680) return 1.9;
    return 1.55;
  };

  const computeTargetDimensions = () => {
    if (dormitoryMode) {
      const parent = canvas.parentElement;
      const rect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
      const cssW = Math.max(320, Math.round(rect.width || window.innerWidth || 1024));
      const cssH = Math.max(320, Math.round(rect.height || window.innerHeight || 720));
      viewCssW = cssW;
      viewCssH = cssH;
      camZoom = computeDormZoom(cssW);
      return { w: cssW, h: cssH };
    }
    if (!expandToContainer) return { w: LOBBY_WORLD_W, h: LOBBY_WORLD_H };
    const parent = canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || window.innerWidth || LOBBY_WORLD_W));
    const cssH = Math.max(320, Math.round(rect.height || window.innerHeight * 0.65 || LOBBY_WORLD_H));
    // Keep crisp readable pixel scale across desktop & mobile while matching exact aspect ratio
    const pxScale = cssW >= 1000 ? 1.15 : cssW >= 720 ? 1.0 : 0.72;
    const w = Math.max(540, Math.min(1360, Math.round(cssW / pxScale)));
    const h = Math.max(420, Math.min(820, Math.round(cssH / pxScale)));
    return { w, h };
  };

  const buildDormLayout = () => ({
    worldW: DORM_WORLD_W,
    worldH: DORM_WORLD_H,
    wallH: 188,
    floorTop: DORM_FLOOR_BOUNDS.minY,
    floorBottom: DORM_FLOOR_BOUNDS.maxY,
    floorH: DORM_FLOOR_BOUNDS.maxY - DORM_FLOOR_BOUNDS.minY,
    cx: DORM_CENTER.x,
    isWide: true,
    bounds: DORM_FLOOR_BOUNDS,
    spawn: DORM_SPAWN,
    stations: DORM_STATIONS,
    slots: DORM_ACTOR_SLOTS,
    posters: [],
    bunks: [],
    crates: [],
  });

  let initDims = computeTargetDimensions();
  let layout = dormitoryMode
    ? buildDormLayout()
    : computeFloorLayout(initDims.w, initDims.h, showHeaderSign);
  canvas.width = dormitoryMode ? initDims.w : layout.worldW;
  canvas.height = dormitoryMode ? initDims.h : layout.worldH;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;

  let roomBuffer = dormitoryMode
    ? buildDormitoryRoomBuffer()
    : buildLobbyRoomBuffer(layout, showHeaderSign);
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
  let nearbyStationId = null;
  let dummyAlertUntil = 0;
  const stationFlashUntil = {};

  const trailParticles = [];
  // Max 20 floating pixel dust motes (zero GC)
  let dustMotes = Array.from({ length: dormitoryMode ? 24 : 16 }, (_, i) => ({
    x: 60 + ((i * 113) % Math.max(120, layout.worldW - 120)),
    y: layout.floorTop + 20 + ((i * 89) % Math.max(120, layout.floorH - 60)),
    vy: 5 + (i % 3) * 3,
    phase: i * 1.1,
  }));

  function pushTrailParticle(x, y, color) {
    if (!color) return;
    trailParticles.push({ x: Math.round(x), y: Math.round(y), color, life: 0.45, maxLife: 0.45 });
    if (trailParticles.length > MAX_TRAIL_PARTICLES) {
      trailParticles.shift();
    }
  }

  // Initialize local actor
  const localActor = {
    id: 'local',
    name: GameState.playerName || 'You',
    isLocal: true,
    x: layout.spawn.x,
    y: layout.spawn.y,
    facing: 'down',
    vx: 0,
    vy: 0,
    moveDist: 0,
    lastTrailDist: 0,
    walkFrame: 0,
    moving: false,
    animSeed: 0,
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

    const hasExplicitPos = Number.isFinite(entry.x) && Number.isFinite(entry.y);
    const pad = hasExplicitPos
      ? [entry.x, entry.y]
      : layout.slots[actors.length % layout.slots.length];
    const spreadX = hasExplicitPos ? 0 : (dormitoryMode ? 22 : 44);
    const spreadY = hasExplicitPos ? 0 : (dormitoryMode ? 18 : 28);
    const rawX = pad[0] + (Math.random() - 0.5) * spreadX;
    const rawY = pad[1] + (Math.random() - 0.5) * spreadY;
    const safePos = dormitoryMode
      ? resolveDormCollisions(rawX, rawY, DORM_ACTOR_RADIUS, DORM_COLLIDERS, DORM_FLOOR_BOUNDS)
      : clampToBounds(rawX, rawY, layout.bounds);
    const cfg = entry.isNpc && entry.config
      ? { ...validateCharacterConfig(entry.config), bodyColor: entry.config.bodyColor, number: entry.number, numberCode: entry.numberCode }
      : (entry.config ? validateCharacterConfig(entry.config) : makeAiConfig(actors.length * 9173 + Date.now()));
    const actor = {
      id,
      name: entry.name || DEFAULT_AI_NAMES[actors.length % DEFAULT_AI_NAMES.length],
      isLocal: false,
      isNpc: Boolean(entry.isNpc),
      archetype: entry.archetype || null,
      numberCode: entry.numberCode || null,
      aiMode: entry.aiMode || 'patrol',
      huddleRef: entry.huddleRef || null,
      interactIdx: Number.isFinite(entry.interactIdx) ? entry.interactIdx : 0,
      talkPauseUntil: 0,
      waveUntil: 0,
      x: safePos.x,
      y: safePos.y,
      spawnPad: pad,
      facing: ['down', 'left', 'right', 'up'][Math.floor(Math.random() * 4)],
      vx: 0,
      vy: 0,
      moveDist: 0,
      lastTrailDist: 0,
      walkFrame: 0,
      moving: false,
      animSeed: Math.floor(Math.random() * 5000),
      popTimer: entry.isNpc ? 0 : 0.65,
      idleMs: Math.random() * 1000,
      config: cfg,
      bannerColor: entry.bannerColor || '#1A1F2C',
      wanderTarget: null,
      waitTimer: Number.isFinite(entry.waitTimer) ? entry.waitTimer : (0.8 + Math.random() * 2.5),
      nextEmoteAt: performance.now() + 1800 + Math.random() * 4500,
    };
    if (actor.aiMode === 'huddle' && actor.huddleRef) {
      faceToward(actor, actor.huddleRef.cx, actor.huddleRef.cy);
    }
    actors.push(actor);
    if (announce && typeof window !== 'undefined') {
      showToast(`${actor.name} joined`, 'info');
    }
  }

  // Seed diverse Dormitory NPC roster (001-455) with personalities & huddles
  if (dormitoryMode && npcCount > 0) {
    const localNum = localActor.config?.number || 42;
    const roster = createDormNpcRoster(npcCount, localNum);
    for (const npc of roster) {
      addRemoteActor(npc, false);
    }
    nextAmbientChatterAt = performance.now() + 550;
  } else {
    // Seed initial actors (remote participants from tournament or season crowd)
    for (const p of initialActors) {
      if (p?.isLocal) continue;
      addRemoteActor(p, false);
    }
  }

  // Joystick setup
  let joyVec = { x: 0, y: 0 };
  const joystick = joystickPadEl
    ? createJoystick(joystickPadEl, joystickKnobEl, (dx, dy) => {
        joyVec = { x: dx, y: dy };
      })
    : null;

  function getReactionBubbleMeta(contextSlot, emote) {
    if (contextSlot === 'emote_taunt' || emote?.context === 'taunt') {
      return { text: 'BRING IT!', icon: 'bolt', color: '#FFB800', bg: '#1F1808' };
    }
    if (contextSlot === 'emote_gg' || emote?.context === 'gg') {
      return { text: 'GG!', icon: 'thumbs', color: '#3F8EFF', bg: '#0E1A2E' };
    }
    return { text: 'WAVE!', icon: 'wave', color: '#00B86B', bg: '#0B1F18' };
  }

  function showSpeechBubble(actor, text, { color = '#FFFFFF', bg = '#12161E', icon = 'chat', durationMs = NPC_CHAT_BUBBLE_MS } = {}, nowMs = Date.now()) {
    if (!actor || !text) return;
    actor.reactionBubble = {
      text,
      color,
      bg,
      icon,
      startedAt: nowMs,
      expiresAt: nowMs + durationMs,
    };
  }

  function showReactionBubble(actor, contextSlot, emote, nowMs = Date.now()) {
    if (!actor) return;
    const meta = getReactionBubbleMeta(contextSlot, emote);
    actor.reactionBubble = {
      ...meta,
      startedAt: nowMs,
      expiresAt: nowMs + REACTION_BUBBLE_MS,
    };
  }

  function findNearbyNpc(maxDist = 52) {
    if (!dormitoryMode) return null;
    let best = null;
    let bestDist = maxDist;
    for (let i = 1; i < actors.length; i++) {
      const a = actors[i];
      if (!a.isNpc) continue;
      const d = Math.hypot(localActor.x - a.x, localActor.y - a.y);
      if (d <= bestDist) {
        best = a;
        bestDist = d;
      }
    }
    return best;
  }

  function interactWithNpc(npc) {
    if (!npc) return null;
    const nowWall = Date.now();
    faceToward(npc, localActor.x, localActor.y);
    npc.wanderTarget = null;
    npc.moving = false;
    npc.talkPauseUntil = nowWall + 3600;
    const arch = NPC_ARCHETYPES[npc.archetype] || NPC_ARCHETYPES.Rookie;
    const line = getInteractLine(npc.archetype, npc.interactIdx++);
    showSpeechBubble(npc, line, {
      color: arch.accent,
      bg: arch.bg,
      icon: 'chat',
      durationMs: 3800,
    }, nowWall);
    const numCode = npc.numberCode || padThreeDigit(npc.config?.number || 1);
    const payload = {
      kind: 'npc',
      npcId: npc.id,
      label: `#${numCode} ${arch.label}`,
      color: arch.accent,
      tip: line,
    };
    if (onInteractTip) {
      onInteractTip(payload);
    }
    return payload;
  }

  function triggerNpcEmoteReactions(contextSlot) {
    if (!dormitoryMode) return;
    const nowWall = Date.now();
    const localCode = localActor.config?.numberCode || padThreeDigit(localActor.config?.number || 42);
    const nearby = [];
    for (let i = 1; i < actors.length; i++) {
      const a = actors[i];
      if (!a.isNpc) continue;
      const d = Math.hypot(localActor.x - a.x, localActor.y - a.y);
      if (d <= 160) nearby.push({ a, d });
    }
    nearby.sort((u, v) => u.d - v.d);
    const maxResponders = Math.min(4, nearby.length);
    for (let i = 0; i < maxResponders; i++) {
      const npc = nearby[i].a;
      const arch = NPC_ARCHETYPES[npc.archetype] || NPC_ARCHETYPES.Rookie;
      faceToward(npc, localActor.x, localActor.y);
      npc.wanderTarget = null;
      npc.moving = false;
      npc.talkPauseUntil = nowWall + 2600;
      if (contextSlot === 'emote_waiting') {
        npc.waveUntil = nowWall + 1400;
      }
      const line = getEmoteReactionLine(npc.archetype, contextSlot, localCode);
      const icon = contextSlot === 'emote_taunt' ? 'bolt' : contextSlot === 'emote_gg' ? 'thumbs' : 'wave';
      showSpeechBubble(npc, line, {
        color: arch.accent,
        bg: arch.bg,
        icon,
        durationMs: 2800 + i * 250,
      }, nowWall);
    }
  }

  function findNearbyStation() {
    let best = null;
    let bestDist = Infinity;
    for (const st of layout.stations) {
      const d = Math.hypot(localActor.x - st.x, localActor.y - st.y);
      if (d <= st.radius && d < bestDist) {
        best = st;
        bestDist = d;
      }
    }
    return best;
  }

  function interactWithStation(station) {
    const st = station || findNearbyStation();
    if (!st) return null;
    const nowMs = Date.now();
    stationFlashUntil[st.id] = nowMs + 1400;
    if (st.kind === 'dummy') {
      dummyAlertUntil = nowMs + 1800;
    }
    let tip;
    if (st.kind === 'leaderboard') {
      tip = `LIVE POOL: ${Math.max(0, Math.round(prizePool)).toLocaleString()} $CLICK · #1 @PixelViper · #2 @NeonKoi · #3 @GoldDash`;
    } else if (st.kind === 'snack') {
      tip = 'SUPPLIES: Milk & bread stocked. Stay calm before the horn blows!';
    } else if (st.kind === 'doors') {
      const cd = Math.max(0, Math.floor(secondsLeft));
      tip = cd <= 5
        ? 'DOORS UNLOCKING! Step onto the courtyard line fast!'
        : `ARENA DOORS SEALED · Opens in ${cd}s for ${String(title).toUpperCase()}.`;
    } else {
      const tips = getTipsForTitle(gameId, title);
      tip = tips[st.tipIndex % tips.length];
    }
    const payload = {
      stationId: st.id,
      kind: st.kind,
      label: st.label,
      color: st.accent,
      tip,
    };
    if (onInteractTip) {
      onInteractTip(payload);
    } else if (typeof window !== 'undefined') {
      showToast(tip, 'info');
    }
    return payload;
  }

  const getClampedCamera = (targetX, targetY) => {
    const viewW = viewCssW / camZoom;
    const viewH = viewCssH / camZoom;
    const minX = viewW >= layout.worldW ? layout.worldW / 2 : viewW / 2;
    const maxX = viewW >= layout.worldW ? layout.worldW / 2 : layout.worldW - viewW / 2;
    const minY = viewH >= layout.worldH ? layout.worldH / 2 : viewH / 2;
    const maxY = viewH >= layout.worldH ? layout.worldH / 2 : layout.worldH - viewH / 2;
    return {
      x: Math.max(minX, Math.min(maxX, targetX)),
      y: Math.max(minY, Math.min(maxY, targetY)),
    };
  };

  if (dormitoryMode) {
    const initCam = getClampedCamera(localActor.x, localActor.y - 16);
    camX = initCam.x;
    camY = initCam.y;
  }

  const handleResize = () => {
    if ((!expandToContainer && !dormitoryMode) || destroyed) return;
    const dims = computeTargetDimensions();
    if (dormitoryMode) {
      if (Math.abs(dims.w - canvas.width) < 2 && Math.abs(dims.h - canvas.height) < 2) return;
      canvas.width = dims.w;
      canvas.height = dims.h;
      if (ctx) ctx.imageSmoothingEnabled = false;
      const clamped = getClampedCamera(camX, camY);
      camX = clamped.x;
      camY = clamped.y;
      return;
    }
    if (Math.abs(dims.w - layout.worldW) < 4 && Math.abs(dims.h - layout.worldH) < 4) return;
    const prevW = layout.worldW;
    const prevH = layout.worldH;
    layout = computeFloorLayout(dims.w, dims.h, showHeaderSign);
    canvas.width = layout.worldW;
    canvas.height = layout.worldH;
    if (ctx) ctx.imageSmoothingEnabled = false;
    roomBuffer = buildLobbyRoomBuffer(layout, showHeaderSign);

    // Reposition actors proportionally inside the resized floor
    const rx = layout.worldW / Math.max(1, prevW);
    const ry = layout.worldH / Math.max(1, prevH);
    for (const a of actors) {
      const pos = clampToBounds(a.x * rx, a.y * ry, layout.bounds);
      a.x = pos.x;
      a.y = pos.y;
      a.wanderTarget = null;
    }
    dustMotes = Array.from({ length: 16 }, (_, i) => ({
      x: 60 + ((i * 71) % Math.max(120, layout.worldW - 120)),
      y: layout.floorTop + 20 + ((i * 83) % Math.max(120, layout.floorH - 60)),
      vy: 6 + (i % 3) * 3,
      phase: i * 1.1,
    }));
  };

  let resizeObserver = null;
  if ((expandToContainer || dormitoryMode) && typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas.parentElement);
  }
  window.addEventListener('resize', handleResize);

  const isTypingInInput = () => {
    if (inputLocked) return true;
    if (typeof document === 'undefined') return false;
    const el = document.activeElement;
    if (!el) return false;
    const tag = String(el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || el.isContentEditable;
  };

  const onKeyDown = (e) => {
    if (isTypingInInput()) {
      keys.clear();
      return;
    }
    const k = e.key?.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
      keys.add(k);
    } else if (k === 'e' && !e.repeat) {
      const nearNpc = findNearbyNpc(54);
      const nearSt = findNearbyStation();
      if (nearNpc && (!nearSt || Math.hypot(localActor.x - nearNpc.x, localActor.y - nearNpc.y) <= Math.hypot(localActor.x - nearSt.x, localActor.y - nearSt.y))) {
        interactWithNpc(nearNpc);
      } else if (nearSt) {
        interactWithStation(nearSt);
      }
    }
  };
  const onKeyUp = (e) => {
    keys.delete(e.key?.toLowerCase());
  };
  const onCanvasPointerDown = (e) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    let wx;
    let wy;
    if (dormitoryMode) {
      const viewW = viewCssW / camZoom;
      const viewH = viewCssH / camZoom;
      wx = camX - viewW / 2 + ((e.clientX - rect.left) / rect.width) * viewW;
      wy = camY - viewH / 2 + ((e.clientY - rect.top) / rect.height) * viewH;
    } else if (expandToContainer) {
      wx = ((e.clientX - rect.left) / rect.width) * layout.worldW;
      wy = ((e.clientY - rect.top) / rect.height) * layout.worldH;
    } else {
      const canvasAspect = layout.worldW / layout.worldH;
      const rectAspect = rect.width / rect.height;
      let renderW = rect.width;
      let renderH = rect.height;
      let offsetX = 0;
      let offsetY = 0;
      if (rectAspect > canvasAspect) {
        renderW = rect.height * canvasAspect;
        offsetX = (rect.width - renderW) / 2;
      } else {
        renderH = rect.width / canvasAspect;
        offsetY = (rect.height - renderH) / 2;
      }
      wx = ((e.clientX - rect.left - offsetX) / renderW) * layout.worldW;
      wy = ((e.clientY - rect.top - offsetY) / renderH) * layout.worldH;
    }
    for (const st of layout.stations) {
      if (Math.hypot(wx - st.x, wy - st.y) <= (dormitoryMode ? 44 : 56)) {
        if (!dormitoryMode || Math.hypot(localActor.x - st.x, localActor.y - st.y) <= st.radius + 14) {
          clickTarget = null;
          interactWithStation(st);
          return;
        }
        // Walk toward the tapped interactive station first!
        clickTarget = { x: st.x, y: st.y + 8, stuckMs: 0 };
        return;
      }
    }
    if (dormitoryMode) {
      // Clicking/tapping a real human player opens their quick-profile card
      for (let i = 1; i < actors.length; i++) {
        const peer = actors[i];
        if (!peer.isHuman) continue;
        if (Math.hypot(wx - peer.x, wy - (peer.y - 14)) <= 22) {
          if (onSelectPlayer) {
            onSelectPlayer({
              id: peer.id,
              name: peer.name,
              rank: peer.rank ?? 50,
              wins: peer.wins ?? 0,
              config: peer.config,
              x: peer.x,
              y: peer.y,
            });
          }
          return;
        }
      }
      // Allow direct tap on any NPC to chat (or walk toward them if far)
      for (let i = 1; i < actors.length; i++) {
        const npc = actors[i];
        if (!npc.isNpc) continue;
        if (Math.hypot(wx - npc.x, wy - (npc.y - 14)) <= 22) {
          if (Math.hypot(localActor.x - npc.x, localActor.y - npc.y) <= 72) {
            clickTarget = null;
            interactWithNpc(npc);
          } else {
            clickTarget = { x: npc.x, y: npc.y + 18, stuckMs: 0 };
          }
          return;
        }
      }
      const safeTarget = resolveDormCollisions(wx, wy, DORM_ACTOR_RADIUS, DORM_COLLIDERS, DORM_FLOOR_BOUNDS);
      clickTarget = { x: safeTarget.x, y: safeTarget.y, stuckMs: 0 };
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onCanvasPointerDown);

  function getMoveInput() {
    if (isTypingInInput()) return { dx: 0, dy: 0 };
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
    // Update local player movement (keyboard / joystick take immediate priority over click-to-walk)
    let { dx, dy } = getMoveInput();
    const hasManualInput = Math.hypot(dx, dy) > 0.08;
    if (hasManualInput) {
      clickTarget = null;
    } else if (dormitoryMode && clickTarget) {
      const tx = clickTarget.x - localActor.x;
      const ty = clickTarget.y - localActor.y;
      const dist = Math.hypot(tx, ty);
      if (dist <= 6) {
        clickTarget = null;
      } else {
        dx = tx / dist;
        dy = ty / dist;
      }
    }
    const moving = Math.hypot(dx, dy) > 0.08;

    if (moving && transitionProgress < 0) {
      const prevX = localActor.x;
      const prevY = localActor.y;
      const speed = dormitoryMode ? DORM_PLAYER_SPEED : PLAYER_SPEED;
      const rawX = localActor.x + dx * speed * dtSec;
      const rawY = localActor.y + dy * speed * dtSec;
      const nextPos = dormitoryMode
        ? resolveDormCollisions(rawX, rawY, DORM_ACTOR_RADIUS, DORM_COLLIDERS, DORM_FLOOR_BOUNDS)
        : clampToBounds(rawX, rawY, layout.bounds);
      localActor.x = nextPos.x;
      localActor.y = nextPos.y;
      const moved = Math.hypot(localActor.x - prevX, localActor.y - prevY);
      if (clickTarget && moved < 0.35) {
        clickTarget.stuckMs += dtSec * 1000;
        if (clickTarget.stuckMs > 320) clickTarget = null;
      } else if (clickTarget) {
        clickTarget.stuckMs = 0;
      }
      localActor.moveDist += moved;
      localActor.walkFrame = Math.floor(localActor.moveDist / (dormitoryMode ? 5 : 6)) % 4;
      localActor.moving = moved > 0.2;
      localActor.idleMs = 0;
      if (Math.abs(dx) > Math.abs(dy)) {
        localActor.facing = dx < 0 ? 'left' : 'right';
      } else {
        localActor.facing = dy < 0 ? 'up' : 'down';
      }
      if (moved > 0.2 && localActor.moveDist - localActor.lastTrailDist >= (dormitoryMode ? 10 : 12)) {
        localActor.lastTrailDist = localActor.moveDist;
        pushTrailParticle(prevX + (Math.random() - 0.5) * 6, prevY - 1, localActor.config?.trail || '#FFD700');
      }
      // Cancel emote immediately when moving
      emotePlayer.cancelOnMoveOrRoundStart('local');
      if (dormitoryMode && onLocalMove) {
        onLocalMove({
          x: localActor.x,
          y: localActor.y,
          facing: localActor.facing,
          state: localActor.moving ? 'running' : 'idle',
          immediate: false,
        });
      }
      lastLocalWasMoving = localActor.moving;
    } else {
      localActor.moving = false;
      localActor.walkFrame = 0;
      localActor.idleMs += dtSec * 1000;
      if (lastLocalWasMoving) {
        lastLocalWasMoving = false;
        if (dormitoryMode && onLocalMove) {
          onLocalMove({
            x: localActor.x,
            y: localActor.y,
            facing: localActor.facing,
            state: 'idle',
            immediate: true,
          });
        }
      }
      if (localActor.idleMs >= 900 && !emotePlayer.getActiveEntry('local', wallNow)) {
        playLocalIdleWaiting(wallNow);
      }
    }
    if (localActor.popTimer > 0) localActor.popTimer = Math.max(0, localActor.popTimer - dtSec);

    // Smooth 2D follow-camera clamped cleanly at Dormitory outer walls
    if (dormitoryMode) {
      const desired = getClampedCamera(localActor.x, localActor.y - 16);
      const lerpAlpha = 1 - Math.exp(-8.5 * dtSec);
      camX += (desired.x - camX) * lerpAlpha;
      camY += (desired.y - camY) * lerpAlpha;
      const clamped = getClampedCamera(camX, camY);
      camX = clamped.x;
      camY = clamped.y;
    }

    // Update nearby interactive station or NPC detection
    const nearSt = findNearbyStation();
    const nearNpc = findNearbyNpc(54);
    const preferNpc = nearNpc && (!nearSt || Math.hypot(localActor.x - nearNpc.x, localActor.y - nearNpc.y) <= Math.hypot(localActor.x - nearSt.x, localActor.y - nearSt.y));
    nearbyStationId = preferNpc ? null : (nearSt ? nearSt.id : null);
    nearbyNpcId = preferNpc ? nearNpc.id : null;
    const promptKey = preferNpc ? `npc:${nearNpc.id}` : (nearSt ? `st:${nearSt.id}` : null);
    if (promptKey !== nearbyPromptKey) {
      nearbyPromptKey = promptKey;
      if (onNearbyStationChange) {
        if (preferNpc) {
          const arch = NPC_ARCHETYPES[nearNpc.archetype] || NPC_ARCHETYPES.Rookie;
          const numCode = nearNpc.numberCode || padThreeDigit(nearNpc.config?.number || 1);
          onNearbyStationChange({ id: nearNpc.id, label: `TALK #${numCode}`, color: arch.accent });
        } else if (nearSt) {
          onNearbyStationChange({ id: nearSt.id, label: nearSt.label, color: nearSt.accent });
        } else {
          onNearbyStationChange(null);
        }
      }
    }

    // Refresh local config occasionally if changed
    localActor.config = Inventory.applyEquippedToCharacter(GameState.character);

    // Ambient chatter scheduler: every few seconds 2-3 nearby NPCs share crisp lines
    if (dormitoryMode && nowMs >= nextAmbientChatterAt && !Inventory.isHideEmotes()) {
      const viewW = viewCssW / camZoom;
      const viewH = viewCssH / camZoom;
      const candidates = [];
      for (let i = 1; i < actors.length; i++) {
        const a = actors[i];
        if (!a.isNpc) continue;
        if (a.reactionBubble && wallNow < a.reactionBubble.expiresAt) continue;
        const dx = Math.abs(a.x - camX);
        const dy = Math.abs(a.y - camY);
        if (dx <= viewW * 0.56 && dy <= viewH * 0.56) {
          candidates.push(a);
        }
      }
      // Fallback to any NPC if player is in a quiet corner
      const pool = candidates.length > 0 ? candidates : actors.slice(1).filter((a) => a.isNpc);
      const targetSpeakers = Math.min(pool.length, 2 + (Math.random() < 0.45 ? 1 : 0));
      for (let s = 0; s < targetSpeakers; s++) {
        const pickIdx = Math.floor(Math.random() * pool.length);
        const speaker = pool.splice(pickIdx, 1)[0];
        if (!speaker) continue;
        const arch = NPC_ARCHETYPES[speaker.archetype] || NPC_ARCHETYPES.Rookie;
        const line = getAmbientLine(speaker.archetype, gameId, title);
        showSpeechBubble(speaker, line, {
          color: arch.accent,
          bg: arch.bg,
          icon: 'chat',
          durationMs: 3200 + s * 350,
        }, wallNow);
      }
      nextAmbientChatterAt = nowMs + 3400 + Math.random() * 1800;
    }

    // Update remote actors (smooth lerp for real humans; huddles & patrol for filler NPCs)
    for (let i = 1; i < actors.length; i++) {
      const a = actors[i];
      if (a.popTimer > 0) a.popTimer = Math.max(0, a.popTimer - dtSec);

      if (a.isHuman) {
        const tx = (Number.isFinite(a.netX) ? a.netX : a.x) - a.x;
        const ty = (Number.isFinite(a.netY) ? a.netY : a.y) - a.y;
        const dist = Math.hypot(tx, ty);
        if (dist > 0.4) {
          const alpha = dist > 180 ? 1 : (1 - Math.exp(-12 * dtSec));
          a.x += tx * alpha;
          a.y += ty * alpha;
          a.moveDist += Math.hypot(tx * alpha, ty * alpha);
          a.walkFrame = Math.floor(a.moveDist / 5) % 4;
          a.moving = true;
        } else {
          a.x = Number.isFinite(a.netX) ? a.netX : a.x;
          a.y = Number.isFinite(a.netY) ? a.netY : a.y;
          a.moving = a.netState === 'running';
          if (a.moving) {
            a.moveDist += dtSec * 52;
            a.walkFrame = Math.floor(a.moveDist / 5) % 4;
          } else {
            a.walkFrame = 0;
          }
        }
        continue;
      }

      // Pause and stay turned toward local player while conversing / reacting
      if (dormitoryMode && a.talkPauseUntil > wallNow) {
        a.moving = false;
        a.walkFrame = 0;
        faceToward(a, localActor.x, localActor.y);
        continue;
      }

      if (a.wanderTarget) {
        const tx = a.wanderTarget.x - a.x;
        const ty = a.wanderTarget.y - a.y;
        const dist = Math.hypot(tx, ty);
        if (dist < 8) {
          a.wanderTarget = null;
          a.moving = false;
          a.walkFrame = 0;
          a.waitTimer = a.aiMode === 'huddle' ? (3.5 + Math.random() * 5.0) : (1.8 + Math.random() * 3.0);
          if (a.aiMode === 'huddle' && a.huddleRef) {
            faceToward(a, a.huddleRef.cx, a.huddleRef.cy);
          }
        } else {
          const prevX = a.x;
          const prevY = a.y;
          const archSpd = a.archetype && NPC_ARCHETYPES[a.archetype] ? NPC_ARCHETYPES[a.archetype].speed : 34;
          const spd = dormitoryMode ? archSpd : 48;
          const step = Math.min(dist, spd * dtSec);
          const rawX = a.x + (tx / dist) * step;
          const rawY = a.y + (ty / dist) * step;
          const safe = dormitoryMode
            ? resolveDormCollisions(rawX, rawY, DORM_ACTOR_RADIUS, DORM_COLLIDERS, DORM_FLOOR_BOUNDS)
            : { x: rawX, y: rawY };
          a.x = safe.x;
          a.y = safe.y;
          const actualMoved = Math.hypot(a.x - prevX, a.y - prevY);
          if (dormitoryMode && actualMoved < 0.2) {
            a.wanderTarget = null;
            a.waitTimer = 1.2 + Math.random() * 2.0;
          }
          a.moveDist += actualMoved;
          a.walkFrame = Math.floor(a.moveDist / (dormitoryMode ? 5 : 6)) % 4;
          a.moving = actualMoved > 0.15;
          if (Math.abs(tx) > Math.abs(ty)) a.facing = tx < 0 ? 'left' : 'right';
          else a.facing = ty < 0 ? 'up' : 'down';
          if (a.moveDist - a.lastTrailDist >= 18) {
            a.lastTrailDist = a.moveDist;
            pushTrailParticle(prevX, prevY - 1, a.config?.trail || '#FFD700');
          }
          emotePlayer.cancelOnMoveOrRoundStart(a.id);
        }
      } else {
        a.moving = false;
        a.walkFrame = 0;
        if (dormitoryMode && a.aiMode === 'huddle' && a.huddleRef) {
          faceToward(a, a.huddleRef.cx, a.huddleRef.cy);
        }
        a.waitTimer -= dtSec;
        if (a.waitTimer <= 0) {
          if (dormitoryMode) {
            // Occasionally leave/rejoin a conversation circle near the Piggy Bank!
            if (a.aiMode === 'huddle' && Math.random() < 0.28) {
              a.aiMode = 'patrol';
              a.huddleRef = null;
            } else if (a.aiMode === 'patrol' && Math.random() < 0.2) {
              const circle = DORM_HUDDLES[Math.floor(Math.random() * DORM_HUDDLES.length)];
              const seat = circle.seats[Math.floor(Math.random() * circle.seats.length)];
              a.aiMode = 'huddle';
              a.huddleRef = { id: circle.id, cx: circle.cx, cy: circle.cy, seatX: seat.x, seatY: seat.y };
              a.wanderTarget = { x: seat.x, y: seat.y };
            }
            if (!a.wanderTarget) {
              if (a.aiMode === 'huddle' && a.huddleRef) {
                a.waitTimer = 3.0 + Math.random() * 4.5;
              } else {
                const pt = DORM_PATROL_POINTS[Math.floor(Math.random() * DORM_PATROL_POINTS.length)];
                a.wanderTarget = {
                  x: pt.x + (Math.random() - 0.5) * 32,
                  y: pt.y + (Math.random() - 0.5) * 24,
                };
              }
            }
          } else {
            a.wanderTarget = {
              x: layout.bounds.minX + 20 + Math.random() * Math.max(40, layout.bounds.maxX - layout.bounds.minX - 40),
              y: layout.bounds.minY + 14 + Math.random() * Math.max(40, layout.bounds.maxY - layout.bounds.minY - 56),
            };
          }
        } else if (!dormitoryMode && nowMs >= a.nextEmoteAt && !Inventory.isHideEmotes()) {
          const useTaunt = Math.random() < 0.25;
          const pool = useTaunt ? TAUNT_POOL : WAITING_POOL;
          const em = pool[Math.floor(Math.random() * pool.length)];
          if (em) {
            emotePlayer.play(a.id, em, { isLocal: false, enforceCooldown: false, now: wallNow });
            if (useTaunt || Math.random() < 0.35) {
              showReactionBubble(a, useTaunt ? (em.context === 'gg' ? 'emote_gg' : 'emote_taunt') : 'emote_waiting', em, wallNow);
            }
          }
          a.nextEmoteAt = nowMs + 3500 + Math.random() * 4500;
        }
      }
    }

    // Soft actor-to-actor separation so NPCs never stack or overlap each other
    if (dormitoryMode) {
      separateDormActors(
        actors,
        (x, y) => resolveDormCollisions(x, y, DORM_ACTOR_RADIUS, DORM_COLLIDERS, DORM_FLOOR_BOUNDS),
        20
      );
    }

    // Age out trail particles
    for (let i = trailParticles.length - 1; i >= 0; i--) {
      trailParticles[i].life -= dtSec;
      if (trailParticles[i].life <= 0) {
        trailParticles.splice(i, 1);
      }
    }
  }

  function drawSign() {
    if (!ctx || !showHeaderSign) return;
    const { hex: cdColor } = getCountdownColorPhase(secondsLeft, totalCountdownSec);
    const boardW = Math.min(372, layout.worldW - 160);
    const boardX = Math.round(layout.cx - boardW / 2);

    ctx.fillStyle = '#000000';
    ctx.fillRect(boardX + 34, 22, 6, 18);
    ctx.fillRect(boardX + boardW - 40, 22, 6, 18);

    ctx.fillStyle = '#000000';
    ctx.fillRect(boardX, 30, boardW, 102);
    ctx.fillStyle = '#12161E';
    ctx.fillRect(boardX + 4, 34, boardW - 8, 94);
    ctx.fillStyle = cdColor;
    ctx.fillRect(boardX + 4, 34, boardW - 8, 5);
    ctx.fillRect(boardX + 4, 123, boardW - 8, 5);

    ctx.textAlign = 'center';
    ctx.font = 'bold 14px "Press Start 2P", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(String(title).slice(0, 18).toUpperCase(), layout.cx, 60);

    ctx.font = 'bold 10px "Press Start 2P", monospace';
    ctx.fillStyle = cdColor;
    const cdText = `00:${String(Math.max(0, Math.floor(secondsLeft))).padStart(2, '0')}`;
    ctx.fillText(`${String(subtitle).slice(0, 10).toUpperCase()} · ${cdText}`, layout.cx, 80);

    const segs = 10;
    const frac = Math.max(0, Math.min(1, secondsLeft / Math.max(1, totalCountdownSec)));
    const lit = Math.ceil(frac * segs);
    const sw = 24;
    const startX = layout.cx - (segs * (sw + 3)) / 2;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < lit ? cdColor : '#1E2738';
      ctx.fillRect(Math.round(startX + i * (sw + 3)), 88, sw, 8);
    }

    ctx.fillStyle = '#CBD5E1';
    ctx.font = 'bold 9px "Press Start 2P", monospace';
    ctx.fillText(`PLAYERS: ${playerCount} / ${maxPlayers}`, layout.cx, 114);
  }

  function drawWallPostersAndLamps(nowMs) {
    if (!ctx) return;
    const lobbyCfg = getExtRules().lobby;
    const hideByUser = isPostersHiddenByPlayer() || lobbyCfg.hidePostersDefault;

    // Flickering ceiling lamp light pools scaled across the room width (~4Hz)
    if (lobbyCfg.lampFlicker !== false) {
      const lampCount = layout.isWide ? 5 : 3;
      const tick4Hz = Math.floor(nowMs / 250);
      for (let i = 0; i < lampCount; i++) {
        const lx = Math.round(((i + 1) / (lampCount + 1)) * layout.worldW);
        const flicker = ((tick4Hz + i * 3) % 7 === 0) ? 0.05 : 0.1;
        ctx.fillStyle = `rgba(255, 224, 102, ${flicker})`;
        ctx.fillRect(lx - 46, layout.wallH + 4, 92, 112);
        ctx.fillStyle = '#FFD700';
        ctx.fillRect(lx - 10, layout.wallH - 2, 20, 4);
      }
    }

    // Wall Poster Slots
    if (lobbyCfg.postersEnabled && !hideByUser && Array.isArray(lobbyCfg.posters) && lobbyCfg.posters.length > 0) {
      const rotSec = Math.max(3, Number(lobbyCfg.posterRotationSec) || 8);
      const rotOffset = Math.floor(nowMs / (rotSec * 1000)) % lobbyCfg.posters.length;
      const blinkOn = Math.floor(nowMs / 1000) % 2 === 0;
      const slotCount = Math.min(layout.posters.length, lobbyCfg.posters.length);

      for (let i = 0; i < slotCount; i++) {
        const slot = layout.posters[i];
        const poster = lobbyCfg.posters[(i + rotOffset) % lobbyCfg.posters.length];
        ctx.fillStyle = '#000000';
        ctx.fillRect(slot.x - 3, slot.y - 3, slot.w + 6, slot.h + 6);
        ctx.fillStyle = '#12161E';
        ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
        ctx.fillStyle = blinkOn ? (poster.color || '#FFB800') : '#2D3A54';
        ctx.fillRect(slot.x, slot.y, slot.w, 4);
        ctx.fillRect(slot.x, slot.y + slot.h - 4, slot.w, 4);
        ctx.fillRect(slot.x, slot.y, 3, slot.h);
        ctx.fillRect(slot.x + slot.w - 3, slot.y, 3, slot.h);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 6px "Press Start 2P", monospace';
        ctx.fillText(String(poster.title || '').slice(0, 14), slot.x + slot.w / 2, slot.y + 22);
        ctx.fillStyle = poster.color || '#FFB800';
        ctx.font = 'bold 5px "Press Start 2P", monospace';
        ctx.fillText(String(poster.tagline || '').slice(0, 16), slot.x + slot.w / 2, slot.y + 38);
      }
    }

    // Gentle floating pixel dust motes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    for (let i = 0; i < dustMotes.length; i++) {
      const m = dustMotes[i];
      const mx = Math.round(m.x + Math.sin(nowMs * 0.001 + m.phase) * 10);
      const my = Math.round(layout.floorTop + 10 + ((m.y + (nowMs * 0.008 * (m.vy / 6))) % Math.max(80, layout.floorH - 40)));
      ctx.fillRect(mx, my, 2, 2);
    }

    // Subtle pulsing center ambient floor glow
    const spotAlpha = 0.03 + (Math.sin(nowMs * 0.0018) * 0.015 + 0.015);
    const midY = Math.round(layout.wallH + (layout.floorBottom - layout.wallH) * 0.5);
    ctx.fillStyle = `rgba(0, 229, 255, ${spotAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(layout.cx, midY, Math.round(Math.min(240, layout.worldW * 0.25)), Math.round(Math.min(120, layout.floorH * 0.24)), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawInteractiveStations(nowMs) {
    if (!ctx) return;
    const wallNow = Date.now();
    const pulseOn = Math.floor(nowMs / 450) % 2 === 0;
    const blinkFast = Math.floor(nowMs / 180) % 2 === 0;

    for (const st of layout.stations) {
      const isNear = nearbyStationId === st.id;
      const isFlashing = (stationFlashUntil[st.id] || 0) > wallNow;
      const glowColor = isFlashing ? '#FFFFFF' : st.accent;

      // Glowing floor halo ring around interactive pad
      ctx.fillStyle = isNear ? st.accent : 'rgba(0, 229, 255, 0.14)';
      ctx.globalAlpha = isNear ? (pulseOn ? 0.5 : 0.28) : (pulseOn ? 0.24 : 0.12);
      if (st.kind === 'dummy') ctx.fillStyle = '#FFB800';
      if (st.id === 'terminal_intel') ctx.fillStyle = '#00B86B';
      ctx.fillRect(st.x - 36, st.y - 18, 72, 4);
      ctx.fillRect(st.x - 36, st.y + 20, 72, 4);
      ctx.fillRect(st.x - 36, st.y - 18, 4, 42);
      ctx.fillRect(st.x + 32, st.y - 18, 4, 42);
      ctx.globalAlpha = 1;

      if (st.kind === 'terminal') {
        const tx = st.x - 20;
        const ty = st.y - 34;
        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(tx - 2, st.y + 8, 44, 8);
        // Pedestal base
        ctx.fillStyle = '#000000';
        ctx.fillRect(tx + 8, st.y - 4, 24, 14);
        ctx.fillStyle = '#2D3A54';
        ctx.fillRect(tx + 10, st.y - 2, 20, 10);
        // Antenna & blinking beacon
        ctx.fillStyle = '#64748B';
        ctx.fillRect(st.x - 1, ty - 10, 2, 10);
        ctx.fillStyle = pulseOn || isFlashing ? glowColor : '#1E293B';
        ctx.fillRect(st.x - 3, ty - 14, 6, 4);
        // CRT cabinet housing
        ctx.fillStyle = '#000000';
        ctx.fillRect(tx, ty, 40, 32);
        ctx.fillStyle = '#334155';
        ctx.fillRect(tx + 2, ty + 2, 36, 28);
        // Top highlight bevel
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(tx + 2, ty + 2, 36, 3);
        // Glowing screen
        ctx.fillStyle = '#0B0E14';
        ctx.fillRect(tx + 5, ty + 7, 30, 17);
        ctx.fillStyle = isFlashing ? st.accent : '#0C2A32';
        ctx.fillRect(tx + 6, ty + 8, 28, 15);
        if (st.id === 'terminal_intel') {
          ctx.fillStyle = isFlashing ? '#00B86B' : '#0B2B1E';
          ctx.fillRect(tx + 6, ty + 8, 28, 15);
        }
        // Scanline text bars on screen
        ctx.fillStyle = isFlashing ? '#FFFFFF' : st.accent;
        ctx.fillRect(tx + 9, ty + 10, 16, 2);
        ctx.fillRect(tx + 9, ty + 14, 22, 2);
        ctx.fillRect(tx + 9, ty + 18, pulseOn ? 12 : 18, 2);
        // Tiny status LED
        ctx.fillStyle = blinkFast ? '#FFB800' : st.accent;
        ctx.fillRect(tx + 31, ty + 26, 4, 2);
        // Tiny keyboard shelf
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(tx + 6, ty + 26, 22, 2);
      } else {
        // Practice Dummy Station (doll-inspired wooden/steel target)
        const dx = st.x;
        const dy = st.y;
        const alertOn = dummyAlertUntil > wallNow;
        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(dx - 18, dy + 8, 36, 8);
        // Warning mat stripe
        ctx.fillStyle = alertOn ? '#FF1E42' : '#FFB800';
        ctx.fillRect(dx - 22, dy + 4, 44, 6);
        ctx.fillStyle = '#0B0E14';
        ctx.fillRect(dx - 14, dy + 4, 6, 6);
        ctx.fillRect(dx + 8, dy + 4, 6, 6);
        // Center pole
        ctx.fillStyle = '#000000';
        ctx.fillRect(dx - 4, dy - 22, 8, 30);
        ctx.fillStyle = '#7C5A3C';
        ctx.fillRect(dx - 2, dy - 20, 4, 26);
        // Cross arms
        ctx.fillStyle = '#000000';
        ctx.fillRect(dx - 20, dy - 18, 40, 8);
        ctx.fillStyle = '#9C714A';
        ctx.fillRect(dx - 18, dy - 16, 36, 4);
        // Orange/yellow dress target torso
        ctx.fillStyle = '#000000';
        ctx.fillRect(dx - 12, dy - 20, 24, 20);
        ctx.fillStyle = '#E85D04';
        ctx.fillRect(dx - 10, dy - 12, 20, 10);
        ctx.fillStyle = '#FFB800';
        ctx.fillRect(dx - 10, dy - 18, 20, 7);
        // Bullseye dot
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(dx - 3, dy - 11, 6, 6);
        ctx.fillStyle = alertOn ? '#FF1E42' : '#E63946';
        ctx.fillRect(dx - 1, dy - 9, 2, 2);
        // Dummy head
        ctx.fillStyle = '#000000';
        ctx.fillRect(dx - 10, dy - 40, 20, 20);
        ctx.fillStyle = '#F2C9A0';
        ctx.fillRect(dx - 8, dy - 38, 16, 16);
        // Pigtails
        ctx.fillStyle = '#1E1B24';
        ctx.fillRect(dx - 14, dy - 36, 6, 10);
        ctx.fillRect(dx + 8, dy - 36, 6, 10);
        ctx.fillRect(dx - 8, dy - 38, 16, 5);
        // Eyes (glow crimson when tapped!)
        ctx.fillStyle = alertOn ? '#FF1E42' : '#0B0E14';
        ctx.fillRect(dx - 5, dy - 30, 3, 3);
        ctx.fillRect(dx + 2, dy - 30, 3, 3);
        if (alertOn) {
          // Floating exclamation mark above dummy
          ctx.fillStyle = '#000000';
          ctx.fillRect(dx - 4, dy - 56, 8, 14);
          ctx.fillStyle = '#FF1E42';
          ctx.fillRect(dx - 2, dy - 54, 4, 7);
          ctx.fillRect(dx - 2, dy - 45, 4, 3);
        } else {
          // Tiny status indicator dot
          ctx.fillStyle = pulseOn ? '#00B86B' : '#FFB800';
          ctx.fillRect(dx - 3, dy - 48, 6, 4);
        }
      }

      // Station floor label badge
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(st.x - 28, st.y + 16, 56, 12);
      ctx.fillStyle = st.accent;
      ctx.fillRect(st.x - 28, st.y + 16, 56, 2);
      ctx.textAlign = 'center';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(st.label, st.x, st.y + 25);

      // Floating "[E]" / tap prompt when player walks near
      if (isNear) {
        const bob = pulseOn ? 0 : -4;
        const py = st.y - 66 + bob;
        const promptText = `[E] ${st.label}`;
        const pw = 86;
        ctx.fillStyle = '#000000';
        ctx.fillRect(st.x - pw / 2 - 2, py - 2, pw + 4, 20);
        ctx.fillStyle = '#0B0E14';
        ctx.fillRect(st.x - pw / 2, py, pw, 16);
        ctx.fillStyle = st.accent;
        ctx.fillRect(st.x - pw / 2, py, pw, 2);
        ctx.fillRect(st.x - pw / 2, py + 14, pw, 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 7px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(promptText, st.x, py + 11);
        // Tiny downward pointer tail
        ctx.fillStyle = st.accent;
        ctx.fillRect(st.x - 3, py + 16, 6, 3);
      }
    }
  }

  function drawReactionBubble(a, drawY, nowMs) {
    const bubble = a.reactionBubble;
    if (!bubble) return;
    const wallNow = Date.now();
    if (wallNow >= bubble.expiresAt) {
      a.reactionBubble = null;
      return;
    }
    const elapsed = wallNow - bubble.startedAt;
    const remaining = bubble.expiresAt - wallNow;
    const popY = elapsed < 120 ? -Math.round((1 - elapsed / 120) * 6) : 0;
    const bob = Math.floor(nowMs / 240) % 2 === 0 ? 0 : -2;
    const alpha = remaining < 300 ? Math.max(0.25, remaining / 300) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    const rawText = String(bubble.text || 'HI!');
    const lines = [];
    if (dormitoryMode && rawText.length > 20) {
      const mid = Math.floor(rawText.length / 2);
      const splitAfter = rawText.indexOf(' ', mid);
      const splitBefore = rawText.lastIndexOf(' ', mid);
      const splitAt = splitBefore > 4 && (splitAfter === -1 || mid - splitBefore <= splitAfter - mid)
        ? splitBefore
        : (splitAfter > 0 ? splitAfter : mid);
      lines.push(rawText.slice(0, splitAt).trim());
      lines.push(rawText.slice(splitAt).trim());
    } else {
      lines.push(rawText);
    }

    const maxLen = Math.max(...lines.map((l) => l.length));
    const isChat = bubble.icon === 'chat';
    const iconSpace = isChat ? 8 : 16;
    const bw = Math.max(54, maxLen * 6.5 + iconSpace + 14);
    const bh = lines.length > 1 ? 28 : 20;
    const bScale = dormitoryMode ? 0.68 : 1;
    const baseAnchorY = dormitoryMode ? (drawY - (a.isLocal ? 20 : 14) + popY * 0.5 + bob * 0.5) : (drawY - (a.isLocal ? 42 : 28) + popY + bob);
    if (dormitoryMode) {
      const anchorX = Math.round(a.x);
      ctx.translate(anchorX, baseAnchorY);
      ctx.scale(bScale, bScale);
      ctx.translate(-anchorX, -baseAnchorY);
    }
    const bx = Math.round(a.x - bw / 2);
    const by = Math.round(dormitoryMode ? (baseAnchorY - bh + 4) : baseAnchorY);

    // Outer pixel border
    ctx.fillStyle = '#000000';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = bubble.bg || '#12161E';
    ctx.fillRect(bx, by, bw, bh);
    // Colored top/bottom accent border
    ctx.fillStyle = bubble.color || '#FFFFFF';
    ctx.fillRect(bx, by, bw, 2);
    ctx.fillRect(bx, by + bh - 2, bw, 2);
    // Pixel speech tail
    ctx.fillStyle = '#000000';
    ctx.fillRect(Math.round(a.x - 5), by + bh + 2, 10, 4);
    ctx.fillStyle = bubble.color || '#FFFFFF';
    ctx.fillRect(Math.round(a.x - 3), by + bh, 6, 4);

    // Crisp mini pixel icon inside bubble
    const ix = bx + 6;
    const iy = by + Math.round((bh - 10) / 2);
    ctx.fillStyle = bubble.color || '#FFFFFF';
    if (bubble.icon === 'bolt') {
      ctx.fillRect(ix + 3, iy, 4, 4);
      ctx.fillRect(ix + 1, iy + 4, 6, 2);
      ctx.fillRect(ix + 2, iy + 6, 3, 4);
    } else if (bubble.icon === 'thumbs') {
      ctx.fillRect(ix + 4, iy, 2, 4);
      ctx.fillRect(ix, iy + 4, 3, 6);
      ctx.fillRect(ix + 4, iy + 4, 5, 6);
    } else if (isChat) {
      ctx.fillRect(ix, iy + 2, 3, 6);
    } else {
      // Wave hand pixel icon
      ctx.fillRect(ix + 1, iy + 2, 2, 5);
      ctx.fillRect(ix + 4, iy, 2, 7);
      ctx.fillRect(ix + 7, iy + 2, 2, 5);
      ctx.fillRect(ix + 2, iy + 6, 6, 4);
    }

    ctx.textAlign = 'left';
    ctx.font = 'bold 6px "Press Start 2P", monospace';
    ctx.fillStyle = '#FFFFFF';
    const textX = bx + (isChat ? 13 : 20);
    if (lines.length === 1) {
      ctx.fillText(lines[0], textX, by + Math.round(bh / 2) + 2);
    } else {
      ctx.fillText(lines[0], textX, by + 11);
      ctx.fillText(lines[1], textX, by + 21);
    }
    ctx.restore();
  }

  function drawActor(a, nowMs) {
    if (!ctx) return;
    const wallNow = Date.now();
    // Viewport culling check
    if (a.x < -60 || a.x > layout.worldW + 60 || a.y < -60 || a.y > layout.worldH + 60) return;

    const popScale = a.popTimer > 0 ? Math.max(0.2, 1 - a.popTimer * 0.8 + Math.sin(a.popTimer * 18) * 0.25) : 1;
    const drawW = Math.round((dormitoryMode ? DORM_SPRITE_W : SPRITE_WORLD_SIZE) * popScale);
    const drawH = Math.round((dormitoryMode ? DORM_SPRITE_H : SPRITE_WORLD_SIZE) * popScale);
    const activeEmote = emotePlayer.getActiveEntry(a.id, wallNow);
    const drawX = Math.round(a.x - drawW / 2);
    const drawY = Math.round(a.y - drawH);

    // Pixel shadow under feet
    ctx.fillStyle = '#000000';
    ctx.globalAlpha = 0.42;
    ctx.fillRect(Math.round(a.x - drawW * 0.32), Math.round(a.y - 3), Math.round(drawW * 0.64), dormitoryMode ? 4 : 6);
    ctx.globalAlpha = 1;

    // Live spawn pixel ring pop effect
    if (a.popTimer > 0) {
      const ringSize = Math.round((1 - a.popTimer / 0.55) * (dormitoryMode ? 36 : 64) + 10);
      ctx.fillStyle = a.isLocal ? '#00B86B' : '#FFB800';
      ctx.fillRect(Math.round(a.x - ringSize / 2), Math.round(a.y - 5), ringSize, 2);
    }

    // Crisp nearest-neighbor 16-bit sprite rendering
    ctx.imageSmoothingEnabled = false;
    if (dormitoryMode) {
      const seed = a.animSeed || 0;
      const idleFrame = Math.floor((nowMs + seed) / 480) % 2;
      const isWaving = (a.waveUntil || 0) > wallNow;
      const state = a.moving ? 'running' : 'idle';
      const frame = a.moving ? (a.walkFrame || 0) : idleFrame;
      if ((activeEmote && (!Inventory.isHideEmotes() || a.isLocal)) || isWaving) {
        const emElapsed = activeEmote ? activeEmote.elapsedMs : nowMs;
        const bounceY = Math.floor(emElapsed / 180) % 2 === 0 ? 0 : -1;
        const sprite = getCachedDormPlayerSprite(a.config, a.facing, isWaving ? 'wave' : state, Math.floor(emElapsed / 240) % 2);
        if (sprite) ctx.drawImage(sprite, drawX, drawY + bounceY, drawW, drawH);
      } else {
        const sprite = getCachedDormPlayerSprite(a.config, a.facing, state, frame);
        if (sprite) ctx.drawImage(sprite, drawX, drawY, drawW, drawH);
      }
    } else if (activeEmote && (!Inventory.isHideEmotes() || a.isLocal)) {
      drawEmoteOnCharacter(
        ctx,
        drawX,
        drawY,
        drawH,
        a.config,
        a.facing,
        activeEmote.emote,
        activeEmote.elapsedMs
      );
    } else if (a.moving) {
      const sprite = getScaledWalkSprite(a.config, a.facing, a.walkFrame || 0, SPRITE_WORLD_SIZE);
      if (sprite) ctx.drawImage(sprite, drawX, drawY, drawW, drawH);
    } else {
      const seed = a.animSeed || 0;
      const idleFrame = Math.floor((nowMs + seed) / 520) % 2;
      const blink = ((nowMs + seed) % 3400) > 3240;
      const sprite = getScaledIdleSprite(a.config, a.facing, idleFrame, blink, SPRITE_WORLD_SIZE);
      if (sprite) ctx.drawImage(sprite, drawX, drawY, drawW, drawH);
    }

    // Crisp compact player number plate below feet
    const plateMeta = getPlateStyleMeta(a.config?.plateStyle || 'plain');
    const numLabel = `#${formatPlayerNumber(a.config?.number || 42, a.config?.numberCode || null)}`;
    ctx.textAlign = 'center';
    if (dormitoryMode) {
      ctx.font = 'bold 5px "Press Start 2P", monospace';
      const tagW = Math.max(24, numLabel.length * 5 + 6);
      const tagX = Math.round(a.x - tagW / 2);
      const tagY = Math.round(a.y + 3);
      ctx.fillStyle = '#000000';
      ctx.fillRect(tagX - 1, tagY - 1, tagW + 2, 10);
      ctx.fillStyle = a.isLocal ? plateMeta.bg : '#12161E';
      ctx.fillRect(tagX, tagY, tagW, 8);
      if (a.isLocal) {
        ctx.fillStyle = plateMeta.border || '#00B86B';
        ctx.fillRect(tagX, tagY, tagW, 1);
        ctx.fillRect(tagX, tagY + 7, tagW, 1);
      }
      ctx.fillStyle = a.isLocal ? plateMeta.ink : '#CBD5E1';
      ctx.fillText(numLabel, Math.round(a.x), tagY + 6);

      if (a.isLocal) {
        const bob = Math.floor(nowMs / 250) % 2 === 0 ? 0 : 2;
        ctx.fillStyle = '#00E887';
        ctx.fillRect(Math.round(a.x - 3), drawY - 8 + bob, 6, 2);
        ctx.fillRect(Math.round(a.x - 1), drawY - 6 + bob, 2, 2);
      } else if (a.isHuman) {
        // Floating online username short-tag above connected real human players
        const shortName = String(a.name || 'Player').slice(0, 12);
        ctx.font = 'bold 5px "Press Start 2P", monospace';
        const nw = Math.max(36, shortName.length * 5 + 14);
        const nx = Math.round(a.x - nw / 2);
        const ny = Math.round(drawY - 12);
        ctx.fillStyle = '#000000';
        ctx.fillRect(nx - 1, ny - 1, nw + 2, 10);
        ctx.fillStyle = '#0B1A16';
        ctx.fillRect(nx, ny, nw, 8);
        ctx.fillStyle = '#00E887';
        ctx.fillRect(nx + 3, ny + 3, 2, 2); // live online pip
        ctx.fillStyle = '#6EE7B7';
        ctx.textAlign = 'left';
        ctx.fillText(shortName, nx + 7, ny + 6);
        ctx.textAlign = 'center';
      } else if (a.isNpc && nearbyNpcId === a.id && (!a.reactionBubble || wallNow >= a.reactionBubble.expiresAt)) {
        // Subtle floating "..." pixel talk indicator when local player is close
        const arch = NPC_ARCHETYPES[a.archetype] || NPC_ARCHETYPES.Rookie;
        const bob = Math.floor(nowMs / 260) % 2 === 0 ? 0 : -2;
        const ix = Math.round(a.x - 10);
        const iy = Math.round(drawY - 12 + bob);
        ctx.fillStyle = '#000000';
        ctx.fillRect(ix - 1, iy - 1, 22, 10);
        ctx.fillStyle = arch.bg;
        ctx.fillRect(ix, iy, 20, 8);
        ctx.fillStyle = arch.accent;
        ctx.fillRect(ix, iy, 20, 1);
        const dotPhase = Math.floor(nowMs / 220) % 3;
        ctx.fillRect(ix + 4, iy + (dotPhase === 0 ? 3 : 4), 2, 2);
        ctx.fillRect(ix + 9, iy + (dotPhase === 1 ? 3 : 4), 2, 2);
        ctx.fillRect(ix + 14, iy + (dotPhase === 2 ? 3 : 4), 2, 2);
      }
    } else {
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
        const bob = Math.floor(nowMs / 250) % 2 === 0 ? 0 : 4;
        ctx.fillStyle = '#00B86B';
        ctx.fillRect(Math.round(a.x - 6), drawY - 16 + bob, 12, 4);
        ctx.fillRect(Math.round(a.x - 2), drawY - 12 + bob, 4, 4);
      }
    }

    // 2-second pixel-art speech bubble above character for WAVE / TAUNT / GG
    drawReactionBubble(a, dormitoryMode ? drawY + 16 : drawY, nowMs);
  }

  function renderFrame(nowMs) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    if (dormitoryMode) {
      const viewW = canvas.width / camZoom;
      const viewH = canvas.height / camZoom;
      const originX = Math.round(camX - viewW / 2);
      const originY = Math.round(camY - viewH / 2);

      ctx.fillStyle = '#090C12';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.scale(camZoom, camZoom);
      ctx.translate(-originX, -originY);

      if (roomBuffer) {
        ctx.drawImage(roomBuffer, 0, 0);
      }
      drawDormDynamicProps(ctx, {
        nowMs,
        secondsLeft,
        prizePool,
        nearbyStationId,
        stationFlashUntil,
      });

      // Click / tap-to-walk target marker
      if (clickTarget) {
        const pulse = Math.floor(nowMs / 180) % 2 === 0;
        const r = pulse ? 8 : 6;
        ctx.strokeStyle = pulse ? '#00E887' : '#00B86B';
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(clickTarget.x - r), Math.round(clickTarget.y - r / 2), r * 2, r);
      }

      // Draw pixel foot-trail particles behind actors
      for (let i = 0; i < trailParticles.length; i++) {
        const tp = trailParticles[i];
        ctx.globalAlpha = Math.max(0, tp.life / tp.maxLife) * 0.7;
        ctx.fillStyle = tp.color;
        ctx.fillRect(tp.x - 1, tp.y - 1, 2, 2);
      }
      ctx.globalAlpha = 1;

      // Floating pixel dust motes under golden spotlight & hall lights
      ctx.fillStyle = 'rgba(255, 240, 170, 0.28)';
      for (let i = 0; i < dustMotes.length; i++) {
        const m = dustMotes[i];
        const mx = Math.round(m.x + Math.sin(nowMs * 0.001 + m.phase) * 8);
        const my = Math.round(layout.floorTop + ((m.y + nowMs * 0.006 * (m.vy / 6)) % Math.max(120, layout.floorH - 40)));
        if (mx < originX - 8 || mx > originX + viewW + 8 || my < originY - 8 || my > originY + viewH + 8) continue;
        ctx.fillRect(mx, my, 2, 2);
      }

      // Depth-sort actors + flanking Pink-Jumpsuit Masked Guards together by Y
      const breathe = Math.floor(nowMs / 650) % 2 === 0 ? 0 : 1;
      const drawables = [];
      for (let i = 0; i < actors.length; i++) {
        drawables.push({ kind: 'actor', y: actors[i].y, ref: actors[i] });
      }
      for (let i = 0; i < DORM_GUARDS.length; i++) {
        drawables.push({ kind: 'guard', y: DORM_GUARDS[i].y, ref: DORM_GUARDS[i] });
      }
      drawables.sort((a, b) => a.y - b.y);
      for (let i = 0; i < drawables.length; i++) {
        const item = drawables[i];
        if (item.kind === 'guard') {
          drawPinkGuard(ctx, item.ref.x, item.ref.y, {
            shape: item.ref.shape,
            armed: item.ref.armed,
            breathe,
          });
        } else {
          drawActor(item.ref, nowMs);
        }
      }

      // Overhead Suspended Golden Piggy Bank centerpiece (drawn over players below it!)
      drawSuspendedPiggyBank(ctx, { nowMs, prizePool });

      ctx.restore();

      // Smooth stepped pixel wipe transition to arena spawn
      if (transitionProgress >= 0) {
        const cols = 16;
        const rows = 12;
        const cw = canvas.width / cols;
        const ch = canvas.height / rows;
        ctx.fillStyle = '#0B0E14';
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const threshold = ((r * cols + c) / (cols * rows)) * 0.7;
            if (transitionProgress >= threshold) {
              ctx.fillRect(Math.floor(c * cw), Math.floor(r * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
            }
          }
        }
      }
      return;
    }

    ctx.drawImage(roomBuffer, 0, 0);
    drawWallPostersAndLamps(nowMs);
    drawInteractiveStations(nowMs);
    drawSign();

    // Draw pixel foot-trail particles behind actors
    for (let i = 0; i < trailParticles.length; i++) {
      const tp = trailParticles[i];
      ctx.globalAlpha = Math.max(0, tp.life / tp.maxLife) * 0.8;
      ctx.fillStyle = tp.color;
      const ps = tp.life > 0.2 ? 4 : 3;
      ctx.fillRect(tp.x - 2, tp.y - 2, ps, ps);
    }
    ctx.globalAlpha = 1;

    // Sort actors by Y depth so front sprites overlap naturally
    const sorted = actors.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < sorted.length; i++) {
      drawActor(sorted[i], nowMs);
    }

    // Smooth stepped pixel wipe transition to arena spawn
    if (transitionProgress >= 0) {
      const cols = layout.isWide ? 16 : 10;
      const rows = 12;
      const cw = layout.worldW / cols;
      const ch = layout.worldH / rows;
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
  rafId = window.requestAnimationFrame((ts) => {
    handleResize();
    loop(ts);
  });

  return {
    setCountdown(sec, count = playerCount) {
      secondsLeft = sec;
      playerCount = count;
    },
    setPrizePool(amount) {
      prizePool = Math.max(0, Number(amount) || 0);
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
      const nowWall = Date.now();
      const res = emotePlayer.play('local', em, { isLocal: true, enforceCooldown, now: nowWall });
      if (res.ok) {
        showReactionBubble(localActor, contextSlot, em, nowWall);
        triggerNpcEmoteReactions(contextSlot);
      } else if (res.reason === 'cooldown') {
        if (onEmoteCooldown) onEmoteCooldown(res.remainingMs);
        else showToast(`COOLDOWN ${Math.ceil(res.remainingMs / 1000)}S`, 'info');
      }
      return res;
    },
    interactNearby() {
      const nearNpc = findNearbyNpc(54);
      const nearSt = findNearbyStation();
      if (nearNpc && (!nearSt || Math.hypot(localActor.x - nearNpc.x, localActor.y - nearNpc.y) <= Math.hypot(localActor.x - nearSt.x, localActor.y - nearSt.y))) {
        return interactWithNpc(nearNpc);
      }
      return interactWithStation(nearSt);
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
    getHumanCount() {
      let c = 1; // local player
      for (let i = 1; i < actors.length; i++) {
        if (actors[i].isHuman) c++;
      }
      return c;
    },
    getLocalState() {
      return {
        x: localActor.x,
        y: localActor.y,
        facing: localActor.facing,
        state: localActor.moving ? 'running' : 'idle',
        config: localActor.config,
      };
    },
    setInputLocked(locked) {
      inputLocked = Boolean(locked);
      if (inputLocked) {
        keys.clear();
        clickTarget = null;
      }
    },
    upsertRemoteHuman(player) {
      if (!dormitoryMode || !player?.id) return;
      const existing = actors.find((a) => a.id === player.id);
      const safeCfg = player.config
        ? {
            ...validateCharacterConfig(player.config),
            bodyColor: player.config.bodyColor || '#00B86B',
            skinTone: player.config.skinTone || '#F5C6A0',
            hairColor: player.config.hairColor || '#1F2937',
            shoes: player.config.shoes || '#FFFFFF',
            number: Number(player.config.number) || 42,
            numberCode: player.config.numberCode || padThreeDigit(player.config.number || 42),
          }
        : makeAiConfig(Date.now());
      if (existing) {
        existing.name = String(player.name || existing.name).slice(0, 20);
        existing.rank = Number(player.rank) || existing.rank || 50;
        existing.wins = Number(player.wins) || existing.wins || 0;
        existing.config = safeCfg;
        if (Number.isFinite(player.x)) existing.netX = player.x;
        if (Number.isFinite(player.y)) existing.netY = player.y;
        if (player.facing) existing.facing = player.facing;
        if (player.state) existing.netState = player.state;
        return;
      }
      // Smart hybrid fill: despawn one filler bot when a real human arrives
      const npcIdx = actors.findIndex((a) => a.isNpc);
      if (npcIdx > 0 && actors.length - 1 >= hybridTargetPop) {
        const [removed] = actors.splice(npcIdx, 1);
        if (removed) fillerBotBank.push(removed);
      }
      const rx = Number.isFinite(player.x) ? player.x : DORM_SPAWN.x;
      const ry = Number.isFinite(player.y) ? player.y : DORM_SPAWN.y;
      actors.push({
        id: player.id,
        name: String(player.name || 'Player').slice(0, 20),
        isLocal: false,
        isHuman: true,
        isNpc: false,
        rank: Number(player.rank) || 50,
        wins: Number(player.wins) || 0,
        x: rx,
        y: ry,
        netX: rx,
        netY: ry,
        netState: player.state || 'idle',
        facing: player.facing || 'down',
        moveDist: 0,
        lastTrailDist: 0,
        walkFrame: 0,
        moving: player.state === 'running',
        animSeed: Math.floor(Math.random() * 5000),
        popTimer: 0.45,
        idleMs: 0,
        waveUntil: 0,
        config: safeCfg,
        bannerColor: '#0B1A16',
        reactionBubble: null,
      });
    },
    moveRemoteHuman({ id, x, y, facing, state }) {
      const peer = actors.find((a) => a.id === id && a.isHuman);
      if (!peer) return;
      if (Number.isFinite(x)) peer.netX = x;
      if (Number.isFinite(y)) peer.netY = y;
      if (facing) peer.facing = facing;
      if (state) peer.netState = state;
    },
    removeRemoteHuman(id) {
      const idx = actors.findIndex((a) => a.id === id && a.isHuman);
      if (idx <= 0) return;
      actors.splice(idx, 1);
      // Smart hybrid fill: restore a filler bot when room falls below target pop
      if (dormitoryMode && hybridTargetPop > 0 && actors.length - 1 < hybridTargetPop) {
        if (fillerBotBank.length > 0) {
          actors.push(fillerBotBank.pop());
        } else {
          const replacement = createDormNpcRoster(18, localActor.config?.number || 42, Date.now())[0];
          if (replacement) addRemoteActor(replacement, false);
        }
      }
    },
    showRemoteHumanEmote(id, contextSlot = 'emote_waiting') {
      const peer = actors.find((a) => a.id === id && a.isHuman);
      if (!peer) return;
      const nowWall = Date.now();
      const em = getEmoteById(
        contextSlot === 'emote_taunt' ? 'emote_taunt_point' : contextSlot === 'emote_gg' ? 'emote_gg_basic' : 'emote_wait_wave'
      );
      showReactionBubble(peer, contextSlot, em, nowWall);
      if (contextSlot === 'emote_waiting') {
        peer.waveUntil = nowWall + 1400;
      }
    },
    showChatBubble(playerId, text, isSelf = false) {
      const target = isSelf ? localActor : actors.find((a) => a.id === playerId);
      if (!target || !text) return;
      showSpeechBubble(target, String(text).slice(0, 100), {
        color: isSelf || target.isHuman ? '#00E887' : '#00E5FF',
        bg: '#091815',
        icon: 'chat',
        durationMs: 4000,
      }, Date.now());
    },
    faceAndWaveAt(x, y) {
      faceToward(localActor, x, y);
      const nowWall = Date.now();
      const em = getEmoteById(Inventory.getEquippedId('emote_waiting') || 'emote_wait_wave');
      if (em) emotePlayer.play('local', em, { isLocal: true, enforceCooldown: false, now: nowWall });
      showReactionBubble(localActor, 'emote_waiting', em, nowWall);
      triggerNpcEmoteReactions('emote_waiting');
    },
    destroy() {
      destroyed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      joystick?.destroy();
      emotePlayer.clearAll();
    },
  };
}
