/**
 * CharacterEngine.js — 16x16 procedural pixel character renderer, sprite baker,
 * 4-direction walk-cycle & idle breathing cache, on-body pose/emote/fall baker,
 * and 32x32 Doll boss sprite generator.
 *
 * Pre-baked sprites draw 1:1 via drawImage with ZERO per-frame fillRect for
 * characters at 500-player scale.
 */

import {
  ACCESSORY_TYPES,
  DEFAULT_CHARACTER,
  FACING_DIRECTIONS,
  HAIR_STYLES,
  JACKET_TYPES,
  MASK_TYPES,
  PALETTE,
} from '../config/palette.js';
import { getPlateStyleMeta, PLATE_STYLE_IDS } from '../data/numbers.js';

export const GRID_SIZE = 16;
export const DEFAULT_SCALE = 6; // 16 * 6 = 96x96
export const BAKE_SUBPIXEL = 2; // 32x32 baked canvas keeps 3x5 jersey digits & 1px outline crisp
export const WALK_FRAMES = 4;
export const IDLE_FRAMES = 2;
export const OUTLINE_COLOR = '#07090F';

const ALLOWED_HEX = {
  bodyColor: new Set(PALETTE.bodyColors.map((s) => s.hex.toUpperCase())),
  skinTone: new Set(PALETTE.skinTones.map((s) => s.hex.toUpperCase())),
  hairColor: new Set(PALETTE.hairColors.map((s) => s.hex.toUpperCase())),
  shoes: new Set(PALETTE.shoes.map((s) => s.hex.toUpperCase())),
  trail: new Set(PALETTE.trails.map((s) => s.hex.toUpperCase())),
};

const DIGIT_GLYPHS = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  'S': ['111', '100', '111', '001', '111'],
  'C': ['111', '100', '100', '100', '111'],
};

const MASK_GLYPHS = {
  square: ['1111', '1001', '1001', '1111'],
  circle: ['0110', '1001', '1001', '0110'],
  triangle: ['0110', '1001', '1111', '0000'],
};

export const WALK_POSES = [
  { walkFrame: 0, leftArm: 'down', rightArm: 'down', legs: 'stand', torsoDy: 0, headDy: 0 },
  { walkFrame: 1, leftArm: 'back', rightArm: 'fwd', legs: 'walk_l', torsoDy: 0, headDy: 0 },
  { walkFrame: 2, leftArm: 'down', rightArm: 'down', legs: 'stand', torsoDy: 1, headDy: 1 },
  { walkFrame: 3, leftArm: 'fwd', rightArm: 'back', legs: 'walk_r', torsoDy: 0, headDy: 0 },
];

export const IDLE_POSES = [
  { idleFrame: 0, leftArm: 'down', rightArm: 'down', legs: 'stand', torsoDy: 0, headDy: 0 },
  { idleFrame: 1, leftArm: 'down', rightArm: 'down', legs: 'stand', torsoDy: 1, headDy: 1 },
];

export const FALL_POSES = [
  { fallStage: 1, eyes: 'x', leftArm: 'out', rightArm: 'out', legs: 'wide', torsoDx: 1, headDx: 1, showNumber: true },
  { fallStage: 2, eyes: 'x', leftArm: 'out', rightArm: 'up', legs: 'wide', torsoDy: 1, showNumber: false },
  { fallStage: 3, eyes: 'x', prop: 'puddle', propPhase: 0, showNumber: false },
];

export function clampPlayerNumber(val, max = 99) {
  const num = Number(val);
  if (!Number.isFinite(num)) return DEFAULT_CHARACTER.number;
  return Math.max(1, Math.min(max, Math.round(num)));
}

export function formatPlayerNumber(val, numberCode = null) {
  if (numberCode && typeof numberCode === 'string' && numberCode.trim().length > 0) {
    return numberCode.trim().toUpperCase().slice(0, 3);
  }
  const clamped = clampPlayerNumber(val, 999);
  return clamped >= 100 ? String(clamped) : String(clamped).padStart(2, '0');
}

function normalizeHex(val, allowed, fallback) {
  if (typeof val !== 'string') return fallback;
  const up = val.trim().toUpperCase();
  return allowed.has(up) ? up : fallback;
}

function normalizeFacing(facing) {
  return FACING_DIRECTIONS.includes(facing) ? facing : 'down';
}

function normalizeNumberCode(code) {
  if (typeof code !== 'string') return null;
  const cleaned = code.trim().toUpperCase().replace(/[^0-9SC]/g, '').slice(0, 3);
  return cleaned.length > 0 ? cleaned : null;
}

function normalizePlateStyle(style) {
  return PLATE_STYLE_IDS.includes(style) ? style : 'plain';
}

function normalizeJacket(jacket) {
  if (!jacket) return 'none';
  return JACKET_TYPES.includes(jacket) ? jacket : 'none';
}

export function validateCharacterConfig(input) {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_CHARACTER };
  }
  const number =
    typeof input.number === 'number' &&
    Number.isInteger(input.number) &&
    input.number >= 1 &&
    input.number <= 999
      ? input.number
      : DEFAULT_CHARACTER.number;

  const out = {
    bodyColor: normalizeHex(input.bodyColor, ALLOWED_HEX.bodyColor, DEFAULT_CHARACTER.bodyColor),
    skinTone: normalizeHex(input.skinTone, ALLOWED_HEX.skinTone, DEFAULT_CHARACTER.skinTone),
    hairStyle: HAIR_STYLES.includes(input.hairStyle)
      ? input.hairStyle
      : DEFAULT_CHARACTER.hairStyle,
    hairColor: normalizeHex(input.hairColor, ALLOWED_HEX.hairColor, DEFAULT_CHARACTER.hairColor),
    number,
    numberCode: normalizeNumberCode(input.numberCode),
    plateStyle: normalizePlateStyle(input.plateStyle),
    shoes: normalizeHex(input.shoes, ALLOWED_HEX.shoes, DEFAULT_CHARACTER.shoes),
    mask: MASK_TYPES.includes(input.mask) ? input.mask : DEFAULT_CHARACTER.mask,
    accessory: ACCESSORY_TYPES.includes(input.accessory)
      ? input.accessory
      : DEFAULT_CHARACTER.accessory,
    jacket: normalizeJacket(input.jacket),
    trail: normalizeHex(input.trail, ALLOWED_HEX.trail, DEFAULT_CHARACTER.trail),
  };

  if (input.emoteSlots && typeof input.emoteSlots === 'object') {
    out.emoteSlots = { ...input.emoteSlots };
  }
  if (typeof input.banner === 'string' && input.banner.length > 0) {
    out.banner = input.banner;
  }

  return out;
}

export function randomizeCharacter(rng = Math.random) {
  const pick = (arr) => arr[Math.max(0, Math.min(arr.length - 1, Math.floor(rng() * arr.length)))];
  return {
    bodyColor: pick(PALETTE.bodyColors).hex,
    skinTone: pick(PALETTE.skinTones).hex,
    hairStyle: pick(HAIR_STYLES),
    hairColor: pick(PALETTE.hairColors).hex,
    number: Math.floor(rng() * 99) + 1,
    numberCode: null,
    plateStyle: 'plain',
    shoes: pick(PALETTE.shoes).hex,
    mask: pick(MASK_TYPES),
    accessory: pick(ACCESSORY_TYPES),
    jacket: 'none',
    trail: pick(PALETTE.trails).hex,
  };
}

