/**
 * DormitoryWorld.js — 1600x1200 16-bit pixel-art Squid Game Dormitory Hall
 * environment builder, collision solver, interactive stations, Pink-Jumpsuit
 * Masked Guards, towering multi-tier steel bunk beds, fortified North arena
 * doors (△ ○ □), and the suspended translucent Golden Piggy Bank centerpiece.
 *
 * All offscreen artwork uses integer coordinates and imageSmoothingEnabled = false
 * so the 2x–2.5x zoomed follow camera renders razor-sharp 16-bit pixel art.
 */

export const DORM_WORLD_W = 1600;
export const DORM_WORLD_H = 1200;
export const DORM_WALL_L = 48;
export const DORM_WALL_R = DORM_WORLD_W - 48;
export const DORM_NORTH_WALL_H = 188;
export const DORM_SOUTH_WALL_H = 52;

export const DORM_FLOOR_BOUNDS = {
  minX: DORM_WALL_L + 10,
  maxX: DORM_WALL_R - 10,
  minY: DORM_NORTH_WALL_H + 10,
  maxY: DORM_WORLD_H - DORM_SOUTH_WALL_H - 6,
};

export const DORM_CENTER = { x: 800, y: 590 };
export const DORM_SPAWN = { x: 800, y: 748 };

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Towering 3-tier industrial steel bunk beds placed symmetrically along the
 * left, right, and side alcoves.
 * `x, y` = top-left of the floor footprint; `w, h` = collider footprint.
 */
export const DORM_BUNKS = [
  // Outer West aisle (4 towering stacks)
  { id: 'bunk_ow1', x: 74, y: 270, w: 144, h: 86, side: 'left', tiers: 3 },
  { id: 'bunk_ow2', x: 74, y: 452, w: 144, h: 86, side: 'left', tiers: 3 },
  { id: 'bunk_ow3', x: 74, y: 700, w: 144, h: 86, side: 'left', tiers: 3 },
  { id: 'bunk_ow4', x: 74, y: 882, w: 144, h: 86, side: 'left', tiers: 3 },

  // Inner West aisle (2 stacks flanking central hall)
  { id: 'bunk_iw1', x: 318, y: 344, w: 144, h: 86, side: 'left', tiers: 3 },
  { id: 'bunk_iw2', x: 318, y: 774, w: 144, h: 86, side: 'left', tiers: 3 },

  // Outer East aisle (4 towering stacks)
  { id: 'bunk_oe1', x: 1382, y: 270, w: 144, h: 86, side: 'right', tiers: 3 },
  { id: 'bunk_oe2', x: 1382, y: 452, w: 144, h: 86, side: 'right', tiers: 3 },
  { id: 'bunk_oe3', x: 1382, y: 700, w: 144, h: 86, side: 'right', tiers: 3 },
  { id: 'bunk_oe4', x: 1382, y: 882, w: 144, h: 86, side: 'right', tiers: 3 },

  // Inner East aisle (2 stacks flanking central hall)
  { id: 'bunk_ie1', x: 1138, y: 344, w: 144, h: 86, side: 'right', tiers: 3 },
  { id: 'bunk_ie2', x: 1138, y: 750, w: 144, h: 86, side: 'right', tiers: 3 },
];

export const DORM_BENCHES = [
  { id: 'bench_sw', x: 312, y: 984, w: 120, h: 28 },
  { id: 'bench_nw', x: 540, y: 416, w: 80, h: 24 },
  { id: 'bench_ne', x: 980, y: 416, w: 80, h: 24 },
];

export const DORM_CRATES = [
  { id: 'crate_se1', x: 1138, y: 934, w: 46, h: 36, tone: 'olive' },
  { id: 'crate_se2', x: 1190, y: 934, w: 54, h: 38, tone: 'steel' },
  { id: 'crate_se3', x: 1250, y: 938, w: 44, h: 34, tone: 'snack' },
  { id: 'crate_sw1', x: 112, y: 1036, w: 44, h: 34, tone: 'steel' },
  { id: 'crate_sw2', x: 162, y: 1042, w: 38, h: 28, tone: 'olive' },
];

export const DORM_GUARDS = [
  { id: 'guard_left', x: 682, y: 218, shape: 'triangle', facing: 'front', armed: true },
  { id: 'guard_right', x: 918, y: 218, shape: 'square', facing: 'front', armed: false },
];

export const DORM_STATIONS = [
  {
    id: 'intel_terminal',
    kind: 'terminal',
    label: 'RULES / INTEL',
    x: 500,
    y: 222,
    radius: 68,
    accent: '#00E5FF',
    tipIndex: 0,
  },
  {
    id: 'prize_screen',
    kind: 'leaderboard',
    label: 'PRIZE BOARD',
    x: 1100,
    y: 222,
    radius: 76,
    accent: '#FFB800',
    tipIndex: 1,
  },
  {
    id: 'snack_station',
    kind: 'snack',
    label: 'SUPPLY CRATE',
    x: 1216,
    y: 992,
    radius: 66,
    accent: '#00B86B',
    tipIndex: 2,
  },
  {
    id: 'arena_doors',
    kind: 'doors',
    label: 'ARENA DOORS',
    x: 800,
    y: 224,
    radius: 66,
    accent: '#FF2D7A',
    tipIndex: 0,
  },
];

// Collision boxes matched tightly to floor footprints so players can walk right in front of upper decks
export const DORM_COLLIDERS = [
  // Bunk beds
  ...DORM_BUNKS.map((b) => ({
    x: b.x + 2,
    y: b.y + 18,
    w: b.w - 4,
    h: b.h - 20,
    tag: b.id,
  })),
  // Benches
  ...DORM_BENCHES.map((b) => ({
    x: b.x + 2,
    y: b.y + 4,
    w: b.w - 4,
    h: b.h - 4,
    tag: b.id,
  })),
  // Crates
  ...DORM_CRATES.map((c) => ({
    x: c.x + 2,
    y: c.y + 4,
    w: c.w - 4,
    h: c.h - 4,
    tag: c.id,
  })),
  // Flanking guards
  ...DORM_GUARDS.map((g) => ({
    x: g.x - 12,
    y: g.y - 16,
    w: 24,
    h: 18,
    tag: g.id,
  })),
  // Wall console desks (Intel Terminal + Prize Screen pillar)
  { x: 468, y: 188, w: 64, h: 24, tag: 'console_intel' },
  { x: 1054, y: 188, w: 92, h: 20, tag: 'console_prize' },
];

