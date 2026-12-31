/**
 * PixelAssets.js — Dedicated, reusable pixel-art SVG asset library for PIXEL SQUID.
 * Every icon uses a strict integer viewBox="0 0 16 16" grid and every sprite uses
 * a strict integer viewBox="0 0 32 32" grid with shape-rendering="crispEdges"
 * so edges remain razor-sharp with zero anti-aliasing blur.
 *
 * Exports scalable DOM/markup components accepting { size, className } props,
 * plus raw rect data shared with the Canvas 2D renderer for zero visual drift.
 */

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rectsToSvgMarkup(rects) {
  let out = '';
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const [x, y, w, h, fill, cls, extra] = r;
    const clsAttr = cls ? ` class="${escapeAttr(cls)}"` : '';
    const opAttr = extra?.opacity != null ? ` opacity="${extra.opacity}"` : '';
    out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${clsAttr}${opAttr}/>`;
  }
  return out;
}

function buildSvg({ viewBoxSize, viewBoxW, viewBoxH, size, width, height, className = '', title = '', rects }) {
  const vbW = Math.round(Number(viewBoxW ?? viewBoxSize) || 16);
  const vbH = Math.round(Number(viewBoxH ?? viewBoxSize) || 16);
  const hPx = Math.max(8, Math.round(Number(height ?? size) || vbH));
  const wPx = Math.max(
    8,
    Math.round(Number(width ?? (vbW === vbH ? hPx : (hPx * vbW) / vbH)) || vbW)
  );
  const cls = `px-asset ${className}`.trim();
  const a11y = title
    ? `role="img" aria-label="${escapeAttr(title)}"`
    : 'aria-hidden="true"';
  return `<svg class="${escapeAttr(cls)}" width="${wPx}" height="${hPx}" viewBox="0 0 ${vbW} ${vbH}" shape-rendering="crispEdges" ${a11y} xmlns="http://www.w3.org/2000/svg">${rectsToSvgMarkup(rects)}</svg>`;
}

export function drawPixelRectsOnCanvas(ctx, rects, ox = 0, oy = 0, pixelScale = 1) {
  if (!ctx || !Array.isArray(rects)) return;
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w, h, fill, , extra] = rects[i];
    if (extra?.opacity != null) {
      ctx.save();
      ctx.globalAlpha = extra.opacity;
      ctx.fillStyle = fill;
      ctx.fillRect(ox + x * pixelScale, oy + y * pixelScale, w * pixelScale, h * pixelScale);
      ctx.restore();
    } else {
      ctx.fillStyle = fill;
      ctx.fillRect(ox + x * pixelScale, oy + y * pixelScale, w * pixelScale, h * pixelScale);
    }
  }
}

/* =========================================================================
   1. LOBBY NAVIGATION & UI ICONS (Strict 16x16 integer grid)
   ========================================================================= */

// Tracksuit Jacket (Emerald / Mint / White / Dark Outline)
export const CUSTOMIZE_ICON_RECTS = [
  // Black outline
  [4, 1, 8, 2, '#07090F'],
  [2, 3, 12, 3, '#07090F'],
  [1, 5, 14, 5, '#07090F'],
  [3, 10, 10, 5, '#07090F'],
  // Collar
  [5, 2, 6, 2, '#00B86B'],
  [6, 2, 4, 1, '#FFFFFF'],
  // Shoulders & sleeves
  [2, 4, 3, 5, '#00B86B'],
  [11, 4, 3, 5, '#00B86B'],
  [2, 4, 1, 4, '#36E299'],
  [13, 4, 1, 4, '#006E40'],
  // Sleeve cuffs
  [2, 8, 2, 1, '#FFFFFF'],
  [12, 8, 2, 1, '#FFFFFF'],
  // Torso body
  [4, 4, 8, 9, '#00B86B'],
  [4, 4, 3, 8, '#00B86B'],
  [9, 4, 3, 8, '#008C52'],
  // Center white zipper line
  [7, 4, 2, 9, '#FFFFFF'],
  [7, 6, 1, 1, '#CBD5E1'],
  [7, 9, 1, 1, '#CBD5E1'],
  // White chest stripes (tracksuit heritage)
  [4, 6, 2, 1, '#FFFFFF'],
  [10, 6, 2, 1, '#FFFFFF'],
  // Bottom waistband trim
  [4, 12, 8, 2, '#006E40'],
  [4, 13, 8, 1, '#FFFFFF'],
];

// Retro Arcade Vending / Shop Booth (Pink awning / Gold sign / Cyan glass)
export const SHOP_ICON_RECTS = [
  // Outer outline
  [2, 1, 12, 14, '#07090F'],
  [1, 3, 14, 4, '#07090F'],
  // Roof awning stripes
  [2, 2, 12, 3, '#FF2D7A'],
  [4, 2, 2, 3, '#FFE066'],
  [8, 2, 2, 3, '#FFE066'],
  [12, 2, 2, 3, '#FFE066'],
  // Awning overhang shadow
  [2, 5, 12, 1, '#991345'],
  // Main booth cabinet
  [3, 6, 10, 8, '#1E293B'],
  // Window display glass
  [4, 7, 8, 4, '#00E5FF'],
  [4, 7, 2, 2, '#E0FFFF'],
  // Tiny items inside window
  [5, 9, 2, 2, '#FFB800'],
  [8, 8, 2, 3, '#00B86B'],
  [10, 9, 1, 2, '#FF2D7A'],
  // Counter ledge & pickup slot
  [3, 11, 10, 1, '#FFB800'],
  [4, 12, 5, 2, '#0B0E14'],
  [10, 12, 2, 2, '#36E299'],
];

// 3-Tier Winner's Podium with Golden Crown (Gold / Silver / Bronze)
export const RANKS_ICON_RECTS = [
  // Crown above 1st place
  [5, 1, 6, 4, '#07090F'],
  [6, 2, 1, 2, '#FFB800'],
  [8, 1, 1, 3, '#FFE066'],
  [10, 2, 1, 2, '#FFB800'],
  [6, 3, 4, 2, '#FFB800'],
  [6, 4, 4, 1, '#996E00'],
  // Podium outline
  [1, 9, 5, 6, '#07090F'],
  [5, 6, 6, 9, '#07090F'],
  [10, 10, 5, 5, '#07090F'],
  // 2nd Place (Silver - left)
  [2, 10, 3, 4, '#94A3B8'],
  [2, 10, 3, 1, '#E2E8F0'],
  [3, 11, 1, 2, '#07090F'],
  // 1st Place (Gold - center)
  [6, 7, 4, 7, '#FFB800'],
  [6, 7, 4, 1, '#FFE066'],
  [6, 13, 4, 1, '#996E00'],
  [7, 9, 2, 3, '#07090F'],
  [7, 9, 1, 1, '#FFE066'],
  // 3rd Place (Bronze - right)
  [11, 11, 3, 3, '#D97706'],
  [11, 11, 3, 1, '#FBBF24'],
  [12, 12, 1, 1, '#07090F'],
  // Base shadow line
  [1, 14, 14, 1, '#07090F'],
];

// Player Badge / ID Card Silhouette (Cyan / White / Dark Slate)
export const PROFILE_ICON_RECTS = [
  // Lanyard clip
  [6, 1, 4, 3, '#07090F'],
  [7, 1, 2, 2, '#00E5FF'],
  // Card outline
  [1, 3, 14, 12, '#07090F'],
  // Card surface
  [2, 4, 12, 10, '#1E293B'],
  // Top header stripe
  [2, 4, 12, 2, '#00E5FF'],
  [2, 4, 4, 1, '#E0FFFF'],
  // Player avatar cutout (left)
  [3, 7, 4, 5, '#0B0E14'],
  [4, 8, 2, 2, '#F5C6A0'],
  [3, 10, 4, 2, '#00B86B'],
  // ID text bars (right)
  [8, 7, 5, 1, '#FFB800'],
  [8, 9, 4, 1, '#E2E8F0'],
  [8, 11, 5, 1, '#64748B'],
  // Bottom card highlight
  [2, 13, 12, 1, '#0F172A'],
];

// Wooden Auction Gavel with Brass Cap & Strike Block
export const AUCTIONS_ICON_RECTS = [
  // Strike block at bottom-right
  [8, 12, 7, 3, '#07090F'],
  [9, 12, 5, 2, '#92400E'],
  [9, 12, 5, 1, '#FFB800'],
  // Gavel head outline
  [2, 2, 8, 6, '#07090F'],
  [1, 3, 10, 4, '#07090F'],
  // Gavel wood head
  [3, 3, 6, 4, '#B45309'],
  [3, 3, 6, 1, '#F59E0B'],
  [3, 6, 6, 1, '#78350F'],
  // Brass side caps
  [2, 3, 1, 4, '#FFE066'],
  [9, 3, 1, 4, '#FFB800'],
  // Handle outline & wood shaft
  [5, 7, 3, 6, '#07090F'],
  [6, 7, 1, 5, '#D97706'],
  [4, 11, 2, 3, '#07090F'],
  [3, 12, 2, 2, '#92400E'],
  [2, 13, 2, 2, '#07090F'],
  // Motion impact pips
  [11, 9, 2, 1, '#FFE066'],
  [12, 7, 1, 1, '#FFE066'],
];

// Golden $CLICK Coin Token with Shiny Highlight
export const WALLET_ICON_RECTS = [
  // Outer octagonal outline
  [4, 1, 8, 14, '#07090F'],
  [2, 3, 12, 10, '#07090F'],
  [1, 5, 14, 6, '#07090F'],
  // Outer coin rim (gold/amber)
  [4, 2, 8, 12, '#FFB800'],
  [3, 3, 10, 10, '#FFB800'],
  [2, 5, 12, 6, '#FFB800'],
  // Inner recessed face
  [4, 4, 8, 8, '#D97706'],
  [3, 5, 10, 6, '#D97706'],
  // Bottom shadow bevel
  [4, 12, 8, 2, '#996E00'],
  [3, 11, 2, 2, '#996E00'],
  // Shiny top-left highlight
  [4, 2, 5, 1, '#FFF3B0'],
  [3, 3, 3, 2, '#FFE066'],
  [2, 5, 1, 3, '#FFE066'],
  // Center "$" pixel glyph
  [7, 4, 2, 8, '#FFF3B0'],
  [6, 5, 4, 1, '#FFF3B0'],
  [5, 6, 2, 1, '#FFE066'],
  [6, 7, 4, 1, '#FFF3B0'],
  [9, 8, 2, 1, '#FFE066'],
  [6, 9, 4, 1, '#FFE066'],
  // Corner sparkle glint
  [11, 2, 2, 2, '#FFFFFF'],
];

// Retro Pixel Treasure Chest (Gold trim, rich mahogany, glowing latch)
export const DAILY_SPIN_ICON_RECTS = [
  // Outer outline
  [1, 4, 14, 11, '#07090F'],
  [2, 2, 12, 3, '#07090F'],
  // Lid wood
  [3, 3, 10, 4, '#B45309'],
  [3, 3, 10, 1, '#F59E0B'],
  // Gold straps across lid
  [3, 3, 2, 10, '#FFB800'],
  [11, 3, 2, 10, '#FFB800'],
  [3, 3, 2, 1, '#FFE066'],
  [11, 3, 2, 1, '#FFE066'],
  // Seam band
  [2, 7, 12, 2, '#07090F'],
  [2, 7, 12, 1, '#FFB800'],
  // Lower chest wood body
  [2, 9, 12, 5, '#78350F'],
  [5, 9, 6, 4, '#92400E'],
  // Gold base trim
  [2, 13, 12, 1, '#996E00'],
  [3, 9, 2, 4, '#FFB800'],
  [11, 9, 2, 4, '#FFB800'],
  // Center lock clasp
  [6, 6, 4, 5, '#07090F'],
  [7, 7, 2, 3, '#FFE066'],
  [7, 8, 2, 1, '#07090F'],
  // Gleaming sparkle above chest
  [7, 0, 2, 1, '#FFFFFF'],
  [6, 1, 1, 1, '#FFE066'],
  [9, 1, 1, 1, '#FFE066'],
];

/* =========================================================================
   2. WATCHER DOLL SPRITE (3 States: "green" | "warning" | "red", 32x32 grid)
   ========================================================================= */

function buildDollBaseRects() {
  return [
    // Ground shadow
    [7, 29, 18, 2, '#000000', '', { opacity: 0.45 }],
    // Black shoes
    [10, 27, 4, 3, '#07090F'],
    [18, 27, 4, 3, '#07090F'],
    [11, 28, 2, 1, '#334155'],
    [19, 28, 2, 1, '#334155'],
    // White knee socks
    [11, 24, 3, 3, '#FFFFFF'],
    [18, 24, 3, 3, '#FFFFFF'],
    [11, 24, 3, 1, '#CBD5E1'],
    [18, 24, 3, 1, '#CBD5E1'],
    // Skin legs
    [11, 22, 3, 2, '#F5C6A0'],
    [18, 22, 3, 2, '#F5C6A0'],
    // Orange dress skirt + black outline
    [8, 16, 16, 7, '#07090F'],
    [6, 20, 20, 4, '#07090F'],
    [9, 17, 14, 5, '#FF8C42'],
    [7, 20, 18, 3, '#FF8C42'],
    // Dress pleats & shading
    [11, 19, 1, 4, '#C2410C'],
    [16, 19, 1, 4, '#C2410C'],
    [20, 19, 1, 4, '#C2410C'],
    [7, 22, 18, 1, '#9A3412'],
    // Yellow shirt + sleeves + outline
    [9, 13, 14, 4, '#07090F'],
    [6, 14, 4, 6, '#07090F'],
    [22, 14, 4, 6, '#07090F'],
    [10, 14, 12, 3, '#FFD700'],
    [7, 15, 2, 4, '#FFB800'],
    [23, 15, 2, 4, '#FFB800'],
    // Dress shoulder straps
    [11, 14, 2, 3, '#FF8C42'],
    [19, 14, 2, 3, '#FF8C42'],
    // Hands
    [7, 19, 2, 2, '#F5C6A0'],
    [23, 19, 2, 2, '#F5C6A0'],
    // Pigtails + pink hair ties (left & right)
    [3, 8, 5, 6, '#07090F'],
    [24, 8, 5, 6, '#07090F'],
    [2, 11, 5, 5, '#07090F'],
    [25, 11, 5, 5, '#07090F'],
    [3, 11, 3, 4, '#111827'],
    [26, 11, 3, 4, '#111827'],
    [5, 8, 3, 2, '#FF2D7A'],
    [24, 8, 3, 2, '#FF2D7A'],
    // Head outer silhouette
    [8, 5, 16, 9, '#07090F'],
    [9, 4, 14, 10, '#07090F'],
  ];
}

export function getWatcherDollRects(state = 'green') {
  const normalized =
    state === 'transition' || state === 'warning'
      ? 'warning'
      : state === 'red'
      ? 'red'
      : 'green';
  const rects = buildDollBaseRects();

  if (normalized === 'green') {
    // Back turned to players — full dark bob + neck nape + safe green collar pip
    rects.push(
      [9, 5, 14, 8, '#111827'],
      [10, 5, 12, 2, '#1F2937'],
      [11, 7, 10, 1, '#0B0E14'],
      [10, 12, 12, 1, '#07090F'],
      [13, 13, 6, 1, '#F5C6A0'],
      [15, 15, 2, 1, '#00B86B']
    );
  } else if (normalized === 'warning') {
    // Partially turned head sideways + bright yellow "!" warning mark above head
    rects.push(
      // Hair side & bangs
      [9, 5, 14, 3, '#111827'],
      [9, 7, 6, 6, '#111827'],
      [10, 5, 10, 1, '#1F2937'],
      // Profile face peek
      [14, 7, 8, 6, '#F5C6A0'],
      [18, 9, 2, 1, '#07090F'],
      [19, 9, 1, 1, '#FFB800'],
      [18, 11, 2, 1, '#FF8FB8'],
      [15, 15, 2, 1, '#FFB800'],
      // Yellow exclamation mark "!" floating cleanly above head
      [14, 0, 4, 4, '#07090F'],
      [15, 0, 2, 2, '#FFE066'],
      [15, 2, 2, 1, '#FFB800'],
      [15, 3, 2, 1, '#07090F'],
      [14, 3, 4, 2, '#07090F'],
      [15, 4, 2, 1, '#FFE066']
    );
  } else {
    // Facing forward with glowing crimson pixel eyes (#FF1E42) + pulsing glow class
    rects.push(
      [10, 7, 12, 6, '#F5C6A0'],
      [9, 5, 14, 3, '#111827'],
      [11, 5, 10, 1, '#334155'],
      // Rosy cheeks
      [11, 10, 2, 1, '#FF8FB8'],
      [19, 10, 2, 1, '#FF8FB8'],
      // Eye sockets
      [11, 8, 4, 2, '#07090F'],
      [17, 8, 4, 2, '#07090F'],
      // Pulsing outer crimson eye glow
      [10, 7, 6, 4, '#FF1E42', 'px-doll-eye-glow', { opacity: 0.36 }],
      [16, 7, 6, 4, '#FF1E42', 'px-doll-eye-glow', { opacity: 0.36 }],
      // Razor crimson glowing eyes (#FF1E42)
      [12, 8, 2, 2, '#FF1E42', 'px-doll-eye-core'],
      [18, 8, 2, 2, '#FF1E42', 'px-doll-eye-core'],
      // Bright pixel glint inside eyes
      [12, 8, 1, 1, '#FFFFFF'],
      [18, 8, 1, 1, '#FFFFFF'],
      // Mouth & collar warning pip
      [15, 11, 2, 1, '#991345'],
      [15, 15, 2, 1, '#FF1E42']
    );
  }

  return rects;
}

/* =========================================================================
   3. TRUE 24x32 16-BIT PIXEL-MATRIX PLAYER SPRITE
      Strict integer viewBox="0 0 24 32" where every pixel is plotted as an
      exact 1x1 block with an automatic #12131A 1px silhouette outline,
      3-tone highlights/shadows, expressive 2px eyes with white eye-shine,
      white tracksuit collar & side-stripes, and true 3x5 bitmap numbers.
   ========================================================================= */

const OUTLINE_HEX = '#12131A';
const PLAYER_GRID_W = 24;
const PLAYER_GRID_H = 32;

const TINY_GLYPHS = {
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
  S: ['111', '100', '111', '001', '111'],
  C: ['111', '100', '100', '100', '111'],
};

function normalizeHexColor(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

export function shadePixelHex(hex, factor = 1) {
  const clean = normalizeHexColor(hex, '#00B86B');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(1, 3), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(3, 5), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(5, 7), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

function mixHex(hexA, hexB, t = 0.5) {
  const a = normalizeHexColor(hexA, '#F5C6A0');
  const b = normalizeHexColor(hexB, '#E07A70');
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`.toUpperCase();
}