export function shadeHex(hex, factor) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const adj = (c) =>
    Math.max(0, Math.min(255, Math.round(factor < 0 ? c * (1 + factor) : c + (255 - c) * factor)));
  return '#' + [adj(r), adj(g), adj(b)].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function isLightColor(hex) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.62;
}

/**
 * Generates compact deterministic pose key for caching.
 */
export function getPoseCacheKey(pose = null) {
  if (!pose) return 'std';
  const parts = [
    pose.walkFrame || 0,
    pose.idleFrame || 0,
    pose.headDx || 0,
    pose.headDy || 0,
    pose.torsoDx || 0,
    pose.torsoDy || 0,
    pose.leftArm || 'down',
    pose.rightArm || 'down',
    pose.legs || 'stand',
    pose.eyes || '',
    pose.fallStage || 0,
    pose.prop || '',
    pose.propPhase || 0,
    pose.facingOverride || '',
    pose.showNumber === false ? 0 : 1,
  ];
  return parts.join('.');
}

/**
 * Computes the normalized pose object from options.
 */
export function resolvePose(options = {}) {
  if (options.pose && typeof options.pose === 'object') {
    return options.pose;
  }
  if (options.fallStage >= 1 && options.fallStage <= 3) {
    return FALL_POSES[Math.min(2, Math.max(0, Math.floor(options.fallStage) - 1))];
  }
  if (typeof options.walkFrame === 'number') {
    return WALK_POSES[((options.walkFrame % 4) + 4) % 4];
  }
  if (typeof options.idleFrame === 'number') {
    return IDLE_POSES[((options.idleFrame % 2) + 2) % 2];
  }
  return null;
}

/**
 * Builds the 16x16 character pixel array with articulated limbs, hair/mask/jacket/
 * accessory layers, shading, hair highlight, attached emote props, and a crisp
 * 1px darker silhouette outline (NOT a bounding box).
 */