// Curated anchor spots around bunk beds, main hall, and arena entrance for AI lobby actors
export const DORM_ACTOR_SLOTS = [
  // Near West bunk aisles (standing / hanging out)
  [244, 344], [244, 524], [244, 772], [244, 948],
  [364, 466], [420, 466], [358, 744], [430, 888],
  [234, 622], [186, 624], [148, 404], [148, 822],
  // Near East bunk aisles
  [1352, 344], [1352, 524], [1352, 772], [1352, 948],
  [1202, 466], [1268, 466], [1214, 720], [1082, 834],
  [1366, 622], [1450, 624], [1442, 404], [1442, 822],
  // Around the golden Piggy Bank spotlight
  [688, 536], [912, 536], [670, 648], [932, 648],
  [746, 688], [858, 688], [800, 474], [728, 456], [872, 456],
  // Near the fortified North doors & wall screens
  [608, 286], [992, 286], [520, 276], [1080, 276],
  [800, 326], [744, 316], [856, 316],
  // South hall & benches
  [580, 892], [720, 940], [880, 940], [1010, 892],
  [360, 1044], [456, 1044], [1166, 1046], [1264, 1046],
];

/**
 * Pure circle-vs-AABB collision resolver with smooth sliding against walls
 * and furniture.
 */
export function resolveDormCollisions(x, y, radius = 11, colliders = DORM_COLLIDERS, bounds = DORM_FLOOR_BOUNDS) {
  let nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let ny = Math.max(bounds.minY + radius, Math.min(bounds.maxY - radius, y));

  // Two passes stabilize corner slides between adjacent bunks/crates
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const r = colliders[i];
      const closestX = Math.max(r.x, Math.min(nx, r.x + r.w));
      const closestY = Math.max(r.y, Math.min(ny, r.y + r.h));
      const dx = nx - closestX;
      const dy = ny - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          nx += (dx / dist) * push;
          ny += (dy / dist) * push;
        } else {
          // Center ended up inside box; eject to nearest edge
          const leftPen = nx - r.x;
          const rightPen = r.x + r.w - nx;
          const topPen = ny - r.y;
          const botPen = r.y + r.h - ny;
          const minPen = Math.min(leftPen, rightPen, topPen, botPen);
          if (minPen === leftPen) nx = r.x - radius;
          else if (minPen === rightPen) nx = r.x + r.w + radius;
          else if (minPen === topPen) ny = r.y - radius;
          else ny = r.y + r.h + radius;
        }
      }
    }
    nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, nx));
    ny = Math.max(bounds.minY + radius, Math.min(bounds.maxY - radius, ny));
  }

  return { x: nx, y: ny };
}

function drawSteelBunk(ctx, bunk) {
  const { x, y, w, h, side, tiers } = bunk;
  const colH = 110; // towering vertical height
  const topY = y + h - colH;

  // Floor contact drop shadow
  ctx.fillStyle = 'rgba(7, 9, 14, 0.56)';
  ctx.fillRect(x - 6, y + 10, w + 12, h + 4);
  ctx.fillStyle = 'rgba(7, 9, 14, 0.35)';
  ctx.fillRect(x + 2, y + h, w + 6, 12);

  // Back frame dark steel bars
  ctx.fillStyle = '#12131A';
  ctx.fillRect(x, topY, 8, colH);
  ctx.fillRect(x + w - 8, topY, 8, colH);
  ctx.fillStyle = '#334155';
  ctx.fillRect(x + 2, topY + 2, 4, colH - 4);
  ctx.fillRect(x + w - 6, topY + 2, 4, colH - 4);
  // Top highlight along steel uprights
  ctx.fillStyle = '#7C8EA6';
  ctx.fillRect(x + 2, topY + 2, 2, colH - 6);
  ctx.fillRect(x + w - 6, topY + 2, 2, colH - 6);

  // Horizontal steel truss connecting top of towering stack
  ctx.fillStyle = '#12131A';
  ctx.fillRect(x, topY, w, 6);
  ctx.fillStyle = '#475569';
  ctx.fillRect(x + 2, topY + 2, w - 4, 2);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(x + 2, topY + 2, w - 4, 1);

  // Draw 3 stacked industrial steel mattress decks (bottom -> top)
  const deckOffsets = [0, 32, 64]; // distance up from bottom deck
  for (let t = 0; t < tiers; t++) {
    const dy = y + 36 - deckOffsets[t];
    const deckH = 26;
    const seed = (x * 7 + y * 13 + t * 29) & 255;
    const pillowOnLeft = side === 'left' ? (seed % 3 !== 0) : (seed % 3 === 0);

    // Side safety rail / mattress shadow under deck
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(x + 4, dy + deckH, w - 8, 5);

    // Steel bed frame perimeter
    ctx.fillStyle = '#12131A';
    ctx.fillRect(x + 2, dy - 2, w - 4, deckH + 4);
    ctx.fillStyle = '#4B5563';
    ctx.fillRect(x + 4, dy, w - 8, deckH);
    // Steel rim highlight & bevel
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(x + 4, dy, w - 8, 2);
    ctx.fillStyle = '#2B3442';
    ctx.fillRect(x + 4, dy + deckH - 3, w - 8, 3);

    // White fitted bedsheet / mattress surface
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(x + 8, dy + 3, w - 16, deckH - 7);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(x + 8, dy + 3, w - 16, 3);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(x + 8, dy + deckH - 7, w - 16, 3);

    // Subtle mattress quilt line
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(x + 46, dy + 3, 2, deckH - 7);
    ctx.fillRect(x + 92, dy + 3, 2, deckH - 7);

    // Folded emerald-green Squid Game blanket (3-tone pixel shading!)
    const blkW = 54 + (seed % 14);
    const blkX = pillowOnLeft ? x + w - 10 - blkW : x + 10;
    ctx.fillStyle = '#12131A';
    ctx.fillRect(blkX - 1, dy + 2, blkW + 2, deckH - 5);
    ctx.fillStyle = '#008C52';
    ctx.fillRect(blkX, dy + 3, blkW, deckH - 7);
    ctx.fillStyle = '#00B86B';
    ctx.fillRect(blkX, dy + 3, blkW, 4);
    ctx.fillStyle = '#36E299';
    ctx.fillRect(blkX + 2, dy + 3, blkW - 4, 1);
    ctx.fillStyle = '#005A34';
    ctx.fillRect(blkX, dy + deckH - 7, blkW, 3);
    // White edge band on folded blanket
    const foldX = pillowOnLeft ? blkX + 2 : blkX + blkW - 6;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(foldX, dy + 3, 4, deckH - 7);

    // Crisp white pillow (3-tone shading)
    const pilX = pillowOnLeft ? x + 11 : x + w - 35;
    ctx.fillStyle = '#12131A';
    ctx.fillRect(pilX - 1, dy + 4, 26, 15);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(pilX, dy + 5, 24, 13);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pilX + 2, dy + 6, 18, 4);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(pilX, dy + 15, 24, 3);
    ctx.fillRect(pilX + 21, dy + 5, 3, 13);

    // Front steel safety guardrail on middle & top decks
    if (t >= 1) {
      ctx.fillStyle = '#12131A';
      ctx.fillRect(x + 26, dy + 16, w - 52, 4);
      ctx.fillStyle = '#64748B';
      ctx.fillRect(x + 28, dy + 17, w - 56, 2);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(x + 28, dy + 17, w - 56, 1);
      // Rail stanchions
      for (let sx = 32; sx <= w - 36; sx += 26) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x + sx, dy + 16, 3, 9);
      }
    }
  }

  // Front upright steel legs (drawn over mattress corners)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(x, topY + 22, 8, h + colH - 22 - (colH - h) + 2);
  ctx.fillRect(x + w - 8, topY + 22, 8, h + colH - 22 - (colH - h) + 2);
  ctx.fillStyle = '#475569';
  ctx.fillRect(x + 2, topY + 24, 4, h + 18);
  ctx.fillRect(x + w - 6, topY + 24, 4, h + 18);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(x + 2, topY + 24, 2, h + 16);
  ctx.fillRect(x + w - 6, topY + 24, 2, h + 16);

  // Industrial steel ladder facing the central hall aisle
  const ladX = side === 'left' ? x + w - 26 : x + 10;
  const ladTop = topY + 12;
  const ladBot = y + h - 8;
  ctx.fillStyle = '#12131A';
  ctx.fillRect(ladX, ladTop, 4, ladBot - ladTop);
  ctx.fillRect(ladX + 12, ladTop, 4, ladBot - ladTop);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(ladX + 1, ladTop + 1, 2, ladBot - ladTop - 2);
  ctx.fillRect(ladX + 13, ladTop + 1, 2, ladBot - ladTop - 2);
  for (let ry = ladTop + 8; ry < ladBot - 4; ry += 12) {
    ctx.fillStyle = '#12131A';
    ctx.fillRect(ladX + 2, ry - 1, 12, 4);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(ladX + 3, ry, 10, 2);
  }
}