function isBrightHex(hex) {
  const clean = normalizeHexColor(hex, '#00B86B');
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

function normalizeDirection(dir) {
  if (dir === 'up' || dir === 'back') return 'back';
  if (dir === 'left') return 'left';
  if (dir === 'right') return 'right';
  return 'front';
}

function formatSpriteNumber(num, code = null) {
  if (code && typeof code === 'string' && code.trim().length > 0) {
    return code.trim().toUpperCase().replace(/[^0-9SC]/g, '').slice(0, 3);
  }
  const n = Number(num);
  if (!Number.isFinite(n)) return '42';
  const clamped = Math.max(1, Math.min(999, Math.round(n)));
  return clamped >= 100 ? String(clamped) : String(clamped).padStart(2, '0');
}

function createPixelGrid(w = PLAYER_GRID_W, h = PLAYER_GRID_H) {
  const buf = new Array(w * h).fill(null);
  const set = (x, y, color, opacity = null) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
    if (!color) {
      buf[iy * w + ix] = null;
      return;
    }
    buf[iy * w + ix] = opacity != null ? { c: color, o: opacity } : { c: color };
  };
  const get = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return null;
    return buf[y * w + x];
  };
  const fill = (x, y, rw, rh, color, opacity = null) => {
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        set(x + dx, y + dy, color, opacity);
      }
    }
  };
  const addOutline = (outlineColor = OUTLINE_HEX) => {
    const toOutline = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (buf[y * w + x]) continue;
        const hasNeighbor =
          (x > 0 && buf[y * w + (x - 1)] && buf[y * w + (x - 1)].o == null) ||
          (x < w - 1 && buf[y * w + (x + 1)] && buf[y * w + (x + 1)].o == null) ||
          (y > 0 && buf[(y - 1) * w + x] && buf[(y - 1) * w + x].o == null) ||
          (y < h - 1 && buf[(y + 1) * w + x] && buf[(y + 1) * w + x].o == null);
        if (hasNeighbor) toOutline.push([x, y]);
      }
    }
    for (let i = 0; i < toOutline.length; i++) {
      const [ox, oy] = toOutline[i];
      buf[oy * w + ox] = { c: outlineColor };
    }
  };
  const toRects = (shadowRects = []) => {
    const out = [...shadowRects];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell = buf[y * w + x];
        if (!cell) continue;
        if (cell.o != null) {
          out.push([x, y, 1, 1, cell.c, '', { opacity: cell.o }]);
        } else {
          out.push([x, y, 1, 1, cell.c]);
        }
      }
    }
    return out;
  };
  return { set, get, fill, addOutline, toRects };
}