export function buildCharacterPixels(rawConfig, blink = false, rawFacing = 'down', pose = null) {
  const config = validateCharacterConfig(rawConfig);
  const p = pose || {};
  const facing = normalizeFacing(p.facingOverride || rawFacing);
  const eyeShiftX = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
  const sideView = facing === 'left' || facing === 'right';
  const isBack = facing === 'up';
  const isBlink = blink || p.eyes === 'blink';

  const grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  const outlineIgnore = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));

  const px = (col, row, color, skipOutline = false) => {
    const c = Math.round(col);
    const r = Math.round(row);
    if (c >= 0 && c < GRID_SIZE && r >= 0 && r < GRID_SIZE) {
      grid[r][c] = color;
      if (skipOutline) outlineIgnore[r][c] = true;
    }
  };
  const rect = (col, row, w, h, color, skipOutline = false) => {
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) {
        px(c, r, color, skipOutline);
      }
    }
  };

  const bodyCol = config.bodyColor;
  const bodyDark = shadeHex(bodyCol, -0.28);
  const bodyLight = shadeHex(bodyCol, 0.24);
  const skinCol = config.skinTone;
  const skinDark = shadeHex(skinCol, -0.2);
  const skinShine = shadeHex(skinCol, 0.34);
  const hairCol = config.hairColor;
  const hairDark = shadeHex(hairCol, -0.28);
  const hairLight = shadeHex(hairCol, 0.26);
  const shoeCol = config.shoes;
  const shoeDark = shadeHex(shoeCol, -0.28);
  const stripeCol = isLightColor(bodyCol) ? '#0B0E14' : '#FFFFFF';
  const propPhase = p.propPhase || 0;

  // ========== COLLAPSED FLAT ELIMINATION POSE (fallStage === 3) ==========
  if (p.fallStage === 3) {
    // Optional crimson puddle directly beneath body
    if (p.prop === 'puddle') {
      rect(1, 13, 14, 2, '#7F1D1D', true);
      rect(2, 12, 11, 2, '#991B1B', true);
      px(3, 14, '#450A0A', true);
      px(12, 14, '#450A0A', true);
      px(5, 13, '#DC2626', true);
    }

    // Horizontal collapsed character across rows 9..13, cols 2..13
    // Shoes on left
    rect(1, 10, 2, 2, shoeCol);
    rect(1, 12, 2, 2, shoeDark);
    // Legs
    rect(3, 10, 2, 3, bodyCol);
    rect(3, 12, 2, 1, bodyDark);
    // Torso horizontal
    rect(5, 9, 4, 4, bodyCol);
    rect(5, 9, 4, 1, bodyLight);
    rect(5, 12, 4, 1, bodyDark);
    rect(6, 10, 2, 2, stripeCol);
    // Flung arm
    rect(6, 13, 2, 1, bodyCol);
    px(8, 13, skinCol);
    // Head on right side
    rect(9, 9, 4, 4, config.mask !== null ? '#FF2D7A' : skinCol);
    if (config.mask !== null) {
      rect(10, 10, 2, 2, '#141821');
      px(10, 10, '#FFFFFF');
    } else {
      px(10, 10, '#0B0E14'); // X/closed eyes
      px(12, 10, '#0B0E14');
      px(11, 11, skinDark);
      // Hair cap on right side
      rect(12, 9, 2, 4, hairCol);
      px(12, 9, hairLight);
    }
    // Optional skull popping directly ON collapsed body
    if (p.prop === 'skull') {
      const sy = propPhase % 2 === 0 ? 5 : 4;
      rect(5, sy, 5, 4, '#FFFFFF');
      rect(6, sy + 4, 3, 1, '#E2E8F0');
      px(6, sy + 1, '#0B0E14');
      px(8, sy + 1, '#0B0E14');
      px(7, sy + 2, '#CBD5E1');
      px(6, sy + 4, '#0B0E14');
      px(8, sy + 4, '#0B0E14');
      if (propPhase % 2 === 1) {
        px(4, sy + 1, '#FF2D7A', true);
        px(10, sy + 1, '#FF2D7A', true);
      }
    }
    applySilhouetteOutline(grid, outlineIgnore);
    return collectCells(grid);
  }

  // ========== MID-FALL ELIMINATION POSE (fallStage === 2) ==========
  if (p.fallStage === 2) {
    // Low sideways tumbling body
    rect(2, 11, 3, 2, shoeCol);
    rect(4, 10, 3, 3, bodyCol);
    rect(6, 8, 5, 4, bodyCol);
    rect(6, 8, 5, 1, bodyLight);
    rect(6, 11, 5, 1, bodyDark);
    rect(7, 9, 2, 2, stripeCol);
    // Splayed arms
    rect(4, 6, 2, 3, bodyCol);
    px(4, 5, skinCol);
    rect(11, 10, 2, 2, bodyCol);
    px(13, 11, skinCol);
    // Head tilted low right
    rect(9, 6, 5, 4, config.mask !== null ? '#FF2D7A' : skinCol);
    if (config.mask !== null) {
      rect(10, 7, 3, 2, '#141821');
      px(11, 7, '#FFFFFF');
    } else {
      rect(10, 5, 4, 1, hairCol);
      px(10, 7, '#0B0E14');
      px(12, 8, '#0B0E14');
    }
    if (p.prop === 'skull') {
      rect(6, 3, 4, 3, '#FFFFFF');
      px(7, 4, '#0B0E14');
      px(9, 4, '#0B0E14');
    }
    applySilhouetteOutline(grid, outlineIgnore);
    return collectCells(grid);
  }

  // ========== STANDARD & ARTICULATED STANDING/EMOTE/WALK POSES ==========
  const tDx = Math.max(-1, Math.min(1, Math.round(p.torsoDx || 0)));
  const tDy = Math.max(-2, Math.min(2, Math.round(p.torsoDy || 0)));
  const hDx = tDx + Math.max(-1, Math.min(1, Math.round(p.headDx || 0)));
  const hDy = tDy + Math.max(-1, Math.min(2, Math.round(p.headDy || 0)));

  const headX = 5 + hDx;
  const headY = Math.max(1, Math.min(5, 2 + hDy));
  const torsoX = 5 + tDx;
  const torsoY = Math.max(4, Math.min(8, 6 + tDy));
  const legY = Math.min(12, torsoY + 5);

  // Crate underneath when sitting
  if (p.prop === 'crate') {
    rect(4 + tDx, 13, 8, 2, '#7C5819');
    rect(4 + tDx, 12, 8, 1, '#D4A24C');
    px(5 + tDx, 14, '#5C3F0E');
    px(10 + tDx, 14, '#5C3F0E');
  }

  // ---------- 1. BACKPACK (behind shoulders) ----------
  if (config.accessory === 'backpack' && !isBack) {
    rect(torsoX - 1, torsoY + 1, 1, 3, '#B4842E');
    px(torsoX - 1, torsoY + 1, '#D4A24C');
    rect(torsoX + 6, torsoY + 1, 1, 3, '#B4842E');
    px(torsoX + 6, torsoY + 1, '#D4A24C');
  }

  // ---------- 2. LEGS (2x2 each) & SHOES (2x2 each) ----------
  const legs = p.legs || 'stand';
  const drawLeg = (lx, ly, h, darker = false, shoeH = 2, shoeDx = 0) => {
    const col = darker ? bodyDark : bodyCol;
    rect(lx, ly, 2, h, col);
    if (!darker) px(lx + 1, ly, bodyDark);
    const sy = Math.min(GRID_SIZE - 2, ly + h);
    rect(lx + shoeDx, sy, 2, shoeH, darker ? shoeDark : shoeCol);
    px(lx + shoeDx + 1, Math.min(GRID_SIZE - 1, sy + shoeH - 1), shoeDark);
  };

  if (legs === 'walk_l') {
    if (sideView) {
      const dir = facing === 'left' ? -1 : 1;
      drawLeg(torsoX + 2 + dir * 2, legY, 2, false, 2, 0);
      drawLeg(torsoX + 2 - dir * 2, legY - 1, 2, true, 2, 0);
    } else {
      drawLeg(torsoX, legY, 2, false, 2, 0);
      drawLeg(torsoX + 4, legY - 1, 2, true, 2, 0);
    }
  } else if (legs === 'walk_r') {
    if (sideView) {
      const dir = facing === 'left' ? -1 : 1;
      drawLeg(torsoX + 2 - dir * 2, legY - 1, 2, true, 2, 0);
      drawLeg(torsoX + 2 + dir * 2, legY, 2, false, 2, 0);
    } else {
      drawLeg(torsoX, legY - 1, 2, true, 2, 0);
      drawLeg(torsoX + 4, legY, 2, false, 2, 0);
    }
  } else if (legs === 'jump') {
    rect(torsoX - 1, legY - 1, 2, 2, bodyCol);
    rect(torsoX - 1, legY + 1, 2, 1, shoeCol);
    rect(torsoX + 5, legY - 1, 2, 2, bodyCol);
    rect(torsoX + 5, legY + 1, 2, 1, shoeCol);
  } else if (legs === 'wide') {
    drawLeg(torsoX - 1, legY, 2, false, 2, 0);
    drawLeg(torsoX + 5, legY, 2, false, 2, 0);
  } else if (legs === 'tap_l') {
    drawLeg(torsoX, legY - 1, 2, false, 2, 0);
    drawLeg(torsoX + 4, legY, 2, true, 2, 0);
  } else if (legs === 'tap_r') {
    drawLeg(torsoX, legY, 2, true, 2, 0);
    drawLeg(torsoX + 4, legY - 1, 2, false, 2, 0);
  } else if (legs === 'dance_l') {
    drawLeg(torsoX - 1, legY - 1, 2, false, 2, -1);
    drawLeg(torsoX + 4, legY, 2, true, 2, 0);
  } else if (legs === 'dance_r') {
    drawLeg(torsoX, legY, 2, true, 2, 0);
    drawLeg(torsoX + 5, legY - 1, 2, false, 2, 1);
  } else if (legs === 'sit') {
    rect(torsoX, legY - 1, 2, 2, bodyCol);
    rect(torsoX, legY + 1, 2, 1, shoeCol);
    rect(torsoX + 4, legY - 1, 2, 2, bodyCol);
    rect(torsoX + 4, legY + 1, 2, 1, shoeCol);
  } else {
    // Neutral standing — grounded at rows 11..14 (shoes 13..14, outline 15)
    drawLeg(torsoX, legY, 2, false, 2, 0);
    drawLeg(torsoX + 4, legY, 2, false, 2, 0);
  }

  // ---------- 3. TORSO (6x5 tracksuit body + shading + jacket) ----------
  rect(torsoX, torsoY, 6, 5, bodyCol);
  rect(torsoX, torsoY, 6, 1, bodyLight); // shoulder highlight
  rect(torsoX + 5, torsoY + 1, 1, 4, bodyDark); // right-side shading column
  rect(torsoX, torsoY + 4, 6, 1, bodyDark); // waist hem
  if (!isBack) {
    px(torsoX + 2, torsoY, stripeCol);
    px(torsoX + 3, torsoY, stripeCol);
    px(torsoX + 2, torsoY + 1, stripeCol);
  } else {
    // Subtle center back seam
    rect(torsoX + 2, torsoY + 1, 1, 3, bodyDark);
  }

  // Jacket overlay
  if (config.jacket === 'vest') {
    rect(torsoX, torsoY, 2, 4, '#1E293B');
    rect(torsoX + 4, torsoY, 2, 4, '#1E293B');
    px(torsoX + 1, torsoY + 1, '#64748B');
    px(torsoX + 4, torsoY + 1, '#64748B');
  } else if (config.jacket === 'hoodie') {
    rect(torsoX, torsoY, 6, 1, '#334155');
    rect(torsoX, torsoY + 1, 1, 3, '#334155');
    rect(torsoX + 5, torsoY + 1, 1, 3, '#1E293B');
    px(torsoX + 1, torsoY + 2, '#E2E8F0');
    px(torsoX + 4, torsoY + 2, '#E2E8F0');
  } else if (config.jacket === 'bomber') {
    rect(torsoX, torsoY, 6, 1, '#7F1D1D');
    rect(torsoX, torsoY + 1, 1, 3, '#991B1B');
    rect(torsoX + 5, torsoY + 1, 1, 3, '#7F1D1D');
    rect(torsoX, torsoY + 4, 6, 1, '#FFB800');
  } else if (config.jacket === 'gold_trim') {
    rect(torsoX, torsoY, 6, 1, '#FFB800');
    px(torsoX, torsoY + 1, '#FFF3A1');
    px(torsoX + 5, torsoY + 1, '#B45309');
    rect(torsoX, torsoY + 4, 6, 1, '#FFB800');
  }

  if (config.accessory === 'backpack' && isBack) {
    rect(torsoX, torsoY, 6, 4, '#B4842E');
    rect(torsoX, torsoY, 6, 1, '#D4A24C');
    rect(torsoX + 1, torsoY + 2, 4, 2, '#7C5819');
    px(torsoX + 2, torsoY + 1, '#D4A24C');
    px(torsoX + 3, torsoY + 1, '#D4A24C');
  }

  // ---------- 4. ARMS (2x3 sleeve + hand pixel on each side) ----------
  const drawArm = (side, mode) => {
    const isL = side === 'left';
    const sx = isL ? torsoX - 2 : torsoX + 6;
    const ox = isL ? -1 : 1; // outward direction
    const sleeve = (c, r, w = 2, h = 1, col = bodyCol) => rect(c, r, w, h, col);
    const hand = (c, r, w = 2, h = 1) => rect(c, r, w, h, skinCol);

    switch (mode) {
      case 'fwd': {
        sleeve(sx, torsoY - 1, 2, 3, bodyLight);
        rect(isL ? sx : sx + 1, torsoY - 1, 1, 3, stripeCol);
        hand(sx, torsoY + 2, 2, 1);
        break;
      }
      case 'back': {
        sleeve(sx, torsoY + 1, 2, 3, bodyDark);
        rect(isL ? sx : sx + 1, torsoY + 1, 1, 3, stripeCol);
        rect(sx, torsoY + 4, 2, 1, skinDark);
        break;
      }
      case 'out': {
        sleeve(isL ? torsoX - 3 : torsoX + 6, torsoY, 3, 2, bodyCol);
        px(isL ? torsoX - 2 : torsoX + 7, torsoY, stripeCol);
        rect(isL ? torsoX - 4 : torsoX + 9, torsoY, 1, 2, skinCol);
        break;
      }
      case 'up': {
        sleeve(sx, torsoY - 3, 2, 4, bodyCol);
        rect(isL ? sx : sx + 1, torsoY - 3, 1, 4, stripeCol);
        hand(sx, torsoY - 4, 2, 1);
        break;
      }
      case 'wave_hi': {
        sleeve(sx, torsoY - 3, 2, 4, bodyLight);
        rect(isL ? sx : sx + 1, torsoY - 3, 1, 4, stripeCol);
        rect(sx + (isL ? -1 : 0), torsoY - 4, 2, 2, skinCol);
        break;
      }
      case 'wave_lo': {
        sleeve(isL ? torsoX - 3 : torsoX + 6, torsoY - 1, 3, 2, bodyCol);
        rect(isL ? torsoX - 3 : torsoX + 8, torsoY - 3, 2, 2, skinCol);
        break;
      }
      case 'flex': {
        const bx = isL ? torsoX - 3 : torsoX + 6;
        sleeve(bx, torsoY, 3, 2, bodyCol);
        sleeve(isL ? bx : bx + 1, torsoY - 2, 2, 2, bodyLight);
        rect(isL ? bx : bx + 1, torsoY - 3, 2, 1, skinCol);
        break;
      }
      case 'hips': {
        sleeve(sx, torsoY, 2, 2, bodyCol);
        px(sx + (isL ? 1 : 0), torsoY + 2, bodyDark);
        px(sx + (isL ? 1 : 0), torsoY + 2, skinCol);
        break;
      }
      case 'point': {
        const ax = isL ? torsoX - 4 : torsoX + 6;
        sleeve(isL ? torsoX - 2 : torsoX + 6, torsoY + 1, 2, 2, bodyCol);
        rect(ax, torsoY + 1, 4, 1, skinCol);
        px(isL ? ax : ax + 3, torsoY + 1, skinShine);
        break;
      }
      case 'thumb': {
        sleeve(sx, torsoY - 1, 2, 3, bodyCol);
        rect(sx, torsoY - 2, 2, 2, skinCol);
        px(sx + (isL ? 1 : 0), torsoY - 3, skinShine); // raised thumb pixel!
        break;
      }
      case 'clap_out': {
        sleeve(sx, torsoY + 1, 2, 2, bodyCol);
        rect(sx + (isL ? -1 : 1), torsoY, 2, 2, skinCol);
        break;
      }
      case 'clap_in': {
        sleeve(isL ? torsoX - 1 : torsoX + 5, torsoY + 1, 2, 2, bodyCol);
        rect(torsoX + 2, torsoY + 1, 2, 2, skinCol);
        break;
      }
      case 'chest': {
        sleeve(isL ? torsoX - 1 : torsoX + 5, torsoY + 1, 2, 2, bodyCol);
        rect(isL ? torsoX + 1 : torsoX + 3, torsoY + 1, 2, 2, skinCol);
        break;
      }
      case 'salute': {
        sleeve(sx, torsoY - 2, 2, 3, bodyCol);
        rect(isL ? headX - 1 : headX + 4, headY, 3, 1, skinCol);
        break;
      }
      case 'mouth': {
        sleeve(sx, torsoY - 1, 2, 3, bodyCol);
        rect(isL ? headX : headX + 3, headY + 2, 2, 1, skinCol);
        break;
      }
      case 'face': {
        sleeve(sx, torsoY - 2, 2, 3, bodyCol);
        rect(headX + 2, headY + 1, 3, 2, skinCol);
        break;
      }
      default: {
        // 'down' standard 2x3 arm + hand
        sleeve(sx, torsoY, 2, 3, bodyCol);
        rect(isL ? sx : sx + 1, torsoY, 1, 3, stripeCol);
        px(sx + ox * 0 + (isL ? 1 : 0), torsoY + 2, bodyDark);
        hand(sx, torsoY + 3, 2, 1);
        px(isL ? sx : sx + 1, torsoY + 3, skinDark);
        break;
      }
    }
  };

  drawArm('left', p.leftArm || 'down');
  drawArm('right', p.rightArm || 'down');

  // ---------- 5. HEAD (6x5 face + row 1 hair = 6x6 head) ----------
  rect(headX, headY, 6, 4, skinCol);
  rect(headX, headY + 3, 6, 1, skinDark); // chin shade
  px(headX + 5, headY + 1, skinDark);
  px(headX + 5, headY + 2, skinDark);

  // Eyes (row headY + 1)
  if (!isBack && config.mask === null) {
    const leftEye = Math.max(headX, Math.min(headX + 4, headX + 1 + eyeShiftX));
    const rightEye = Math.max(headX + 1, Math.min(headX + 5, headX + 4 + eyeShiftX));
    const eyeRow = headY + 1;
    if (p.eyes === 'x') {
      px(leftEye, eyeRow, '#0B0E14');
      px(rightEye, eyeRow, '#0B0E14');
      px(leftEye, eyeRow + 1, '#FF2D7A');
      px(rightEye, eyeRow + 1, '#FF2D7A');
    } else if (p.eyes === 'happy') {
      px(leftEye, eyeRow, '#0B0E14');
      px(rightEye, eyeRow, '#0B0E14');
      px(Math.max(headX, leftEye - 1), eyeRow + 1, '#FF8FB8');
      px(Math.min(headX + 5, rightEye + 1), eyeRow + 1, '#FF8FB8');
    } else if (isBlink) {
      px(leftEye, eyeRow, skinDark);
      px(rightEye, eyeRow, skinDark);
    } else {
      px(leftEye, eyeRow, '#0B0E14');
      px(rightEye, eyeRow, '#0B0E14');
    }
  }

  // Hair styles (with highlight pixel!)
  const hr = headY - 1;
  switch (config.hairStyle) {
    case 'none':
      break;
    case 'bald':
      rect(headX + 1, hr, 4, 1, skinCol);
      px(headX + 1, hr, skinShine);
      px(headX + 2, hr, skinShine);
      break;
    case 'short':
      rect(headX, hr, 6, 1, hairCol);
      rect(headX + 1, hr - 1, 4, 1, hairCol);
      px(headX + 1, hr - 1, hairLight); // highlight
      px(headX, headY, hairCol);
      px(headX + 5, headY, hairDark);
      if (isBack) {
        rect(headX, headY, 6, 3, hairCol);
        rect(headX, headY + 2, 6, 1, hairDark);
      }
      break;
    case 'long':
      rect(headX - 1, hr, 8, 1, hairCol);
      rect(headX, hr - 1, 6, 1, hairCol);
      px(headX + 1, hr - 1, hairLight);
      px(headX + 2, hr - 1, hairLight);
      rect(headX - 1, headY, 1, 4, hairCol);
      rect(headX + 6, headY, 1, 4, hairDark);
      px(headX, headY, hairCol);
      px(headX + 5, headY, hairDark);
      if (isBack) {
        rect(headX - 1, headY, 8, 5, hairCol);
        rect(headX, headY + 4, 6, 1, hairDark);
      }
      break;
    case 'spiky':
      rect(headX - 1, hr, 8, 1, hairCol);
      px(headX, hr - 1, hairCol);
      px(headX + 2, hr - 1, hairLight);
      px(headX + 4, hr - 1, hairCol);
      px(headX + 5, hr - 1, hairDark);
      px(headX, headY, hairCol);
      px(headX + 5, headY, hairDark);
      if (isBack) {
        rect(headX, headY, 6, 3, hairCol);
        rect(headX + 1, headY + 2, 4, 1, hairDark);
      }
      break;
    case 'afro':
      rect(headX, hr - 1, 6, 1, hairCol);
      rect(headX - 1, hr, 8, 1, hairCol);
      rect(headX - 1, headY, 1, 2, hairCol);
      rect(headX + 6, headY, 1, 2, hairDark);
      px(headX + 1, hr - 1, hairLight);
      px(headX + 2, hr - 1, hairLight);
      px(headX + 5, hr, hairDark);
      if (isBack) {
        rect(headX - 1, headY, 8, 3, hairCol);
        rect(headX - 1, headY + 2, 8, 1, hairDark);
      }
      break;
  }

  // Pink Guard mask hood (covers face)
  if (config.mask !== null) {
    rect(headX - 1, hr, 8, 5, '#FF2D7A');
    rect(headX + 6, hr, 1, 5, '#B81D58');
    if (isBack) {
      rect(headX - 1, headY + 1, 8, 1, '#141821');
    } else {
      rect(headX, headY, 6, 4, '#141821');
      const gx = headX + 1 + (facing === 'left' ? -1 : facing === 'right' ? 1 : 0);
      const pattern = MASK_GLYPHS[config.mask] || MASK_GLYPHS.circle;
      for (let r = 0; r < pattern.length; r++) {
        for (let c = 0; c < pattern[r].length; c++) {
          if (pattern[r][c] === '1') px(gx + c, headY + r, '#FFFFFF');
        }
      }
    }
  }

  // Accessories (hat, crown, glasses)
  if (config.accessory === 'hat') {
    rect(headX, hr - 1, 6, 1, '#1E293B');
    px(headX + 1, hr - 1, '#475569');
    rect(headX - 1, hr, 8, 1, '#0F172A');
    rect(headX, hr, 6, 1, '#FFB800');
  } else if (config.accessory === 'crown') {
    rect(headX, hr, 6, 1, '#FFB800');
    px(headX, hr - 1, '#FFB800');
    px(headX + 2, hr - 1, '#FFF3A1');
    px(headX + 3, hr - 1, '#FFB800');
    px(headX + 5, hr - 1, '#FFB800');
    px(headX + 2, hr, '#FF2D7A');
  } else if (config.accessory === 'glasses' && !isBack && config.mask === null) {
    rect(headX, headY + 1, 6, 1, '#0B0E14');
    px(Math.max(headX, Math.min(headX + 5, headX + 1 + eyeShiftX)), headY + 1, '#00E5FF');
    px(Math.max(headX, Math.min(headX + 5, headX + 4 + eyeShiftX)), headY + 1, '#00E5FF');
  }

  // ---------- 6. ATTACHED ON-BODY PIXEL PROPS ----------
  if (p.prop) {
    switch (p.prop) {
      case 'crown':
      case 'sparkle_crown': {
        const cy = Math.max(0, hr - 1);
        rect(headX, cy + 1, 6, 1, '#FFB800');
        px(headX, cy, '#FFB800');
        px(headX + 2, cy, propPhase % 2 === 0 ? '#FFF3A1' : '#FFFFFF');
        px(headX + 3, cy, '#FFB800');
        px(headX + 5, cy, '#FFB800');
        px(headX + 2, cy + 1, '#FF2D7A');
        if (p.prop === 'sparkle_crown') {
          px(headX - 1, cy + (propPhase % 2), '#FFF3A1', true);
          px(headX + 6, cy + ((propPhase + 1) % 2), '#00E5FF', true);
        }
        break;
      }
      case 'spark_hands': {
        const hx = torsoX + 6;
        const hy = Math.max(0, torsoY - 5);
        px(hx, hy, '#FFB800', true);
        px(hx + 2, hy + 1, '#FFFFFF', true);
        px(hx - 1, hy + 1, '#00B86B', true);
        break;
      }
      case 'gg_sign': {
        const sy = Math.max(0, torsoY - 6);
        rect(torsoX - 1, sy, 8, 3, '#00B86B');
        rect(torsoX, sy + 1, 2, 1, '#FFFFFF');
        rect(torsoX + 4, sy + 1, 2, 1, '#FFFFFF');
        px(torsoX + 1, sy, '#FFB800');
        px(torsoX + 5, sy, '#FFB800');
        break;
      }
      case 'fireworks': {
        const fy = Math.max(0, torsoY - 5);
        const colors = ['#FF2D7A', '#FFB800', '#00E5FF', '#00B86B'];
        const c1 = colors[propPhase % 4];
        const c2 = colors[(propPhase + 2) % 4];
        px(torsoX - 3, fy, c1, true);
        px(torsoX - 1, fy + 1, '#FFFFFF', true);
        px(torsoX + 8, fy, c2, true);
        px(torsoX + 6, fy + 1, '#FFFFFF', true);
        px(torsoX + 2, Math.max(0, fy - 1), '#FFB800', true);
        break;
      }
      case 'sweat': {
        const sx = headX + 6;
        const sy = headY + (propPhase % 2);
        px(sx, sy, '#00E5FF', true);
        px(sx, sy + 1, '#3F8EFF', true);
        break;
      }
      case 'tear': {
        const tx = headX + (propPhase % 2 === 0 ? 0 : 5);
        px(tx, headY + 2, '#00E5FF', true);
        px(tx, headY + 3, '#FFFFFF', true);
        break;
      }
      case 'thumb_r': {
        const tx = torsoX + 6;
        const ty = Math.max(0, torsoY - 3);
        px(tx + 1, ty, '#FFB800', true);
        px(tx + 2, ty + 1, '#FFFFFF', true);
        break;
      }
      case 'flame_r': {
        const fx = torsoX + 6;
        const fy = Math.max(0, torsoY - 6);
        px(fx, fy + 1, '#E63946', true);
        px(fx + 1, fy + 1, '#FF8C42', true);
        px(fx, fy + (propPhase % 2), '#FFB800', true);
        px(fx + 1, fy + 2, '#FFF3A1', true);
        break;
      }
      case 'heart_hands': {
        const hx = torsoX + 1;
        const hy = torsoY - 1 - (propPhase % 2);
        px(hx, hy, '#FF2D7A', true);
        px(hx + 2, hy, '#FF2D7A', true);
        rect(hx, hy + 1, 3, 1, '#FF2D7A', true);
        px(hx + 1, hy + 2, '#FF2D7A', true);
        px(hx, hy, '#FF8FB8', true);
        break;
      }
      case 'popcorn': {
        const px0 = torsoX - 1;
        const py0 = torsoY + 1;
        rect(px0, py0, 3, 3, '#E63946');
        rect(px0 + 1, py0, 1, 3, '#FFFFFF');
        px(px0, py0 - 1, '#FFF3A1');
        px(px0 + 1, py0 - 1 - (propPhase % 2), '#FFB800');
        px(px0 + 2, py0 - 1, '#FFF3A1');
        break;
      }
      case 'pompoms': {
        const c1 = propPhase % 2 === 0 ? '#00E5FF' : '#FFB800';
        const c2 = propPhase % 2 === 0 ? '#FFB800' : '#FF2D7A';
        rect(torsoX - 3, Math.max(0, torsoY - 5), 2, 2, c1);
        rect(torsoX + 7, Math.max(0, torsoY - 5), 2, 2, c2);
        px(torsoX - 2, Math.max(0, torsoY - 6), '#FFFFFF', true);
        px(torsoX + 8, Math.max(0, torsoY - 6), '#FFFFFF', true);
        break;
      }
      case 'puff': {
        const rOff = propPhase % 2;
        rect(torsoX - 3, torsoY + 1 - rOff, 2, 2, '#FFFFFF', true);
        rect(torsoX + 7, torsoY + 2 - rOff, 2, 2, '#CBD5E1', true);
        px(torsoX + 2, Math.max(0, headY - 2), '#FFFFFF', true);
        break;
      }
      case 'confetti': {
        const cols = ['#FF2D7A', '#FFB800', '#00E5FF', '#00B86B'];
        px(torsoX - 2, torsoY - 1 + (propPhase % 2), cols[0], true);
        px(torsoX + 7, torsoY - 2 + (propPhase % 2), cols[1], true);
        px(torsoX - 3, torsoY + 3, cols[2], true);
        px(torsoX + 8, torsoY + 2, cols[3], true);
        px(headX + (propPhase % 4), Math.max(0, headY - 2), cols[(propPhase + 1) % 4], true);
        break;
      }
      case 'trail_cyan': {
        const ty = torsoY + (propPhase % 3);
        px(torsoX - 3, ty, '#00E5FF', true);
        px(torsoX + 8, ty + 1, '#FFFFFF', true);
        px(torsoX - 2, 13, '#00E5FF', true);
        px(torsoX + 7, 13, '#00E5FF', true);
        break;
      }
      case 'dash_lines': {
        rect(torsoX - 4, torsoY + 1, 2, 1, '#9B4DFF', true);
        rect(torsoX - 3, torsoY + 3, 2, 1, '#00E5FF', true);
        break;
      }
      case 'handshake': {
        px(torsoX + 2, torsoY + 2, '#FFB800', true);
        px(torsoX + 3, torsoY + 2, '#FFFFFF', true);
        break;
      }
      case 'skull': {
        const sy = Math.max(0, torsoY - 4);
        rect(torsoX + 1, sy, 4, 3, '#FFFFFF');
        px(torsoX + 2, sy + 1, '#0B0E14');
        px(torsoX + 4, sy + 1, '#0B0E14');
        break;
      }
      case 'puddle': {
        rect(3, 14, 10, 2, '#7F1D1D', true);
        break;
      }
    }
  }

  // Apply crisp 1px darker silhouette outline around body & limbs (NOT a box!)
  applySilhouetteOutline(grid, outlineIgnore);

  return collectCells(grid);
}