function drawBench(ctx, b) {
  ctx.fillStyle = 'rgba(7, 9, 14, 0.45)';
  ctx.fillRect(b.x + 2, b.y + 6, b.w + 2, b.h + 2);
  // Steel legs
  ctx.fillStyle = '#12131A';
  ctx.fillRect(b.x + 6, b.y + 16, 8, 12);
  ctx.fillRect(b.x + b.w - 14, b.y + 16, 8, 12);
  ctx.fillStyle = '#64748B';
  ctx.fillRect(b.x + 8, b.y + 17, 4, 10);
  ctx.fillRect(b.x + b.w - 12, b.y + 17, 4, 10);
  // Seat plank (3-tone slate-wood)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(b.x, b.y, b.w, 18);
  ctx.fillStyle = '#526074';
  ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, 14);
  ctx.fillStyle = '#8596AE';
  ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, 3);
  ctx.fillStyle = '#364152';
  ctx.fillRect(b.x + 2, b.y + 13, b.w - 4, 3);
  // Plank seam
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(b.x + 2, b.y + 8, b.w - 4, 2);
}

function drawSupplyCrate(ctx, c) {
  const palettes = {
    olive: { hi: '#6D8C5B', mid: '#48603B', sh: '#2C3B24', trim: '#94A3B8' },
    steel: { hi: '#7B8DA3', mid: '#4C5B6E', sh: '#2B3442', trim: '#CBD5E1' },
    snack: { hi: '#FFE066', mid: '#D97706', sh: '#92400E', trim: '#F8FAFC' },
  };
  const pal = palettes[c.tone] || palettes.steel;

  ctx.fillStyle = 'rgba(7, 9, 14, 0.52)';
  ctx.fillRect(c.x + 3, c.y + 6, c.w, c.h);

  // Box outline
  ctx.fillStyle = '#12131A';
  ctx.fillRect(c.x, c.y, c.w, c.h);
  // Top face
  ctx.fillStyle = pal.hi;
  ctx.fillRect(c.x + 2, c.y + 2, c.w - 4, 12);
  ctx.fillStyle = pal.trim;
  ctx.fillRect(c.x + 4, c.y + 4, c.w - 8, 2);
  // Front face
  ctx.fillStyle = pal.mid;
  ctx.fillRect(c.x + 2, c.y + 14, c.w - 4, c.h - 16);
  ctx.fillStyle = pal.sh;
  ctx.fillRect(c.x + 2, c.y + c.h - 6, c.w - 4, 4);
  // Reinforcing straps & rivets
  ctx.fillStyle = '#12131A';
  ctx.fillRect(c.x + 9, c.y + 2, 3, c.h - 4);
  ctx.fillRect(c.x + c.w - 12, c.y + 2, 3, c.h - 4);
  ctx.fillStyle = pal.trim;
  ctx.fillRect(c.x + 10, c.y + 3, 1, c.h - 6);
  ctx.fillRect(c.x + c.w - 11, c.y + 3, 1, c.h - 6);

  if (c.tone === 'snack') {
    // Tiny retro milk/bread decal icon on snack box
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(c.x + 15, c.y + 19, 14, 8);
    ctx.fillStyle = '#00B86B';
    ctx.fillRect(c.x + 17, c.y + 21, 10, 4);
  }
}