/**
 * Plot true 3x5 pixel bitmap digits directly into the 24x32 pixel grid
 * (zero SVG <text> tags!).
 */
function plotBitmapNumber(grid, label, centerX, topY, suitColor, suitDark, suitLight) {
  const str = label.slice(0, 3);
  const gap = 1;
  const digitW = 3;
  const totalW = str.length * digitW + (str.length - 1) * gap;
  const startX = Math.floor(centerX - totalW / 2);
  const plateBg = isBrightHex(suitColor) ? '#12131A' : '#F8F6F0';
  const ink = isBrightHex(suitColor) ? '#FFE066' : '#12131A';
  const inkHighlight = isBrightHex(suitColor) ? '#FFF3B0' : '#2C3142';

  // Crisp subtle patch backing + top highlight / bottom shadow seam
  if (str.length <= 2) {
    grid.fill(startX, topY, totalW, 5, plateBg);
    grid.fill(startX, topY - 1, totalW, 1, suitLight);
    grid.fill(startX, topY + 5, totalW, 1, suitDark);
  } else {
    grid.fill(startX, topY, totalW, 5, plateBg);
  }

  for (let idx = 0; idx < str.length; idx++) {
    const glyph = TINY_GLYPHS[str[idx]];
    if (!glyph) continue;
    const gx = startX + idx * (digitW + gap);
    for (let r = 0; r < 5; r++) {
      const row = glyph[r];
      for (let c = 0; c < 3; c++) {
        if (row[c] === '1') {
          grid.set(gx + c, topY + r, r === 0 ? inkHighlight : ink);
        }
      }
    }
  }
}