function applySilhouetteOutline(grid, outlineIgnore) {
  const toOutline = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] !== null) continue;
      const nUp = r > 0 && grid[r - 1][c] !== null && !outlineIgnore[r - 1][c];
      const nDn = r < GRID_SIZE - 1 && grid[r + 1][c] !== null && !outlineIgnore[r + 1][c];
      const nLt = c > 0 && grid[r][c - 1] !== null && !outlineIgnore[r][c - 1];
      const nRt = c < GRID_SIZE - 1 && grid[r][c + 1] !== null && !outlineIgnore[r][c + 1];
      if (nUp || nDn || nLt || nRt) {
        toOutline.push([c, r]);
      }
    }
  }
  for (let i = 0; i < toOutline.length; i++) {
    const [c, r] = toOutline[i];
    grid[r][c] = OUTLINE_COLOR;
  }
}

function collectCells(grid) {
  const cells = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      if (grid[row][col]) {
        cells.push({ col, row, color: grid[row][col] });
      }
    }
  }
  return cells;
}

export function renderCharacter(ctx, rawConfig, x, y, scale, options = {}) {
  const config = validateCharacterConfig(rawConfig);
  const { blink = false, showNumber = true } = options;
  const pose = resolvePose(options);
  const facing = normalizeFacing(pose?.facingOverride || options.facing);
  const tDx = pose?.torsoDx || 0;
  const tDy = pose?.torsoDy || 0;
  const fallStage = pose?.fallStage || 0;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const cells = buildCharacterPixels(config, blink, facing, pose);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    ctx.fillStyle = cell.color;
    ctx.fillRect(
      Math.round(x + cell.col * scale),
      Math.round(y + cell.row * scale),
      Math.ceil(scale),
      Math.ceil(scale)
    );
  }

  // Burned-in crisp 3x5 torso/back jersey number plate with 1px border & corner pips
  const hideBackNumber = facing === 'up' && config.accessory === 'backpack';
  const allowNumber = showNumber && !hideBackNumber && fallStage < 2 && pose?.showNumber !== false;
  if (allowNumber) {
    const label = formatPlayerNumber(config.number, config.numberCode);
    const isThreeChar = label.length >= 3;
    const plateStyle = config.plateStyle || 'plain';
    const meta = getPlateStyleMeta(plateStyle);
    const lightSuit = isLightColor(config.bodyColor);
    const patchBg = plateStyle === 'plain' ? (lightSuit ? '#0B0E14' : '#FFFFFF') : meta.bg;
    const inkColor = plateStyle === 'plain' ? (lightSuit ? '#FFFFFF' : '#0B0E14') : meta.ink;
    const borderCol =
      plateStyle === 'plain'
        ? (lightSuit ? '#334155' : '#0B0E14')
        : meta.border || '#0B0E14';
    const sub = scale / 2;

    const torsoX = 5 + Math.max(-1, Math.min(1, Math.round(tDx)));
    const torsoY = Math.max(4, Math.min(8, 6 + Math.max(-2, Math.min(2, Math.round(tDy)))));
    const sideShift = facing === 'left' ? -0.5 : facing === 'right' ? 0.5 : 0;

    const patchX = Math.round(x + (torsoX - 0.5 + sideShift) * scale);
    const patchY = Math.round(y + (torsoY + 0.75) * scale);
    const patchW = Math.round(7 * scale);
    const patchH = Math.round(3.5 * scale);
    const bw = Math.max(1, Math.round(sub * 0.75));

    // Base plate fill
    ctx.fillStyle = patchBg;
    ctx.fillRect(patchX, patchY, patchW, patchH);

    // 1px plate border
    ctx.fillStyle = borderCol;
    ctx.fillRect(patchX, patchY, patchW, bw);
    ctx.fillRect(patchX, patchY + patchH - bw, patchW, bw);
    ctx.fillRect(patchX, patchY, bw, patchH);
    ctx.fillRect(patchX + patchW - bw, patchY, bw, patchH);

    // Corner pips
    const pipCol =
      plateStyle === 'gold'
        ? '#FFF3A1'
        : plateStyle === 'neon'
        ? '#00E5FF'
        : plateStyle === 'mythic'
        ? '#FF2D7A'
        : plateStyle === 'striped'
        ? meta.stripe || '#00B86B'
        : inkColor;
    ctx.fillStyle = pipCol;
    ctx.fillRect(patchX, patchY, bw, bw);
    ctx.fillRect(patchX + patchW - bw, patchY, bw, bw);
    ctx.fillRect(patchX, patchY + patchH - bw, bw, bw);
    ctx.fillRect(patchX + patchW - bw, patchY + patchH - bw, bw, bw);

    // Plate style accents
    if (plateStyle === 'striped') {
      ctx.fillStyle = meta.stripe || '#00B86B';
      const sw = Math.max(1, Math.round(sub));
      ctx.fillRect(patchX + bw, patchY + bw, sw, patchH - bw * 2);
      ctx.fillRect(patchX + patchW - bw - sw, patchY + bw, sw, patchH - bw * 2);
    } else if (plateStyle === 'mythic') {
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(patchX, patchY, Math.ceil(patchW / 2), bw);
      ctx.fillStyle = '#00E5FF';
      ctx.fillRect(patchX + Math.floor(patchW / 2), patchY + patchH - bw, Math.ceil(patchW / 2), bw);
    }

    const glyphSub = isThreeChar ? sub * 0.72 : sub;
    const glyphW = 3 * glyphSub;
    const gap = (isThreeChar ? 0.65 : 1) * glyphSub;
    const totalW = glyphW * label.length + gap * (label.length - 1);
    const totalH = 5 * glyphSub;
    const startX = patchX + Math.round((patchW - totalW) / 2);
    const startY = patchY + Math.round((patchH - totalH) / 2);

    ctx.fillStyle = inkColor;
    for (let d = 0; d < label.length; d++) {
      const pattern = DIGIT_GLYPHS[label[d]] || DIGIT_GLYPHS['0'];
      const ox = startX + d * (glyphW + gap);
      for (let r = 0; r < pattern.length; r++) {
        for (let c = 0; c < pattern[r].length; c++) {
          if (pattern[r][c] === '1') {
            ctx.fillRect(
              Math.round(ox + c * glyphSub),
              Math.round(startY + r * glyphSub),
              Math.max(1, Math.ceil(glyphSub)),
              Math.max(1, Math.ceil(glyphSub))
            );
          }
        }
      }
    }
  }

  ctx.restore();
}