function drawFortifiedDoorsBase(ctx) {
  const dx = 716;
  const dw = 168;
  const dy = 48;
  const dh = 140;

  // Thick concrete perimeter frame
  ctx.fillStyle = '#12131A';
  ctx.fillRect(dx - 16, dy - 16, dw + 32, dh + 16);
  ctx.fillStyle = '#3B485A';
  ctx.fillRect(dx - 12, dy - 12, dw + 24, dh + 12);
  ctx.fillStyle = '#5F718A';
  ctx.fillRect(dx - 12, dy - 12, dw + 24, 6);
  ctx.fillStyle = '#252E3B';
  ctx.fillRect(dx - 12, dy - 12, 6, dh + 12);
  ctx.fillRect(dx + dw + 6, dy - 12, 6, dh + 12);

  // Heavy steel double door leaves
  ctx.fillStyle = '#12131A';
  ctx.fillRect(dx, dy, dw, dh);
  ctx.fillStyle = '#2B3544';
  ctx.fillRect(dx + 3, dy + 3, 78, dh - 3);
  ctx.fillRect(dx + 87, dy + 3, 78, dh - 3);

  // Brushed bevel highlights & recessed steel panels
  for (const lx of [dx + 3, dx + 87]) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(lx, dy + 3, 78, 5);
    ctx.fillRect(lx, dy + 3, 4, dh - 3);
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(lx + 10, dy + 22, 58, 42);
    ctx.fillRect(lx + 10, dy + 74, 58, 50);
    ctx.fillStyle = '#38465A';
    ctx.fillRect(lx + 12, dy + 24, 54, 38);
    ctx.fillRect(lx + 12, dy + 76, 54, 46);
    // Steel bolts/rivets
    ctx.fillStyle = '#94A3B8';
    for (const ry of [12, 68, 128]) {
      ctx.fillRect(lx + 6, dy + ry, 2, 2);
      ctx.fillRect(lx + 70, dy + ry, 2, 2);
    }
    // Reinforced lock wheel / vertical push bar
    ctx.fillStyle = '#64748B';
    ctx.fillRect(lx + 36, dy + 90, 6, 18);
  }

  // Center armored seam
  ctx.fillStyle = '#090C12';
  ctx.fillRect(dx + 82, dy, 4, dh);

  // Floor hazard stripe threshold right in front of the double doors
  const hy = DORM_NORTH_WALL_H + 2;
  ctx.fillStyle = '#12131A';
  ctx.fillRect(dx - 10, hy, dw + 20, 20);
  for (let sx = dx - 8; sx < dx + dw + 8; sx += 16) {
    ctx.fillStyle = ((sx / 16) | 0) % 2 === 0 ? '#FFB800' : '#1E2430';
    ctx.fillRect(sx, hy + 2, 14, 14);
  }
  // Subtle inner metallic threshold strip
  ctx.fillStyle = '#475569';
  ctx.fillRect(dx - 8, hy + 16, dw + 16, 2);
}

/**
 * Draws a crisp 24x32 16-bit Pink-Jumpsuit Masked Guard directly onto the canvas.
 */
