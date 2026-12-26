/**
 * CharacterEngine.js — 12x12 procedural pixel character renderer, sprite baker,
 * 4-direction offscreen texture cache, and 32x32 Doll sprite generator.
 * Exposes window.CharacterEngine with bakeCharacterSprite, renderCharacterFast,
 * renderCharacter, getSpriteCacheSize, and clearSpriteCache.
 */

import {
  ACCESSORY_TYPES,
  DEFAULT_CHARACTER,
  FACING_DIRECTIONS,
  HAIR_STYLES,
  MASK_TYPES,
  PALETTE,
} from '../config/palette.js';
import { getPlateStyleMeta, PLATE_STYLE_IDS } from '../data/numbers.js';

export const GRID_SIZE = 12;
export const DEFAULT_SCALE = 8; // 12 * 8 = 96x96
export const BAKE_SUBPIXEL = 2; // 24x24 baked canvas keeps 3x5 jersey digits crisp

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
  square: ['111111', '100001', '100001', '100001', '111111'],
  circle: ['011110', '100001', '100001', '100001', '011110'],
  triangle: ['001100', '010010', '010010', '100001', '111111'],
};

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

  return {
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
    trail: normalizeHex(input.trail, ALLOWED_HEX.trail, DEFAULT_CHARACTER.trail),
  };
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