const spriteCache = new Map();
let fastConfigSpriteCache = new WeakMap();
let scaledSpriteCache = new WeakMap();
let scaledPoseCache = new WeakMap();
let activeScaledSize = 0;
let activePoseScaledSize = 0;
let nextSpriteGroupId = 1;

export function getSpriteCacheKey(rawConfig, rawFacing = 'down', blink = false, pose = null) {
  const c = validateCharacterConfig(rawConfig);
  const facing = normalizeFacing(pose?.facingOverride || rawFacing);
  return JSON.stringify([
    GRID_SIZE,
    c.bodyColor,
    c.skinTone,
    c.hairStyle,
    c.hairColor,
    c.number,
    c.numberCode || '',
    c.plateStyle || 'plain',
    c.shoes,
    c.mask,
    c.accessory,
    c.jacket || 'none',
    facing,
    blink ? 1 : 0,
    getPoseCacheKey(pose),
  ]);
}

export function bakeCharacterSprite(rawConfig, rawFacing = 'down', blink = false, pose = null) {
  if (typeof document === 'undefined') return null;
  const facing = normalizeFacing(pose?.facingOverride || rawFacing);

  if (!blink && !pose && rawConfig && typeof rawConfig === 'object') {
    const quick = fastConfigSpriteCache.get(rawConfig);
    if (quick?.[facing]) return quick[facing];
  }

  const key = getSpriteCacheKey(rawConfig, facing, blink, pose);
  let canvas = spriteCache.get(key);

  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = GRID_SIZE * BAKE_SUBPIXEL;
    canvas.height = GRID_SIZE * BAKE_SUBPIXEL;
    canvas._spriteGroupId = nextSpriteGroupId++;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      renderCharacter(ctx, rawConfig, 0, 0, BAKE_SUBPIXEL, {
        facing,
        blink,
        showNumber: true,
        pose,
      });
    }
    spriteCache.set(key, canvas);
  }

  if (!blink && !pose && rawConfig && typeof rawConfig === 'object') {
    let quick = fastConfigSpriteCache.get(rawConfig);
    if (!quick) {
      quick = {};
      fastConfigSpriteCache.set(rawConfig, quick);
    }
    quick[facing] = canvas;
  }

  return canvas;
}