export function getDynamicPlayerRects(props = {}) {
  const suitBase = normalizeHexColor(props.tracksuitColor || props.bodyColor, '#00B86B');
  const suitLight = mixHex(suitBase, '#FFFFFF', 0.34);
  const suitDark = shadePixelHex(suitBase, 0.62);
  const suitDeep = shadePixelHex(suitBase, 0.42);

  const skinBase = normalizeHexColor(props.skinTone, '#F5C6A0');
  const skinLight = mixHex(skinBase, '#FFFFFF', 0.28);
  const skinDark = shadePixelHex(skinBase, 0.76);
  const skinCheek = mixHex(skinBase, '#E8737A', 0.34);
  const mouthCol = shadePixelHex(skinBase, 0.52);

  const hairBase = normalizeHexColor(props.hairColor, '#2B1B0E');
  const hairLight = mixHex(hairBase, '#FFFFFF', 0.30);
  const hairDark = shadePixelHex(hairBase, 0.58);

  const shoeBase = normalizeHexColor(props.shoes, '#FFFFFF');
  const shoeLight = mixHex(shoeBase, '#FFFFFF', 0.42);
  const shoeDark = shadePixelHex(shoeBase, 0.68);

  const whiteHi = '#FFFFFF';
  const whiteBase = '#EDF1F7';
  const whiteSh = '#BAC4D4';

  const hairStyle = props.hairStyle || 'short';
  const mask = props.mask && props.mask !== 'none' ? props.mask : null;
  const accessory = props.accessory && props.accessory !== 'none' ? props.accessory : 'none';
  const jacket = props.jacket && props.jacket !== 'none' ? props.jacket : 'none';
  const direction = normalizeDirection(props.direction || props.facing || 'front');
  const state = props.state || 'idle';
  const f = Math.abs(Math.floor(Number(props.frame) || 0));
  const numLabel = formatSpriteNumber(props.playerNumber ?? props.number ?? 42, props.numberCode);

  const g = createPixelGrid(PLAYER_GRID_W, PLAYER_GRID_H);

  // 3-frame pixel elimination smoke/dust puff inside 24x32 grid
  if (state === 'eliminated') {
    const stage = f % 3;
    if (stage === 0) {
      g.fill(6, 15, 12, 8, '#CBD5E1');
      g.fill(8, 12, 8, 13, '#E2E8F0');
      g.fill(9, 13, 5, 4, '#FFFFFF');
      g.fill(6, 20, 12, 3, '#94A3B8');
      // Crimson elimination cross burst
      g.set(10, 16, '#FF1E42'); g.set(13, 16, '#FF1E42');
      g.set(11, 17, '#FF1E42'); g.set(12, 17, '#FF1E42');
      g.set(11, 18, '#FF1E42'); g.set(12, 18, '#FF1E42');
      g.set(10, 19, '#FF1E42'); g.set(13, 19, '#FF1E42');
      // Torn tracksuit cuff hint
      g.fill(9, 24, 6, 2, suitBase);
      g.fill(9, 24, 2, 1, suitLight);
      g.fill(13, 25, 2, 1, suitDark);
      g.addOutline(OUTLINE_HEX);
      return g.toRects();
    }
    if (stage === 1) {
      g.fill(5, 11, 14, 10, '#CBD5E1');
      g.fill(7, 8, 10, 16, '#E2E8F0');
      g.fill(7, 9, 5, 6, '#FFFFFF');
      g.fill(12, 17, 6, 5, '#64748B');
      g.fill(3, 10, 2, 2, '#FFFFFF');
      g.fill(19, 9, 2, 2, '#CBD5E1');
      g.fill(11, 4, 2, 2, '#E2E8F0');
      g.fill(4, 25, 2, 2, '#94A3B8');
      g.fill(18, 25, 2, 2, '#94A3B8');
      g.addOutline(OUTLINE_HEX);
      return g.toRects();
    }
    // Stage 2: fading drifting pixel dust puffs (no hard outline)
    const puffs = [
      [4, 8, 3, 3, '#CBD5E1', 0.78], [5, 9, 2, 2, '#FFFFFF', 0.8],
      [17, 7, 3, 3, '#CBD5E1', 0.72], [18, 8, 2, 2, '#FFFFFF', 0.74],
      [10, 4, 4, 3, '#E2E8F0', 0.65], [8, 18, 4, 3, '#94A3B8', 0.58],
      [14, 19, 4, 3, '#64748B', 0.52], [3, 22, 2, 2, '#94A3B8', 0.44],
      [19, 22, 2, 2, '#94A3B8', 0.44],
    ];
    for (let i = 0; i < puffs.length; i++) {
      const [x, y, rw, rh, col, op] = puffs[i];
      g.fill(x, y, rw, rh, col, op);
    }
    return g.toRects();
  }

  const isRunning = state === 'running';
  const step = isRunning ? f % 2 : 0;
  const breathDy = !isRunning && f % 2 === 1 ? 1 : 0;
  const isSide = direction === 'left' || direction === 'right';
  const isBack = direction === 'back';
  const faceRight = direction === 'right';

  // Crisp grounded pixel oval shadow under shoes (drawn underneath outline layer)
  const shadowRects = [];
  for (let sx = 6; sx <= 17; sx++) {
    shadowRects.push([sx, 29, 1, 1, '#000000', '', { opacity: 0.34 }]);
  }
  for (let sx = 7; sx <= 16; sx++) {
    shadowRects.push([sx, 30, 1, 1, '#000000', '', { opacity: 0.24 }]);
  }

  // Helper to paint a shaded tracksuit leg + sneaker
  const drawLegAndShoe = (lx, ly, lw, lh, isFrontLeg, sideStripeX) => {
    g.fill(lx, ly, lw, lh, suitBase);
    // Left highlight edge + right shadow edge + top hip fold
    for (let r = 0; r < lh; r++) {
      g.set(lx, ly + r, isFrontLeg ? suitLight : suitBase);
      g.set(lx + lw - 1, ly + r, isFrontLeg ? suitDark : suitDeep);
    }
    g.fill(lx, ly, lw, 1, suitDark);
    if (sideStripeX != null) {
      for (let r = 0; r < lh; r++) {
        g.set(sideStripeX, ly + r, isFrontLeg ? whiteHi : whiteBase);
      }
    }
    // 2px shaded sneaker
    const sy = ly + lh;
    g.fill(lx, sy, lw, 2, shoeBase);
    g.fill(lx, sy, Math.max(2, lw - 1), 1, shoeLight);
    g.fill(lx, sy + 1, lw, 1, shoeDark);
    g.set(lx + (isSide && !faceRight ? 0 : lw - 1), sy + 1, whiteSh); // sole accent
  };

  // Optional backpack behind torso on front/side
  if (accessory === 'backpack' && !isBack) {
    const bx = isSide ? (faceRight ? 5 : 15) : 4;
    const by = 15 + breathDy;
    g.fill(bx, by, 4, 7, '#475569');
    g.fill(bx, by, 4, 1, '#94A3B8');
    g.fill(bx + 3, by, 1, 7, '#1E293B');
    g.fill(bx, by + 6, 4, 1, '#1E293B');
  }

  // 1. LEGS & SNEAKERS (with crisp white side-stripes)
  if (isSide) {
    const stripeLeft = faceRight ? 8 : 15;
    if (!isRunning) {
      drawLegAndShoe(8, 23, 8, 4, true, stripeLeft);
      g.set(faceRight ? 15 : 8, 27, shoeLight); // toe cap
    } else if (step === 0) {
      drawLegAndShoe(6, 23, 5, 4, false, faceRight ? 6 : 10);
      drawLegAndShoe(13, 22, 5, 4, true, faceRight ? 13 : 17);
      // Tiny dust pip trailing behind back heel
      g.set(faceRight ? 4 : 19, 27, whiteBase, 0.72);
    } else {
      drawLegAndShoe(6, 22, 5, 4, true, faceRight ? 6 : 10);
      drawLegAndShoe(13, 23, 5, 4, false, faceRight ? 13 : 17);
      g.set(faceRight ? 4 : 19, 27, whiteBase, 0.72);
    }
  } else if (!isRunning) {
    drawLegAndShoe(7, 23, 4, 4, true, 7);
    drawLegAndShoe(13, 23, 4, 4, false, 16);
    // Center leg shadow separator
    g.fill(11, 23, 2, 1, suitDeep);
  } else if (step === 0) {
    drawLegAndShoe(6, 22, 4, 4, true, 6);
    drawLegAndShoe(14, 24, 4, 3, false, 17);
    g.set(19, 27, whiteBase, 0.72);
  } else {
    drawLegAndShoe(6, 24, 4, 3, false, 6);
    drawLegAndShoe(14, 22, 4, 4, true, 17);
    g.set(4, 27, whiteBase, 0.72);
  }

  // 2. TRACKSUIT TORSO (3-tone shaded + collar + white stripes + 3x5 bitmap number)
  const ty = 15 + breathDy;
  const tx = isSide ? 8 : 7;
  const tw = isSide ? 8 : 10;
  const th = 8;

  // Base fill
  g.fill(tx, ty, tw, th, suitBase);
  // Top-left shoulder highlight fold
  g.fill(tx, ty, tw, 1, suitLight);
  g.fill(tx, ty, 2, th - 1, suitLight);
  // Right-side & waist shadow fold
  g.fill(tx + tw - 2, ty + 1, 2, th - 1, suitDark);
  g.fill(tx, ty + th - 1, tw, 1, suitDark);
  g.set(tx + tw - 1, ty + th - 1, suitDeep);
  // Subtle fabric fold pixels along ribs
  g.set(tx + 2, ty + th - 2, suitDark);
  g.set(tx + tw - 3, ty + 2, suitDark);

  // Jacket style variations
  if (jacket === 'vest') {
    g.fill(tx + 1, ty + 1, tw - 2, th - 2, '#1E293B');
    g.fill(tx + 1, ty + 1, tw - 2, 1, '#334155');
    g.fill(tx + 1, ty + th - 2, tw - 2, 1, '#0F172A');
  } else if (jacket === 'hoodie') {
    g.fill(tx, ty, tw, 2, '#CBD5E1');
    g.fill(tx, ty, tw - 1, 1, '#FFFFFF');
    g.set(tx + 3, ty + 2, '#94A3B8');
    g.set(tx + tw - 4, ty + 2, '#94A3B8');
  } else if (jacket === 'bomber') {
    g.fill(tx, ty + th - 2, tw, 2, '#1E293B');
    g.fill(tx, ty + th - 1, tw, 1, '#0B0E14');
    g.fill(tx + 1, ty + 1, 2, th - 3, whiteBase);
    g.fill(tx + tw - 3, ty + 1, 2, th - 3, whiteSh);
  } else if (jacket === 'gold_trim') {
    g.fill(tx, ty, tw, 1, '#FFE066');
    g.fill(tx, ty + th - 1, tw, 1, '#D97706');
    g.fill(tx + 1, ty + th - 1, tw - 2, 1, '#FFB800');
  }

  // Crisp white tracksuit collar stripe + center zipper line
  if (!isSide) {
    g.fill(tx + 2, ty - 1, tw - 4, 1, whiteHi);
    g.set(tx + 1, ty, whiteBase);
    g.set(tx + tw - 2, ty, whiteSh);
    // Side white shoulder-stripe pips
    g.set(tx, ty + 1, whiteHi);
    g.set(tx + tw - 1, ty + 1, whiteBase);
    if (!isBack && jacket === 'none') {
      g.fill(11, ty, 2, th, whiteBase);
      g.fill(11, ty, 1, th - 1, whiteHi);
      g.fill(12, ty + 1, 1, th - 1, whiteSh);
    }
    // True 3x5 bitmap pixel number cleanly centered on chest/back!
    plotBitmapNumber(g, numLabel, 12, ty + 2, suitBase, suitDark, suitLight);
  } else {
    // Side-view crisp white shoulder & sleeve stripe
    const stripeX = faceRight ? tx + 2 : tx + tw - 4;
    g.fill(tx + 1, ty - 1, tw - 2, 1, whiteHi);
    g.fill(stripeX, ty, 2, th, whiteBase);
    g.fill(stripeX, ty, 1, th - 1, whiteHi);
    g.fill(stripeX + 1, ty + 1, 1, th - 1, whiteSh);
  }

  // Backpack drawn on top when facing back
  if (accessory === 'backpack' && isBack) {
    g.fill(7, ty + 1, 10, 6, '#475569');
    g.fill(7, ty + 1, 9, 1, '#94A3B8');
    g.fill(7, ty + 6, 10, 1, '#1E293B');
    g.fill(15, ty + 2, 2, 5, '#334155');
    g.fill(9, ty + 3, 6, 1, '#12131A'); // pocket zipper
    g.set(11, ty + 3, '#FFB800'); // zipper pull
  }

  // 3. ARMS (with white side-stripes, white cuff & 3-tone hands)
  const drawArm = (ax, ay, isLeft, swingY = 0) => {
    const y = ay + swingY;
    g.fill(ax, y, 3, 5, isLeft ? suitBase : suitDark);
    if (isLeft) {
      g.fill(ax, y, 1, 5, suitLight);
      g.fill(ax + 1, y, 1, 5, whiteHi); // sleeve white stripe
      g.fill(ax + 2, y, 1, 5, suitBase);
    } else {
      g.fill(ax, y, 1, 5, suitBase);
      g.fill(ax + 1, y, 1, 5, whiteBase); // sleeve white stripe
      g.fill(ax + 2, y, 1, 5, suitDeep);
    }
    // White ribbed cuff
    g.fill(ax, y + 4, 3, 1, isLeft ? whiteHi : whiteSh);
    // Shaded hand (2px tall)
    g.fill(ax, y + 5, 3, 2, skinBase);
    g.set(ax, y + 5, skinLight);
    g.fill(ax, y + 6, 3, 1, skinDark);
  };

  if (!isSide) {
    if (!isRunning) {
      drawArm(4, ty, true, 0);
      drawArm(17, ty, false, 0);
    } else if (step === 0) {
      drawArm(4, ty, true, 2);
      drawArm(17, ty, false, -1);
    } else {
      drawArm(4, ty, true, -1);
      drawArm(17, ty, false, 2);
    }
  } else {
    const armX = faceRight ? (step === 0 && isRunning ? 12 : 10) : (step === 0 && isRunning ? 9 : 11);
    g.fill(armX, ty + 1, 3, 5, suitBase);
    g.fill(armX, ty + 1, 1, 5, suitLight);
    g.fill(armX + 1, ty + 1, 1, 4, whiteHi);
    g.fill(armX + 2, ty + 1, 1, 5, suitDark);
    g.fill(armX, ty + 5, 3, 1, whiteBase);
    g.fill(armX, ty + 6, 3, 2, skinBase);
    g.set(armX, ty + 6, skinLight);
    g.set(armX + 2, ty + 7, skinDark);
  }

  // 4. HEAD (rounded 16-bit silhouette, 3-tone skin, blush cheeks & expressive 2px eyes)
  const hy = 5 + breathDy;
  const hx = isSide ? 8 : 7;
  const hw = isSide ? 8 : 10;
  const hh = 9;

  // Rounded head base (skip outer top corners for natural 16-bit curve)
  g.fill(hx, hy + 1, hw, hh - 2, skinBase);
  g.fill(hx + 1, hy, hw - 2, hh, skinBase);
  // Top-left sunlit highlight row + brow sheen
  g.fill(hx + 1, hy, hw - 3, 1, skinLight);
  g.fill(hx, hy + 1, 2, hh - 3, skinLight);
  // Right-edge jaw shadow & chin shadow row
  g.fill(hx + hw - 2, hy + 1, 2, hh - 2, skinDark);
  g.fill(hx + 1, hy + hh - 1, hw - 2, 1, skinDark);
  // Chin transition to white collar
  g.fill(hx + 2, hy + hh - 1, hw - 4, 1, skinDark);

  // Ears on front/back views
  if (!isSide) {
    g.set(hx - 1, hy + 4, skinBase);
    g.set(hx - 1, hy + 5, skinDark);
    g.set(hx + hw, hy + 4, skinDark);
    g.set(hx + hw, hy + 5, skinDark);
  }

  // 5. HAIR STYLES (3-tone strands & highlights — hidden if full Pink Guard mask worn)
  if (!mask) {
    if (hairStyle === 'short') {
      g.fill(hx + 1, hy - 1, hw - 2, 3, hairBase);
      g.fill(hx, hy, hw, 3, hairBase);
      // Hair sheen highlights & dark tips
      g.fill(hx + 1, hy - 1, hw - 4, 1, hairLight);
      g.fill(hx + 1, hy, 3, 1, hairLight);
      g.fill(hx + hw - 2, hy, 2, 3, hairDark);
      // Textured bangs along forehead
      if (!isBack) {
        g.set(hx + 1, hy + 3, hairBase);
        g.set(hx + 3, hy + 3, hairDark);
        g.set(hx + hw - 2, hy + 3, hairDark);
      } else {
        g.fill(hx, hy + 2, hw, 5, hairBase);
        g.fill(hx + 1, hy + 2, 3, 2, hairLight);
        g.fill(hx + hw - 2, hy + 2, 2, 5, hairDark);
        g.fill(hx + 1, hy + 7, hw - 2, 1, hairDark);
      }
    } else if (hairStyle === 'long') {
      g.fill(hx + 1, hy - 1, hw - 2, 4, hairBase);
      g.fill(hx - 1, hy + 1, hw + 2, 3, hairBase);
      g.fill(hx + 1, hy - 1, hw - 4, 1, hairLight);
      g.fill(hx, hy + 1, 3, 1, hairLight);
      g.fill(hx + hw - 2, hy, 2, 3, hairDark);
      // Flowing side locks flanking face
      g.fill(hx - 1, hy + 3, 2, 7, hairBase);
      g.fill(hx - 1, hy + 3, 1, 5, hairLight);
      g.fill(hx + hw - 1, hy + 3, 2, 7, hairBase);
      g.fill(hx + hw, hy + 3, 1, 7, hairDark);
      if (isBack) {
        g.fill(hx, hy + 2, hw, 9, hairBase);
        g.fill(hx + 1, hy + 2, 3, 3, hairLight);
        g.fill(hx + hw - 2, hy + 2, 2, 9, hairDark);
        g.fill(hx, hy + 10, hw, 1, hairDark);
      }
    } else if (hairStyle === 'spiky') {
      g.fill(hx, hy, hw, 3, hairBase);
      // Three dynamic layered spikes
      g.fill(hx + 1, hy - 2, 2, 2, hairLight);
      g.set(hx + 2, hy - 1, hairBase);
      g.fill(hx + 4, hy - 3, 3, 3, hairBase);
      g.set(hx + 4, hy - 3, hairLight);
      g.set(hx + 5, hy - 2, hairLight);
      g.fill(hx + hw - 3, hy - 2, 2, 2, hairBase);
      g.set(hx + hw - 2, hy - 1, hairDark);
      g.fill(hx + hw - 2, hy, 2, 3, hairDark);
      if (isBack) {
        g.fill(hx, hy + 2, hw, 5, hairBase);
        g.fill(hx + hw - 2, hy + 2, 2, 5, hairDark);
      }
    } else if (hairStyle === 'afro') {
      g.fill(hx - 2, hy - 1, hw + 4, 6, hairBase);
      g.fill(hx - 1, hy - 2, hw + 2, 7, hairBase);
      g.fill(hx + 1, hy - 3, hw - 2, 2, hairBase);
      // Curly pixel highlight clusters
      g.set(hx + 1, hy - 2, hairLight); g.set(hx + 2, hy - 2, hairLight);
      g.set(hx, hy - 1, hairLight); g.set(hx + 4, hy - 1, hairLight);
      g.set(hx - 1, hy + 1, hairLight);
      // Deep shadow rim right/bottom
      g.fill(hx + hw, hy, 2, 5, hairDark);
      g.fill(hx - 1, hy + 4, 2, 2, hairDark);
      if (isBack) {
        g.fill(hx, hy + 2, hw, 6, hairBase);
        g.fill(hx + hw - 2, hy + 2, 2, 6, hairDark);
      }
    } else if (hairStyle === 'bald' || hairStyle === 'none') {
      if (!isBack) {
        g.set(hx + 2, hy + 1, '#FFFFFF', 0.65);
        g.set(hx + 3, hy + 1, '#FFFFFF', 0.45);
      }
    }
  }

  // 6. FACE (Expressive 2px-tall eyes with dark pupil & 1px white eye-shine dot) or MASK
  if (mask) {
    // Full Pink Guard hood with 3-tone shading & razor-sharp white glyph
    const pkHi = '#FF78AB';
    const pkBase = '#EE2B75';
    const pkSh = '#A6174E';
    g.fill(hx, hy + 1, hw, hh - 2, pkBase);
    g.fill(hx + 1, hy, hw - 2, hh, pkBase);
    g.fill(hx + 1, hy, hw - 3, 1, pkHi);
    g.fill(hx, hy + 1, 2, hh - 2, pkHi);
    g.fill(hx + hw - 2, hy + 1, 2, hh - 2, pkSh);
    g.fill(hx + 1, hy + hh - 1, hw - 2, 1, pkSh);

    if (!isBack) {
      const vx = isSide ? (faceRight ? hx + 2 : hx) : hx + 1;
      const vw = isSide ? 6 : 8;
      g.fill(vx, hy + 2, vw, 5, '#12131A');
      // Subtle visor mesh highlight dot
      g.set(vx, hy + 2, '#2B3245');
      const gx = isSide ? (faceRight ? vx + 1 : vx) : hx + 2;
      if (mask === 'triangle') {
        g.set(gx + 2, hy + 3, '#FFFFFF'); g.set(gx + 3, hy + 3, '#FFFFFF');
        g.set(gx + 1, hy + 4, '#FFFFFF'); g.set(gx + 4, hy + 4, '#FFFFFF');
        g.fill(gx, hy + 5, 6, 1, '#FFFFFF');
      } else if (mask === 'circle') {
        g.fill(gx + 2, hy + 3, 2, 1, '#FFFFFF');
        g.set(gx + 1, hy + 4, '#FFFFFF'); g.set(gx + 4, hy + 4, '#FFFFFF');
        g.set(gx + 1, hy + 5, '#FFFFFF'); g.set(gx + 4, hy + 5, '#FFFFFF');
        g.fill(gx + 2, hy + 6, 2, 1, '#FFFFFF');
      } else {
        g.fill(gx + 1, hy + 3, 4, 1, '#FFFFFF');
        g.set(gx + 1, hy + 4, '#FFFFFF'); g.set(gx + 4, hy + 4, '#FFFFFF');
        g.set(gx + 1, hy + 5, '#FFFFFF'); g.set(gx + 4, hy + 5, '#FFFFFF');
        g.fill(gx + 1, hy + 6, 4, 1, '#FFFFFF');
      }
    }
  } else if (!isBack) {
    if (isSide) {
      const ex = faceRight ? hx + 5 : hx + 1;
      // 2px-tall expressive side eye + white eye-shine dot
      g.set(ex, hy + 4, '#FFFFFF'); // top-left shine dot
      g.set(ex + 1, hy + 4, OUTLINE_HEX); // top lash/pupil
      g.set(ex, hy + 5, '#2A3447'); // dark iris
      g.set(ex + 1, hy + 5, OUTLINE_HEX); // dark pupil
      // Rosy cheek + tiny nose & mouth pixel
      g.set(faceRight ? hx + 4 : hx + 3, hy + 6, skinCheek);
      g.set(faceRight ? hx + 7 : hx, hy + 5, skinLight);
      g.set(faceRight ? hx + 6 : hx + 1, hy + 7, mouthCol);
    } else {
      // Front view: Left Eye (x=9..10) & Right Eye (x=13..14)
      // Each eye is 2px tall with dark pupil + 1px bright white eye-shine dot!
      g.set(9, hy + 4, '#FFFFFF'); // left top-left shine
      g.set(10, hy + 4, OUTLINE_HEX);
      g.set(9, hy + 5, '#2A3447');
      g.set(10, hy + 5, OUTLINE_HEX);

      g.set(13, hy + 4, '#FFFFFF'); // right top-left shine
      g.set(14, hy + 4, OUTLINE_HEX);
      g.set(13, hy + 5, '#2A3447');
      g.set(14, hy + 5, OUTLINE_HEX);

      // Subtle warm pixel blush cheeks & gentle mouth
      g.set(8, hy + 6, skinCheek);
      g.set(15, hy + 6, skinCheek);
      g.fill(11, hy + 7, 2, 1, mouthCol);
    }
  }

  // 7. ACCESSORIES (glasses, hat, crown)
  if (accessory === 'glasses' && !isBack) {
    if (isSide) {
      const gx = faceRight ? hx + 3 : hx;
      g.fill(gx, hy + 3, 5, 3, OUTLINE_HEX);
      g.fill(gx + 1, hy + 4, 3, 1, '#00E5FF');
      g.set(gx + 1, hy + 4, '#E0FFFF');
    } else {
      g.fill(8, hy + 3, 8, 3, OUTLINE_HEX);
      g.fill(9, hy + 4, 2, 1, '#00E5FF');
      g.set(9, hy + 4, '#E0FFFF');
      g.fill(13, hy + 4, 2, 1, '#00E5FF');
      g.set(13, hy + 4, '#E0FFFF');
      g.fill(11, hy + 4, 2, 1, '#CBD5E1');
    }
  } else if (accessory === 'hat') {
    g.fill(hx, hy - 1, hw, 3, '#1E293B');
    g.fill(hx + 1, hy - 1, hw - 3, 1, '#475569');
    g.fill(hx, hy + 1, hw, 1, '#FF2D7A');
    if (!isBack) {
      const bx = isSide ? (faceRight ? hx + 2 : hx - 2) : hx - 1;
      g.fill(bx, hy + 2, hw + 2, 1, '#0B0E14');
    }
  } else if (accessory === 'crown') {
    const cy = hy - 3;
    g.fill(8, cy + 2, 8, 2, '#FFB800');
    g.fill(8, cy + 3, 8, 1, '#B45309');
    g.fill(8, cy, 2, 2, '#FFE066');
    g.fill(11, cy - 1, 2, 3, '#FFE066');
    g.fill(14, cy, 2, 2, '#FFB800');
    g.set(11, cy + 2, '#FF2D7A');
    g.set(12, cy + 2, '#FF78AB');
  }

  // Wrap entire character silhouette automatically in a crisp 1px #12131A pixel outline!
  g.addOutline(OUTLINE_HEX);

  return g.toRects(shadowRects);
}