export function buildCharacterPixels(rawConfig, blink = false, rawFacing = 'down') {
  const config = validateCharacterConfig(rawConfig);
  const facing = normalizeFacing(rawFacing);
  const eyeShiftX = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;

  const grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  const px = (col, row, color) => {
    if (col >= 0 && col < GRID_SIZE && row >= 0 && row < GRID_SIZE) {
      grid[row][col] = color;
    }
  };
  const rect = (col, row, w, h, color) => {
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) {
        px(c, r, color);
      }
    }
  };

  const bodyDark = shadeHex(config.bodyColor, -0.26);
  const bodyLight = shadeHex(config.bodyColor, 0.22);
  const skinDark = shadeHex(config.skinTone, -0.18);
  const skinShine = shadeHex(config.skinTone, 0.35);
  const hairDark = shadeHex(config.hairColor, -0.25);
  const hairLight = shadeHex(config.hairColor, 0.2);
  const shoeDark = shadeHex(config.shoes, -0.24);
  const stripeColor = isLightColor(config.bodyColor) ? '#0B0E14' : '#FFFFFF';

  if (config.accessory === 'backpack' && facing !== 'up') {
    rect(0, 5, 1, 4, '#B4842E');
    px(0, 5, '#D4A24C');
    px(0, 8, '#7C5819');
    rect(11, 5, 1, 4, '#B4842E');
    px(11, 5, '#D4A24C');
    px(11, 8, '#7C5819');
  }

  // Shoes (row 11)
  rect(2, 11, 3, 1, config.shoes);
  rect(7, 11, 3, 1, config.shoes);
  px(2, 11, shoeDark);
  px(9, 11, shoeDark);

  // Legs (rows 9-10)
  rect(3, 9, 2, 2, config.bodyColor);
  rect(7, 9, 2, 2, config.bodyColor);
  px(3, 9, bodyDark);
  px(8, 9, bodyDark);
  px(4, 10, bodyDark);
  px(7, 10, bodyDark);

  // Tracksuit Torso (rows 5-8)
  rect(3, 5, 6, 4, config.bodyColor);
  rect(3, 5, 6, 1, bodyLight);
  rect(3, 8, 6, 1, bodyDark);
  if (facing !== 'up') {
    px(5, 5, stripeColor);
    px(6, 5, stripeColor);
  }

  if (config.accessory === 'backpack') {
    if (facing === 'up') {
      rect(3, 5, 6, 4, '#B4842E');
      rect(3, 5, 6, 1, '#D4A24C');
      rect(4, 7, 4, 2, '#7C5819');
      px(5, 6, '#D4A24C');
      px(6, 6, '#D4A24C');
    } else {
      px(3, 5, '#D4A24C');
      px(8, 5, '#D4A24C');
      px(3, 6, '#B4842E');
      px(8, 6, '#B4842E');
    }
  }

  // Arms & hands
  rect(1, 5, 2, 3, config.bodyColor);
  rect(9, 5, 2, 3, config.bodyColor);
  rect(1, 5, 1, 3, stripeColor);
  rect(10, 5, 1, 3, stripeColor);
  px(2, 7, bodyDark);
  px(9, 7, bodyDark);
  rect(1, 8, 2, 1, config.skinTone);
  rect(9, 8, 2, 1, config.skinTone);
  px(1, 8, skinDark);
  px(10, 8, skinDark);

  // Head & eyes (eyes hidden facing up; shifted +/-1px facing left/right)
  rect(3, 2, 6, 3, config.skinTone);
  px(3, 4, skinDark);
  px(8, 4, skinDark);
  px(2, 3, skinDark);
  px(9, 3, skinDark);

  if (facing !== 'up') {
    const leftEye = 4 + eyeShiftX;
    const rightEye = 7 + eyeShiftX;
    if (blink) {
      px(leftEye, 3, skinDark);
      px(rightEye, 3, skinDark);
    } else {
      px(leftEye, 3, '#0B0E14');
      px(rightEye, 3, '#0B0E14');
    }
  }

  // Hair styles
  switch (config.hairStyle) {
    case 'none':
      break;
    case 'bald':
      rect(4, 1, 4, 1, config.skinTone);
      px(4, 1, skinShine);
      px(5, 1, skinShine);
      break;
    case 'short':
      rect(3, 1, 6, 1, config.hairColor);
      rect(4, 0, 4, 1, config.hairColor);
      px(4, 0, hairLight);
      px(3, 2, config.hairColor);
      px(8, 2, config.hairColor);
      px(8, 1, hairDark);
      if (facing === 'up') {
        rect(3, 2, 6, 2, config.hairColor);
        rect(3, 3, 6, 1, hairDark);
      }
      break;
    case 'long':
      rect(2, 1, 8, 1, config.hairColor);
      rect(3, 0, 6, 1, config.hairColor);
      px(4, 0, hairLight);
      px(5, 0, hairLight);
      rect(2, 2, 1, 3, config.hairColor);
      rect(9, 2, 1, 3, config.hairColor);
      px(2, 4, hairDark);
      px(9, 4, hairDark);
      px(3, 2, config.hairColor);
      px(8, 2, config.hairColor);
      if (facing === 'up') {
        rect(2, 2, 8, 4, config.hairColor);
        rect(3, 5, 6, 1, hairDark);
      }
      break;
    case 'spiky':
      rect(2, 1, 8, 1, config.hairColor);
      px(3, 0, config.hairColor);
      px(5, 0, hairLight);
      px(7, 0, config.hairColor);
      px(8, 0, hairDark);
      px(2, 2, hairDark);
      px(9, 2, hairDark);
      px(3, 2, config.hairColor);
      px(8, 2, config.hairColor);
      if (facing === 'up') {
        rect(3, 2, 6, 2, config.hairColor);
        rect(4, 3, 4, 1, hairDark);
      }
      break;
    case 'afro':
      rect(2, 0, 8, 1, config.hairColor);
      rect(1, 1, 10, 1, config.hairColor);
      rect(1, 2, 2, 1, config.hairColor);
      rect(9, 2, 2, 1, config.hairColor);
      px(1, 3, hairDark);
      px(10, 3, hairDark);
      px(3, 0, hairLight);
      px(4, 0, hairLight);
      px(8, 1, hairDark);
      px(9, 1, hairDark);
      if (facing === 'up') {
        rect(2, 2, 8, 2, config.hairColor);
        rect(2, 3, 8, 1, hairDark);
      }
      break;
  }

  // Pink Guard mask hood
  if (config.mask !== null) {
    rect(2, 1, 8, 1, '#FF2D7A');
    rect(2, 2, 8, 3, '#FF2D7A');
    if (facing === 'up') {
      rect(2, 3, 8, 1, '#141821');
    } else {
      rect(3, 2, 6, 3, '#141821');
      rect(3, 4, 6, 1, '#0B0E14');
    }
  }

  // Accessories
  if (config.accessory === 'hat') {
    rect(3, 0, 6, 1, '#1E293B');
    px(4, 0, '#334155');
    px(5, 0, '#334155');
    rect(2, 1, 8, 1, '#0F172A');
    rect(3, 1, 6, 1, '#FFB800');
    px(2, 1, '#334155');
    px(9, 1, '#334155');
  } else if (config.accessory === 'crown') {
    rect(3, 1, 6, 1, '#FFB800');
    px(3, 0, '#FFB800');
    px(5, 0, '#FFF3A1');
    px(6, 0, '#FFB800');
    px(8, 0, '#FFB800');
    px(5, 1, '#FF2D7A');
    px(6, 1, '#FFF3A1');
  } else if (config.accessory === 'glasses' && facing !== 'up') {
    rect(3, 3, 6, 1, '#0B0E14');
    px(Math.max(3, Math.min(8, 4 + eyeShiftX)), 3, '#00E5FF');
    px(Math.max(3, Math.min(8, 7 + eyeShiftX)), 3, '#00E5FF');
  }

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
  const facing = normalizeFacing(options.facing);
  const shiftX = facing === 'left' ? -0.5 : facing === 'right' ? 0.5 : 0;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const cells = buildCharacterPixels(config, blink, facing);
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

  // Mask emblem (△ / ○ / □)
  if (config.mask !== null && facing !== 'up') {
    const sub = scale / 2;
    const pattern = MASK_GLYPHS[config.mask];
    const startX = Math.round(x + (4.5 + shiftX) * scale);
    const startY = Math.round(y + 2.25 * scale);
    ctx.fillStyle = '#FFFFFF';
    for (let r = 0; r < pattern.length; r++) {
      for (let c = 0; c < pattern[r].length; c++) {
        if (pattern[r][c] === '1') {
          ctx.fillRect(
            Math.round(startX + c * sub),
            Math.round(startY + r * sub),
            Math.ceil(sub),
            Math.ceil(sub)
          );
        }
      }
    }
  }

  // Burned-in 3x5 torso/back jersey number with plateStyle support
  const hideBackNumber = facing === 'up' && config.accessory === 'backpack';
  if (showNumber && !hideBackNumber) {
    const label = formatPlayerNumber(config.number, config.numberCode);
    const isThreeChar = label.length >= 3;
    const plateStyle = config.plateStyle || 'plain';
    const meta = getPlateStyleMeta(plateStyle);
    const lightSuit = isLightColor(config.bodyColor);
    const patchBg = plateStyle === 'plain' ? (lightSuit ? '#0B0E14' : '#FFFFFF') : meta.bg;
    const inkColor = plateStyle === 'plain' ? (lightSuit ? '#FFFFFF' : '#0B0E14') : meta.ink;
    const sub = scale / 2;

    const patchX = Math.round(x + (isThreeChar ? 2.75 : 3.5) * scale);
    const patchY = Math.round(y + 5.75 * scale);
    const patchW = Math.round((isThreeChar ? 6.5 : 5) * scale);
    const patchH = Math.round(3 * scale);

    // Base fill
    ctx.fillStyle = patchBg;
    ctx.fillRect(patchX, patchY, patchW, patchH);

    // Style details
    if (plateStyle === 'striped') {
      ctx.fillStyle = meta.stripe || '#00B86B';
      const sw = Math.max(1, Math.round(sub));
      ctx.fillRect(patchX, patchY, sw, patchH);
      ctx.fillRect(patchX + patchW - sw, patchY, sw, patchH);
      ctx.fillRect(patchX, patchY, patchW, Math.max(1, Math.round(sub * 0.6)));
    } else if (plateStyle === 'outlined') {
      const bw = Math.max(1, Math.round(sub * 0.7));
      ctx.fillStyle = meta.border;
      ctx.fillRect(patchX, patchY, patchW, bw);
      ctx.fillRect(patchX, patchY + patchH - bw, patchW, bw);
      ctx.fillRect(patchX, patchY, bw, patchH);
      ctx.fillRect(patchX + patchW - bw, patchY, bw, patchH);
    } else if (plateStyle === 'neon') {
      const bw = Math.max(1, Math.round(sub * 0.7));
      ctx.fillStyle = '#00E5FF';
      ctx.fillRect(patchX, patchY, patchW, bw);
      ctx.fillRect(patchX, patchY, bw, patchH);
      ctx.fillStyle = '#FF2D7A';
      ctx.fillRect(patchX, patchY + patchH - bw, patchW, bw);
      ctx.fillRect(patchX + patchW - bw, patchY, bw, patchH);
    } else if (plateStyle === 'gold') {
      const bw = Math.max(1, Math.round(sub * 0.7));
      ctx.fillStyle = '#FFF3A1';
      ctx.fillRect(patchX, patchY, patchW, bw);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(patchX, patchY + patchH - bw, patchW, bw);
      ctx.fillRect(patchX + patchW - bw, patchY, bw, patchH);
    } else if (plateStyle === 'mythic') {
      const bw = Math.max(1, Math.round(sub * 0.8));
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(patchX, patchY, Math.ceil(patchW / 2), bw);
      ctx.fillStyle = '#FF2D7A';
      ctx.fillRect(patchX + Math.floor(patchW / 2), patchY, Math.ceil(patchW / 2), bw);
      ctx.fillStyle = '#9B4DFF';
      ctx.fillRect(patchX, patchY + patchH - bw, Math.ceil(patchW / 2), bw);
      ctx.fillStyle = '#00E5FF';
      ctx.fillRect(patchX + Math.floor(patchW / 2), patchY + patchH - bw, Math.ceil(patchW / 2), bw);
      ctx.fillRect(patchX, patchY, bw, patchH);
      ctx.fillStyle = '#FF2D7A';
      ctx.fillRect(patchX + patchW - bw, patchY, bw, patchH);
    }

    const glyphSub = isThreeChar ? sub * 0.78 : sub;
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
let activeScaledSize = 0;
let nextSpriteGroupId = 1;

export function getSpriteCacheKey(rawConfig, rawFacing = 'down', blink = false) {
  const c = validateCharacterConfig(rawConfig);
  const facing = normalizeFacing(rawFacing);
  return JSON.stringify([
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
    facing,
    blink ? 1 : 0,
  ]);
}

export function bakeCharacterSprite(rawConfig, rawFacing = 'down', blink = false) {
  if (typeof document === 'undefined') return null;
  const facing = normalizeFacing(rawFacing);

  if (!blink && rawConfig && typeof rawConfig === 'object') {
    const quick = fastConfigSpriteCache.get(rawConfig);
    if (quick?.[facing]) return quick[facing];
  }

  const key = getSpriteCacheKey(rawConfig, facing, blink);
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
      });
    }
    spriteCache.set(key, canvas);
  }

  if (!blink && rawConfig && typeof rawConfig === 'object') {
    let quick = fastConfigSpriteCache.get(rawConfig);
    if (!quick) {
      quick = {};
      fastConfigSpriteCache.set(rawConfig, quick);
    }
    quick[facing] = canvas;
  }

  return canvas;
}

export function getScaledCharacterSprite(
  config,
  rawFacing = 'down',
  targetSize = GRID_SIZE * BAKE_SUBPIXEL
) {
  if (typeof document === 'undefined') return null;
  const facing = normalizeFacing(rawFacing);
  const size = Math.max(GRID_SIZE, Math.round(targetSize));

  if (size === GRID_SIZE * BAKE_SUBPIXEL) {
    return bakeCharacterSprite(config, facing, false);
  }

  if (size !== activeScaledSize) {
    activeScaledSize = size;
    scaledSpriteCache = new WeakMap();
  }

  let entry = scaledSpriteCache.get(config);
  if (entry?.[facing]) return entry[facing];

  const base = bakeCharacterSprite(config, facing, false);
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

export function renderCharacterFast(
  ctx,
  config,
  x,
  y,
  scale,
  facing = 'down',
  blink = false
) {
  const sprite = bakeCharacterSprite(config, facing, blink);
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
  activeScaledSize = 0;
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
  link.download = `pixel-squid-${formatPlayerNumber(safe.number)}.png`;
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
    bakeCharacterSprite,
    getScaledCharacterSprite,
    renderCharacter,
    renderCharacterFast,
    getSpriteCacheSize,
    clearSpriteCache,
  };
}