/**
 * Pre-bakes all 16 walk cycle frames (4 frames x 4 facings) for a character config.
 */
export function bakeWalkCycle(rawConfig) {
  if (typeof document === 'undefined') return null;
  const map = {};
  for (let d = 0; d < FACING_DIRECTIONS.length; d++) {
    const dir = FACING_DIRECTIONS[d];
    map[dir] = WALK_POSES.map((wp) => bakeCharacterSprite(rawConfig, dir, false, wp));
  }
  return map;
}

export function getScaledCharacterSprite(
  config,
  rawFacing = 'down',
  targetSize = GRID_SIZE * BAKE_SUBPIXEL,
  pose = null,
  blink = false
) {
  if (typeof document === 'undefined') return null;
  const facing = normalizeFacing(pose?.facingOverride || rawFacing);
  const size = Math.max(GRID_SIZE, Math.round(targetSize));

  if (size === GRID_SIZE * BAKE_SUBPIXEL) {
    return bakeCharacterSprite(config, facing, blink, pose);
  }

  if (!pose && !blink) {
    if (size !== activeScaledSize) {
      activeScaledSize = size;
      scaledSpriteCache = new WeakMap();
    }
    let entry = scaledSpriteCache.get(config);
    if (entry?.[facing]) return entry[facing];

    const base = bakeCharacterSprite(config, facing, false, null);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas._spriteGroupId = base._spriteGroupId;
    const sctx = canvas.getContext('2d');
    if (sctx) {
      sctx.imageSmoothingEnabled = false;
      sctx.drawImage(base, 0, 0, size, size);
    }
    if (!entry) {
      entry = {};
      scaledSpriteCache.set(config, entry);
    }
    entry[facing] = canvas;
    return canvas;
  }

  // Scaled pose / blink cache
  if (size !== activePoseScaledSize) {
    activePoseScaledSize = size;
    scaledPoseCache = new WeakMap();
  }
  const pKey = `${facing}_${blink ? 1 : 0}_${getPoseCacheKey(pose)}`;
  let entry = scaledPoseCache.get(config);
  if (entry?.[pKey]) return entry[pKey];

  const base = bakeCharacterSprite(config, facing, blink, pose);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas._spriteGroupId = base._spriteGroupId;
  const sctx = canvas.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(base, 0, 0, size, size);
  }
  if (!entry) {
    entry = {};
    scaledPoseCache.set(config, entry);
  }
  entry[pKey] = canvas;
  return canvas;
}