export function getPlayer42Rects(state = 'idle', frame = 0) {
  return getDynamicPlayerRects({
    tracksuitColor: '#00B86B',
    skinTone: '#F5C6A0',
    playerNumber: 42,
    hairStyle: 'short',
    hairColor: '#1F2937',
    shoes: '#FFFFFF',
    state,
    frame,
  });
}

/* =========================================================================
   4. SCALABLE SVG COMPONENT EXPORTS (accept { size, className, ... })
   ========================================================================= */

export function CustomizeIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--customize ${className}`.trim(),
    rects: CUSTOMIZE_ICON_RECTS,
  });
}

export function ShopIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--shop ${className}`.trim(),
    rects: SHOP_ICON_RECTS,
  });
}

export function RanksIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--ranks ${className}`.trim(),
    rects: RANKS_ICON_RECTS,
  });
}

export function ProfileIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--profile ${className}`.trim(),
    rects: PROFILE_ICON_RECTS,
  });
}

export function AuctionsIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--auctions ${className}`.trim(),
    rects: AUCTIONS_ICON_RECTS,
  });
}

export function WalletIcon({ size = 18, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--wallet ${className}`.trim(),
    rects: WALLET_ICON_RECTS,
  });
}

export function DailySpinIcon({ size = 24, className = '' } = {}) {
  return buildSvg({
    viewBoxSize: 16,
    size,
    className: `px-asset--spin ${className}`.trim(),
    rects: DAILY_SPIN_ICON_RECTS,
  });
}