export function drawPinkGuard(ctx, gx, gy, { shape = 'triangle', armed = false, breathe = 0 } = {}) {
  const ox = Math.round(gx - 12);
  const oy = Math.round(gy - 30 + breathe);
  const pinkHi = '#FF4D94';
  const pinkMid = '#E11D74';
  const pinkSh = '#9E0B4E';
  const dark = '#12131A';

  // Soft shadow on floor
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(Math.round(gx - 9), Math.round(gy - 2), 18, 5);

  // Outline silhouette
  ctx.fillStyle = dark;
  ctx.fillRect(ox + 6, oy + 1, 12, 12);
  ctx.fillRect(ox + 4, oy + 12, 16, 13);
  ctx.fillRect(ox + 6, oy + 24, 5, 7);
  ctx.fillRect(ox + 13, oy + 24, 5, 7);

  // Hood
  ctx.fillStyle = pinkMid;
  ctx.fillRect(ox + 7, oy + 2, 10, 10);
  ctx.fillStyle = pinkHi;
  ctx.fillRect(ox + 7, oy + 2, 10, 2);
  ctx.fillRect(ox + 7, oy + 2, 2, 8);
  ctx.fillStyle = pinkSh;
  ctx.fillRect(ox + 15, oy + 4, 2, 8);

  // Black mesh mask visor
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(ox + 8, oy + 4, 8, 7);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(ox + 9, oy + 5, 6, 1);

  // Crisp white △ / ○ / □ emblem on mask
  ctx.fillStyle = '#FFFFFF';
  if (shape === 'circle') {
    ctx.fillRect(ox + 10, oy + 6, 4, 1);
    ctx.fillRect(ox + 10, oy + 9, 4, 1);
    ctx.fillRect(ox + 9, oy + 7, 1, 2);
    ctx.fillRect(ox + 14, oy + 7, 1, 2);
  } else if (shape === 'square') {
    ctx.fillRect(ox + 10, oy + 6, 4, 1);
    ctx.fillRect(ox + 10, oy + 9, 4, 1);
    ctx.fillRect(ox + 10, oy + 6, 1, 4);
    ctx.fillRect(ox + 13, oy + 6, 1, 4);
  } else {
    // Triangle
    ctx.fillRect(ox + 11, oy + 6, 2, 1);
    ctx.fillRect(ox + 10, oy + 7, 1, 2);
    ctx.fillRect(ox + 13, oy + 7, 1, 2);
    ctx.fillRect(ox + 9, oy + 9, 6, 1);
  }

  // Jumpsuit torso & shoulders
  ctx.fillStyle = pinkMid;
  ctx.fillRect(ox + 5, oy + 13, 14, 10);
  ctx.fillStyle = pinkHi;
  ctx.fillRect(ox + 5, oy + 13, 14, 2);
  ctx.fillRect(ox + 5, oy + 13, 2, 8);
  ctx.fillStyle = pinkSh;
  ctx.fillRect(ox + 17, oy + 14, 2, 9);
  // Zipper & belt
  ctx.fillStyle = dark;
  ctx.fillRect(ox + 11, oy + 13, 2, 9);
  ctx.fillRect(ox + 6, oy + 20, 12, 2);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(ox + 11, oy + 20, 2, 2);

  // Black gloves
  ctx.fillStyle = dark;
  ctx.fillRect(ox + 5, oy + 21, 3, 2);
  ctx.fillRect(ox + 16, oy + 21, 3, 2);

  // Legs & black boots
  ctx.fillStyle = pinkMid;
  ctx.fillRect(ox + 7, oy + 23, 4, 5);
  ctx.fillRect(ox + 13, oy + 23, 4, 5);
  ctx.fillStyle = pinkSh;
  ctx.fillRect(ox + 10, oy + 23, 1, 5);
  ctx.fillRect(ox + 16, oy + 23, 1, 5);
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(ox + 7, oy + 28, 4, 2);
  ctx.fillRect(ox + 13, oy + 28, 4, 2);

  // Optional rifle held diagonally across chest
  if (armed) {
    ctx.fillStyle = '#12131A';
    ctx.fillRect(ox + 6, oy + 17, 13, 3);
    ctx.fillRect(ox + 18, oy + 15, 4, 2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(ox + 7, oy + 18, 11, 1);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(ox + 18, oy + 15, 3, 1);
  }
}

/**
 * Builds the static 1600x1200 Dormitory Hall offscreen buffer once for 60fps rendering.
 */
export function buildDormitoryRoomBuffer() {
  const buf = makeCanvas(DORM_WORLD_W, DORM_WORLD_H);
  if (!buf) return null;
  const ctx = buf.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Outer perimeter void
  ctx.fillStyle = '#090C12';
  ctx.fillRect(0, 0, DORM_WORLD_W, DORM_WORLD_H);

  // === FLOOR (iconic industrial concrete-slate checkerboard tiles) ===
  const tile = 32;
  for (let ty = DORM_NORTH_WALL_H; ty < DORM_WORLD_H - DORM_SOUTH_WALL_H; ty += tile) {
    const r = Math.floor((ty - DORM_NORTH_WALL_H) / tile);
    for (let tx = DORM_WALL_L; tx < DORM_WALL_R; tx += tile) {
      const c = Math.floor((tx - DORM_WALL_L) / tile);
      const isAlt = (r + c) % 2 === 0;
      const hash = ((tx * 31 + ty * 17) ^ (r * 97 + c * 53)) & 255;

      // Rich muted industrial dormitory slate-stone (slightly brighter under main hall)
      const distCenter = Math.hypot(tx + 16 - DORM_CENTER.x, ty + 16 - DORM_CENTER.y);
      const nearHall = distCenter < 320;
      let fill = isAlt ? '#2B3445' : '#242C3B';
      if (nearHall) fill = isAlt ? '#333D50' : '#2A3344';
      ctx.fillStyle = fill;
      ctx.fillRect(tx, ty, tile, tile);

      // Subtle bevel highlight & mortar grout line
      ctx.fillStyle = nearHall ? '#3D485E' : '#323C4E';
      ctx.fillRect(tx, ty, tile - 1, 1);
      ctx.fillRect(tx, ty, 1, tile - 1);
      ctx.fillStyle = '#181E28';
      ctx.fillRect(tx, ty + tile - 1, tile, 1);
      ctx.fillRect(tx + tile - 1, ty, 1, tile);

      // Subtle concrete grain & worn floor scuffs
      if (hash % 5 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(tx + (hash % 18) + 4, ty + ((hash >> 2) % 18) + 4, 3, 2);
      }
      if (hash % 11 === 0) {
        ctx.fillStyle = 'rgba(7, 9, 14, 0.16)';
        ctx.fillRect(tx + ((hash >> 3) % 16) + 4, ty + ((hash >> 1) % 16) + 4, 5, 2);
      }
    }
  }

  // Painted aisle guide lines leading North to the Arena Doors
  ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
  ctx.fillRect(640, DORM_NORTH_WALL_H + 10, 4, 240);
  ctx.fillRect(956, DORM_NORTH_WALL_H + 10, 4, 240);
  // Central East-West cross aisle painted guide strip
  ctx.fillStyle = 'rgba(255, 184, 0, 0.14)';
  ctx.fillRect(240, 566, 1120, 4);
  ctx.fillRect(240, 616, 1120, 4);

  // Subtle brass-trimmed octagonal centerpiece medallion under the suspended Piggy Bank
  ctx.save();
  ctx.fillStyle = '#1E2532';
  ctx.beginPath();
  ctx.arc(DORM_CENTER.x, DORM_CENTER.y, 128, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6B5A32';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#283244';
  ctx.beginPath();
  ctx.arc(DORM_CENTER.x, DORM_CENTER.y, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9C7E3B';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Inner crisp tile grid cross
  ctx.fillStyle = 'rgba(255, 204, 77, 0.14)';
  ctx.fillRect(DORM_CENTER.x - 102, DORM_CENTER.y - 2, 204, 4);
  ctx.fillRect(DORM_CENTER.x - 2, DORM_CENTER.y - 102, 4, 204);
  ctx.restore();

  // Floor sector markings near bunk aisles (A-01 .. B-04)
  ctx.font = 'bold 10px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.fillText('SECTOR A', 256, 236);
  ctx.fillText('SECTOR B', 1344, 236);
  ctx.fillText('LOUNGE', 372, 968);
  ctx.fillText('SUPPLIES', 1214, 916);

  // === NORTH CONCRETE WALL ===
  ctx.fillStyle = '#1F2633';
  ctx.fillRect(0, 0, DORM_WORLD_W, DORM_NORTH_WALL_H);
  // Concrete upper band
  ctx.fillStyle = '#333F52';
  ctx.fillRect(DORM_WALL_L, 28, DORM_WALL_R - DORM_WALL_L, DORM_NORTH_WALL_H - 36);
  // Top structural shadow / ceiling molding
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, DORM_WORLD_W, 28);
  ctx.fillStyle = '#4A5970';
  ctx.fillRect(DORM_WALL_L, 28, DORM_WALL_R - DORM_WALL_L, 6);
  // Baseboard concrete molding
  ctx.fillStyle = '#212936';
  ctx.fillRect(DORM_WALL_L, DORM_NORTH_WALL_H - 18, DORM_WALL_R - DORM_WALL_L, 18);
  ctx.fillStyle = '#52637A';
  ctx.fillRect(DORM_WALL_L, DORM_NORTH_WALL_H - 18, DORM_WALL_R - DORM_WALL_L, 3);
  ctx.fillStyle = '#12131A';
  ctx.fillRect(DORM_WALL_L, DORM_NORTH_WALL_H - 2, DORM_WALL_R - DORM_WALL_L, 4);

  // Vertical concrete wall expansion seams & industrial steel I-beams
  for (let wx = DORM_WALL_L; wx <= DORM_WALL_R; wx += 188) {
    ctx.fillStyle = '#263040';
    ctx.fillRect(wx - 10, 28, 20, DORM_NORTH_WALL_H - 30);
    ctx.fillStyle = '#475569';
    ctx.fillRect(wx - 6, 28, 12, DORM_NORTH_WALL_H - 30);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(wx - 4, 28, 3, DORM_NORTH_WALL_H - 30);
  }

  // Painted tile/concrete seam lines across North wall
  ctx.fillStyle = 'rgba(18, 22, 30, 0.45)';
  ctx.fillRect(DORM_WALL_L, 84, DORM_WALL_R - DORM_WALL_L, 2);
  ctx.fillRect(DORM_WALL_L, 134, DORM_WALL_R - DORM_WALL_L, 2);

  // Wall shadow gradient falling onto top floor edge
  ctx.fillStyle = 'rgba(7, 9, 14, 0.34)';
  ctx.fillRect(DORM_WALL_L, DORM_NORTH_WALL_H, DORM_WALL_R - DORM_WALL_L, 16);
  ctx.fillStyle = 'rgba(7, 9, 14, 0.16)';
  ctx.fillRect(DORM_WALL_L, DORM_NORTH_WALL_H + 16, DORM_WALL_R - DORM_WALL_L, 12);

  // === SIDE & SOUTH WALLS ===
  ctx.fillStyle = '#1E2532';
  ctx.fillRect(0, 0, DORM_WALL_L, DORM_WORLD_H);
  ctx.fillRect(DORM_WALL_R, 0, DORM_WORLD_W - DORM_WALL_R, DORM_WORLD_H);
  ctx.fillRect(0, DORM_WORLD_H - DORM_SOUTH_WALL_H, DORM_WORLD_W, DORM_SOUTH_WALL_H);

  // Crisp inner wall rims
  ctx.fillStyle = '#4A5970';
  ctx.fillRect(DORM_WALL_L - 6, 0, 4, DORM_WORLD_H);
  ctx.fillRect(DORM_WALL_R + 2, 0, 4, DORM_WORLD_H);
  ctx.fillRect(0, DORM_WORLD_H - DORM_SOUTH_WALL_H, DORM_WORLD_W, 6);
  ctx.fillStyle = '#12131A';
  ctx.fillRect(DORM_WALL_L - 2, 0, 2, DORM_WORLD_H);
  ctx.fillRect(DORM_WALL_R, 0, 2, DORM_WORLD_H);
  ctx.fillRect(0, DORM_WORLD_H - DORM_SOUTH_WALL_H - 2, DORM_WORLD_W, 2);

  // === FORTIFIED NORTH ARENA ENTRANCE DOORS ===
  drawFortifiedDoorsBase(ctx);

  // === WALL-MOUNTED CONSOLE BASES ===
  // Intel Terminal pedestal (North-West wall)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(466, 174, 68, 36);
  ctx.fillStyle = '#334155';
  ctx.fillRect(468, 176, 64, 32);
  ctx.fillStyle = '#64748B';
  ctx.fillRect(468, 176, 64, 4);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(476, 184, 48, 14);
  // Keyboard keys on console ledge
  for (let kx = 480; kx < 520; kx += 6) {
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(kx, 187, 4, 3);
    ctx.fillRect(kx, 192, 4, 3);
  }

  // Prize Pool Wall Monitor casing (North-East wall)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(1020, 62, 160, 86);
  ctx.fillStyle = '#334155';
  ctx.fillRect(1024, 66, 152, 78);
  ctx.fillStyle = '#64748B';
  ctx.fillRect(1024, 66, 152, 4);
  // Lower small desk cabinet below prize monitor
  ctx.fillStyle = '#12131A';
  ctx.fillRect(1054, 176, 92, 30);
  ctx.fillStyle = '#334155';
  ctx.fillRect(1056, 178, 88, 26);
  ctx.fillStyle = '#64748B';
  ctx.fillRect(1056, 178, 88, 3);

  // Subtle decorative wall lights along North wall
  for (const lx of [280, 620, 980, 1320]) {
    ctx.fillStyle = '#12131A';
    ctx.fillRect(lx - 26, 42, 52, 12);
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(lx - 22, 45, 44, 6);
  }

  // === BUNK BEDS, BENCHES & CRATES ===
  for (let i = 0; i < DORM_BUNKS.length; i++) {
    drawSteelBunk(ctx, DORM_BUNKS[i]);
  }
  for (let i = 0; i < DORM_BENCHES.length; i++) {
    drawBench(ctx, DORM_BENCHES[i]);
  }
  for (let i = 0; i < DORM_CRATES.length; i++) {
    drawSupplyCrate(ctx, DORM_CRATES[i]);
  }

  return buf;
}

/**
 * Draws the live animated wall signs, neon △ ○ □ emblems over the fortified doors,
 * glowing Rules/Intel CRT terminal, Prize Pool / Leaderboard screen, and floor halos.
 */
export function drawDormDynamicProps(ctx, {
  nowMs = 0,
  secondsLeft = 15,
  prizePool = 0,
  nearbyStationId = null,
  stationFlashUntil = {},
}) {
  if (!ctx) return;
  const wallNow = Date.now();
  const pulse = Math.floor(nowMs / 420) % 2 === 0;
  const blink = Math.floor(nowMs / 180) % 2 === 0;

  // --- Neon △ ○ □ emblem sign above Fortified North Arena Doors ---
  const sx = 800;
  const sy = 22;
  const readySoon = secondsLeft <= 5;
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(sx - 66, sy - 6, 132, 26);
  ctx.fillStyle = readySoon ? '#00B86B' : '#FF2D7A';
  ctx.fillRect(sx - 66, sy - 6, 132, 2);
  ctx.fillRect(sx - 66, sy + 18, 132, 2);

  // Glow aura behind neon shapes
  ctx.fillStyle = readySoon ? 'rgba(0, 232, 135, 0.22)' : 'rgba(255, 45, 122, 0.22)';
  ctx.fillRect(sx - 62, sy - 2, 124, 18);

  const symColor = readySoon ? (pulse ? '#6EE7B7' : '#00B86B') : (pulse ? '#FF78AB' : '#FF2D7A');
  ctx.fillStyle = symColor;
  // Circle ○ (left)
  ctx.fillRect(sx - 44, sy + 1, 10, 2);
  ctx.fillRect(sx - 44, sy + 11, 10, 2);
  ctx.fillRect(sx - 46, sy + 3, 2, 8);
  ctx.fillRect(sx - 34, sy + 3, 2, 8);
  // Triangle △ (center)
  ctx.fillRect(sx - 2, sy + 1, 4, 2);
  ctx.fillRect(sx - 4, sy + 3, 2, 4);
  ctx.fillRect(sx + 2, sy + 3, 2, 4);
  ctx.fillRect(sx - 6, sy + 7, 2, 4);
  ctx.fillRect(sx + 4, sy + 7, 2, 4);
  ctx.fillRect(sx - 8, sy + 11, 16, 2);
  // Square □ (right)
  ctx.fillRect(sx + 34, sy + 1, 12, 2);
  ctx.fillRect(sx + 34, sy + 11, 12, 2);
  ctx.fillRect(sx + 34, sy + 3, 2, 8);
  ctx.fillRect(sx + 44, sy + 3, 2, 8);

  // Flanking door status beacon lamps
  const lampCol = readySoon ? (blink ? '#00E887' : '#047857') : (pulse ? '#FF1E42' : '#991B1B');
  ctx.fillStyle = '#12131A';
  ctx.fillRect(694, 100, 10, 14);
  ctx.fillRect(896, 100, 10, 14);
  ctx.fillStyle = lampCol;
  ctx.fillRect(696, 102, 6, 10);
  ctx.fillRect(898, 102, 6, 10);

  // --- Intel / Rules wall CRT screen (NW) ---
  const intelFlash = (stationFlashUntil.intel_terminal || 0) > wallNow;
  ctx.fillStyle = '#12131A';
  ctx.fillRect(466, 74, 68, 52);
  ctx.fillStyle = '#334155';
  ctx.fillRect(468, 76, 64, 48);
  ctx.fillStyle = intelFlash ? '#00E5FF' : '#082F49';
  ctx.fillRect(472, 80, 56, 36);
  // Scanline bars
  ctx.fillStyle = intelFlash ? '#FFFFFF' : '#00E5FF';
  ctx.fillRect(478, 86, 28, 3);
  ctx.fillRect(478, 93, 42, 3);
  ctx.fillRect(478, 100, pulse ? 24 : 38, 3);
  ctx.fillRect(478, 107, 18, 3);
  ctx.fillStyle = blink ? '#00B86B' : '#00E5FF';
  ctx.fillRect(520, 118, 6, 3);

  // --- Prize Pool / Leaderboard Wall Screen (NE) ---
  const prizeFlash = (stationFlashUntil.prize_screen || 0) > wallNow;
  ctx.fillStyle = prizeFlash ? '#2B2208' : '#0B1220';
  ctx.fillRect(1028, 70, 144, 70);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(1028, 70, 144, 2);
  ctx.fillRect(1028, 138, 144, 2);
  ctx.textAlign = 'center';
  ctx.font = 'bold 7px "Press Start 2P", monospace';
  ctx.fillStyle = '#FFE066';
  ctx.fillText('PRIZE POOL', 1100, 86);
  ctx.font = 'bold 11px "Press Start 2P", monospace';
  ctx.fillStyle = '#00E887';
  const poolText = `${Math.max(0, Math.round(prizePool)).toLocaleString()}`;
  ctx.fillText(poolText, 1100, 104);
  // Mini top 3 leaderboard bars
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(1042, 114, 116, 4);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(1042, 122, 92, 4);
  ctx.fillStyle = '#D97706';
  ctx.fillRect(1042, 130, 74, 4);

  // --- Interactive Station Floor Halo Rings & Floating [E] / TAP prompts ---
  for (let i = 0; i < DORM_STATIONS.length; i++) {
    const st = DORM_STATIONS[i];
    const isNear = nearbyStationId === st.id;
    ctx.save();
    ctx.globalAlpha = isNear ? (pulse ? 0.56 : 0.34) : (pulse ? 0.22 : 0.12);
    ctx.strokeStyle = st.accent;
    ctx.lineWidth = isNear ? 3 : 2;
    ctx.strokeRect(st.x - 28, st.y - 12, 56, 26);
    ctx.restore();

    if (isNear) {
      const bob = pulse ? 0 : -3;
      const py = st.y - 44 + bob;
      const text = `[E] ${st.label}`;
      const pw = Math.max(76, text.length * 6 + 14);
      ctx.fillStyle = '#000000';
      ctx.fillRect(st.x - pw / 2 - 2, py - 2, pw + 4, 19);
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(st.x - pw / 2, py, pw, 15);
      ctx.fillStyle = st.accent;
      ctx.fillRect(st.x - pw / 2, py, pw, 2);
      ctx.fillRect(st.x - pw / 2, py + 13, pw, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(text, st.x, py + 10);
      // Down pointer pip
      ctx.fillStyle = st.accent;
      ctx.fillRect(st.x - 2, py + 15, 4, 3);
    }
  }

  // --- Soft warm golden overhead spotlight projected onto the central floor ---
  const glowPulse = 0.16 + Math.sin(nowMs * 0.0022) * 0.035;
  ctx.save();
  const grad = ctx.createRadialGradient(
    DORM_CENTER.x, DORM_CENTER.y, 12,
    DORM_CENTER.x, DORM_CENTER.y, 134
  );
  grad.addColorStop(0, `rgba(255, 224, 102, ${(glowPulse * 1.45).toFixed(3)})`);
  grad.addColorStop(0.65, `rgba(255, 184, 0, ${(glowPulse * 0.55).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(255, 184, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(DORM_CENTER.x, DORM_CENTER.y, 134, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Soft translucent shadow directly beneath suspended Piggy Bank
  const bobShadow = Math.sin(nowMs * 0.0026) * 4;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(DORM_CENTER.x, DORM_CENTER.y + 4, 48 + bobShadow * 0.5, 20, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws the iconic suspended translucent glass Golden Piggy Bank centerpiece
 * filled with glowing gold $CLICK coins scaling with `prizePool`.
 * Drawn overhead after actors so players can walk right beneath its glow!
 */
export function drawSuspendedPiggyBank(ctx, { nowMs = 0, prizePool = 0 } = {}) {
  if (!ctx) return;
  const bob = Math.round(Math.sin(nowMs * 0.0026) * 4);
  const cx = DORM_CENTER.x;
  const cy = DORM_CENTER.y - 78 + bob;

  // Faint overhead spotlight cone descending from ceiling rafters
  ctx.save();
  const coneGrad = ctx.createLinearGradient(cx, cy - 110, cx, DORM_CENTER.y + 20);
  coneGrad.addColorStop(0, 'rgba(255, 238, 150, 0.20)');
  coneGrad.addColorStop(0.7, 'rgba(255, 200, 50, 0.07)');
  coneGrad.addColorStop(1, 'rgba(255, 184, 0, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy - 110);
  ctx.lineTo(cx + 26, cy - 110);
  ctx.lineTo(cx + 128, DORM_CENTER.y + 20);
  ctx.lineTo(cx - 128, DORM_CENTER.y + 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Steel suspension cables leading up out of frame
  ctx.fillStyle = '#12131A';
  ctx.fillRect(cx - 24, cy - 130, 4, 98);
  ctx.fillRect(cx + 20, cy - 130, 4, 98);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(cx - 23, cy - 130, 2, 98);
  ctx.fillRect(cx + 21, cy - 130, 2, 98);

  // Brass mounting brackets on glass back
  ctx.fillStyle = '#12131A';
  ctx.fillRect(cx - 28, cy - 34, 12, 8);
  ctx.fillRect(cx + 16, cy - 34, 12, 8);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(cx - 26, cy - 32, 8, 4);
  ctx.fillRect(cx + 18, cy - 32, 8, 4);

  // Piggy Bank pixel body silhouette (rounded 88x56 crystal glass dome)
  const bx = cx - 44;
  const by = cy - 28;
  const bw = 88;
  const bh = 56;

  // Curly golden tail (left)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx - 10, cy - 6, 12, 12);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(bx - 8, cy - 4, 8, 8);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(bx - 6, cy - 2, 4, 4);

  // Glass ears
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx + 54, by - 10, 14, 12);
  ctx.fillRect(bx + 42, by - 6, 12, 8);
  ctx.fillStyle = '#BAE6FD';
  ctx.fillRect(bx + 56, by - 8, 10, 8);
  ctx.fillStyle = '#FFF3B0';
  ctx.fillRect(bx + 58, by - 6, 6, 4);

  // Short glass hooves / legs
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx + 18, by + bh - 2, 12, 10);
  ctx.fillRect(bx + 54, by + bh - 2, 12, 10);
  ctx.fillStyle = '#7DD3FC';
  ctx.fillRect(bx + 20, by + bh - 2, 8, 8);
  ctx.fillRect(bx + 56, by + bh - 2, 8, 8);
  ctx.fillStyle = '#D97706';
  ctx.fillRect(bx + 20, by + bh + 2, 8, 4);
  ctx.fillRect(bx + 56, by + bh + 2, 8, 4);

  // Main glass body outline
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx - 2, by + 6, bw + 4, bh - 12);
  ctx.fillRect(bx + 6, by - 2, bw - 12, bh + 4);
  ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

  // Translucent dark-gold/sky tinted interior
  ctx.fillStyle = 'rgba(20, 32, 52, 0.72)';
  ctx.fillRect(bx + 4, by + 4, bw - 8, bh - 8);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
  ctx.fillRect(bx + 2, by + 8, bw - 4, bh - 16);
  ctx.fillRect(bx + 8, by + 2, bw - 16, bh - 4);

  // Dynamic glowing gold $CLICK coins filling the glass belly (scales with prizePool!)
  const poolNorm = Math.max(0.28, Math.min(1, Math.log10(Math.max(50, prizePool + 50)) / 4.2));
  const fillRows = Math.max(2, Math.round(poolNorm * 6));
  const shimmerTick = Math.floor(nowMs / 240);
  for (let row = 0; row < fillRows; row++) {
    const ry = by + bh - 10 - row * 6;
    const margin = row === 0 ? 10 : row >= 4 ? 14 : 8;
    for (let rx = bx + margin; rx <= bx + bw - margin - 10; rx += 9) {
      const glint = ((rx + row * 7 + shimmerTick * 3) % 13) === 0;
      ctx.fillStyle = '#12131A';
      ctx.fillRect(rx - 1, ry - 1, 9, 7);
      ctx.fillStyle = glint ? '#FFFFFF' : (row >= fillRows - 1 ? '#FFE066' : '#FFB800');
      ctx.fillRect(rx, ry, 7, 5);
      ctx.fillStyle = '#D97706';
      ctx.fillRect(rx, ry + 4, 7, 1);
      if (!glint) {
        ctx.fillStyle = '#FFF3B0';
        ctx.fillRect(rx + 1, ry, 3, 2);
      }
    }
  }

  // Translucent glossy glass highlight sheen across belly
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fillRect(bx + 12, by + 6, 22, 4);
  ctx.fillRect(bx + 8, by + 10, 8, 12);
  ctx.fillRect(bx + 24, by + 12, 4, 6);
  // Subtle lower rim reflection
  ctx.fillStyle = 'rgba(125, 211, 252, 0.32)';
  ctx.fillRect(bx + 14, by + bh - 6, bw - 28, 3);

  // Coin slot brass plate on top back
  ctx.fillStyle = '#12131A';
  ctx.fillRect(cx - 12, by - 2, 24, 6);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(cx - 10, by, 20, 2);

  // Cute snout (right side)
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx + bw - 2, cy - 8, 16, 22);
  ctx.fillStyle = '#FFD166';
  ctx.fillRect(bx + bw, cy - 6, 12, 18);
  ctx.fillStyle = '#FFF3B0';
  ctx.fillRect(bx + bw, cy - 6, 10, 3);
  ctx.fillStyle = '#92400E';
  ctx.fillRect(bx + bw + 4, cy, 3, 6);
  ctx.fillRect(bx + bw + 8, cy, 3, 6);

  // Glass bead eye
  ctx.fillStyle = '#12131A';
  ctx.fillRect(bx + bw - 18, cy - 12, 6, 6);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx + bw - 17, cy - 11, 2, 2);

  // Floating subtle golden sparkle pixels around Piggy Bank
  const spPhase = Math.floor(nowMs / 280) % 4;
  const sparkles = [
    [cx - 56, cy - 18],
    [cx + 62, cy - 22],
    [cx - 48, cy + 20],
    [cx + 50, cy + 18],
  ];
  const sp = sparkles[spPhase];
  ctx.fillStyle = '#FFF3B0';
  ctx.fillRect(sp[0], sp[1] - 4, 2, 10);
  ctx.fillRect(sp[0] - 4, sp[1], 10, 2);

  // Crisp compact golden prize readout badge suspended beneath the Piggy Bank
  const label = `$CLICK POOL: ${Math.max(0, Math.round(prizePool)).toLocaleString()}`;
  const lw = Math.max(106, label.length * 6 + 14);
  const ly = by + bh + 12;
  ctx.fillStyle = '#000000';
  ctx.fillRect(cx - lw / 2 - 2, ly - 2, lw + 4, 18);
  ctx.fillStyle = '#141108';
  ctx.fillRect(cx - lw / 2, ly, lw, 14);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(cx - lw / 2, ly, lw, 2);
  ctx.fillRect(cx - lw / 2, ly + 12, lw, 2);
  ctx.fillStyle = '#FFE066';
  ctx.font = 'bold 6px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, ly + 10);
}