export function getScaledWalkSprite(config, facing = 'down', walkFrame = 0, targetSize = GRID_SIZE * BAKE_SUBPIXEL) {
  const wf = ((Math.floor(walkFrame) % 4) + 4) % 4;
  if (wf === 0) {
    return getScaledCharacterSprite(config, facing, targetSize, WALK_POSES[0], false);
  }
  return getScaledCharacterSprite(config, facing, targetSize, WALK_POSES[wf], false);
}

export function getScaledIdleSprite(config, facing = 'down', idleFrame = 0, blink = false, targetSize = GRID_SIZE * BAKE_SUBPIXEL) {
  const idf = ((Math.floor(idleFrame) % 2) + 2) % 2;
  return getScaledCharacterSprite(config, facing, targetSize, IDLE_POSES[idf], blink);
}

export function getScaledFallSprite(config, facing = 'down', fallStage = 1, targetSize = GRID_SIZE * BAKE_SUBPIXEL) {
  const idx = Math.max(0, Math.min(2, Math.floor(fallStage) - 1));
  return getScaledCharacterSprite(config, facing, targetSize, FALL_POSES[idx], false);
}

export function renderCharacterFast(
  ctx,
  config,
  x,
  y,
  scale,
  facing = 'down',
  blink = false,
  pose = null
) {
  const sprite = bakeCharacterSprite(config, facing, blink, pose);
  const size = Math.round(GRID_SIZE * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, Math.round(x), Math.round(y), size, size);
}