export function WatcherDollSprite({ state = 'green', size = 64, className = '' } = {}) {
  const norm =
    state === 'transition' || state === 'warning'
      ? 'warning'
      : state === 'red'
      ? 'red'
      : 'green';
  return buildSvg({
    viewBoxSize: 32,
    size,
    className: `px-asset--doll px-asset--doll-${norm} ${className}`.trim(),
    title: `Watcher Doll (${norm})`,
    rects: getWatcherDollRects(norm),
  });
}

export function PlayerSprite(props = {}) {
  const { size = 96, className = '', state = 'idle' } = props;
  const num = formatSpriteNumber(props.playerNumber ?? props.number ?? 42, props.numberCode);
  return buildSvg({
    viewBoxW: PLAYER_GRID_W,
    viewBoxH: PLAYER_GRID_H,
    height: size,
    className: `px-asset--player px-asset--player-${state} ${className}`.trim(),
    title: `Player #${num} (${state})`,
    rects: getDynamicPlayerRects(props),
  });
}

export function Player42Sprite({ state = 'idle', frame = 0, size = 48, className = '' } = {}) {
  return PlayerSprite({
    tracksuitColor: '#00B86B',
    skinTone: '#F5C6A0',
    playerNumber: 42,
    hairStyle: 'short',
    hairColor: '#1F2937',
    shoes: '#FFFFFF',
    state,
    frame,
    size,
    className,
  });
}

export const PIXEL_ASSETS = {
  customize: CustomizeIcon,
  shop: ShopIcon,
  ranks: RanksIcon,
  profile: ProfileIcon,
  auctions: AuctionsIcon,
  wallet: WalletIcon,
  dailySpin: DailySpinIcon,
  watcherDoll: WatcherDollSprite,
  playerSprite: PlayerSprite,
  player42: Player42Sprite,
};

export function renderPixelAsset(name, props = {}) {
  const fn = PIXEL_ASSETS[name];
  return fn ? fn(props) : '';
}

export function createPixelAssetElement(name, props = {}) {
  if (typeof document === 'undefined') return null;
  const markup = renderPixelAsset(name, props);
  if (!markup) return null;
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return template.content.firstElementChild;
}