export function getSpriteCacheSize() {
  return spriteCache.size;
}

export function clearSpriteCache() {
  spriteCache.clear();
  fastConfigSpriteCache = new WeakMap();
  scaledSpriteCache = new WeakMap();
  scaledPoseCache = new WeakMap();
  activeScaledSize = 0;
  activePoseScaledSize = 0;
}

export function exportCharacterPng(config, scale = DEFAULT_SCALE) {
  if (typeof document === 'undefined') return false;
  const safe = validateCharacterConfig(config);
  const size = GRID_SIZE * scale;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.clearRect(0, 0, size, size);
  renderCharacter(ctx, safe, 0, 0, scale, { blink: false, showNumber: true, facing: 'down' });

  const link = document.createElement('a');
  link.download = `pixel-squid-${formatPlayerNumber(safe.number, safe.numberCode)}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

/* =====================================================================
   32x32 DOLL BOSS SPRITE CACHE ("green" | "transition" | "red")
   ===================================================================== */
const dollCache = new Map();

export function getDollSprite(state = 'green') {
  if (typeof document === 'undefined') return null;
  if (dollCache.has(state)) return dollCache.get(state);

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const px = (x, y, w, h, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };
    ctx.clearRect(0, 0, 32, 32);
    ctx.imageSmoothingEnabled = false;

    px(8, 29, 16, 2, 'rgba(0, 0, 0, 0.45)');
    px(10, 28, 4, 2, '#111827');
    px(18, 28, 4, 2, '#111827');
    px(11, 25, 3, 3, '#FFFFFF');
    px(18, 25, 3, 3, '#FFFFFF');
    px(11, 23, 3, 2, '#F5C6A0');
    px(18, 23, 3, 2, '#F5C6A0');

    px(9, 16, 14, 7, '#FF8C42');
    px(7, 20, 18, 3, '#FF8C42');
    px(11, 19, 1, 4, '#C2410C');
    px(16, 19, 1, 4, '#C2410C');
    px(20, 19, 1, 4, '#C2410C');
    px(7, 22, 18, 1, '#9A3412');

    px(10, 13, 12, 4, '#FFD700');
    px(7, 14, 3, 5, '#FFB800');
    px(22, 14, 3, 5, '#FFB800');
    px(11, 13, 2, 4, '#FF8C42');
    px(19, 13, 2, 4, '#FF8C42');
    px(7, 19, 2, 2, '#F5C6A0');
    px(23, 19, 2, 2, '#F5C6A0');

    px(4, 7, 4, 7, '#0B0E14');
    px(24, 7, 4, 7, '#0B0E14');
    px(3, 10, 4, 5, '#111827');
    px(25, 10, 4, 5, '#111827');
    px(6, 7, 2, 2, '#FF2D7A');
    px(24, 7, 2, 2, '#FF2D7A');

    px(9, 3, 14, 9, '#0B0E14');
    px(10, 2, 12, 2, '#0B0E14');

    if (state === 'green') {
      px(11, 4, 10, 2, '#1F2937');
      px(10, 11, 12, 1, '#1E293B');
      px(13, 12, 6, 1, '#F5C6A0');
      px(15, 14, 2, 1, '#00B86B');
    } else if (state === 'transition') {
      px(13, 6, 9, 6, '#F5C6A0');
      px(10, 3, 12, 3, '#0B0E14');
      px(9, 5, 5, 7, '#0B0E14');
      px(18, 8, 2, 1, '#0B0E14');
      px(15, 14, 2, 1, '#FFB800');
    } else {
      px(10, 6, 12, 6, '#F5C6A0');
      px(10, 3, 12, 3, '#0B0E14');
      px(12, 4, 8, 1, '#334155');
      px(11, 9, 2, 1, '#FF8FB8');
      px(19, 9, 2, 1, '#FF8FB8');
      px(12, 7, 3, 2, '#0B0E14');
      px(17, 7, 3, 2, '#0B0E14');
      px(12, 7, 2, 2, '#E63946');
      px(18, 7, 2, 2, '#E63946');
      px(13, 7, 1, 1, '#FFFFFF');
      px(18, 7, 1, 1, '#FFFFFF');
      px(15, 10, 2, 1, '#FF2D7A');
    }
  }

  dollCache.set(state, canvas);
  return canvas;
}

if (typeof window !== 'undefined') {
  window.CharacterEngine = {
    GRID_SIZE,
    bakeCharacterSprite,
    bakeWalkCycle,
    getScaledCharacterSprite,
    getScaledWalkSprite,
    getScaledIdleSprite,
    getScaledFallSprite,
    renderCharacter,
    renderCharacterFast,
    getSpriteCacheSize,
    clearSpriteCache,
  };
}
