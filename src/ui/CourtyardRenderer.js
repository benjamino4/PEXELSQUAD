/**
 * CourtyardRenderer.js — Crisp retro pixel-art renderer for the iconic
 * "Red Light, Green Light" outdoor courtyard set (giant warehouse painted wall
 * skybox, flat-shaded clouds & pastel hills, sandstone perimeter walls, sunlit
 * sandy dirt with pebbles & footprints, gnarled giant dead tree, flanking
 * pink-jumpsuit masked guards with rifles/scanners, and white-and-red chalk
 * finish/start lines).
 *
 * All heavy textures are pre-rendered into offscreen canvases once and disposed
 * cleanly on screen unmount for locked 60 FPS even on low-end devices.
 */

export const COURTYARD_PALETTE = {
  skyTop: '#56AEE4',
  skyMid: '#68B8E8',
  skyHorizon: '#9BD4F2',
  cloudLight: '#FFFFFF',
  cloudShade: '#D7EDF9',
  hillFar: '#A3CCA8',
  hillMid: '#86B48E',
  hillWarm: '#CBB496',
  wallBase: '#D8C8B4',
  wallLight: '#EDE1D1',
  wallMid: '#C0AE97',
  wallShade: '#9B8770',
  wallMortar: '#766452',
  wallOutline: '#2B221A',
  sandBase: '#DFB473',
  sandDark: '#C79856',
  sandLight: '#ECC78C',
  sandHighlight: '#F5DAA6',
  pebbleMid: '#A68358',
  pebbleDark: '#7F603D',
  chalkWhite: '#F8F4EA',
  chalkRed: '#E63946',
  chalkRedDark: '#B32430',
  barkDark: '#3A281E',
  barkMid: '#5E4231',
  barkLight: '#805E47',
  barkOutline: '#1E140E',
  guardPink: '#EC2F78',
  guardPinkHi: '#FF639D',
  guardPinkSh: '#A81D53',
};

const P = COURTYARD_PALETTE;

// Deterministic hash for repeatable sand grain, pebbles, and footprints
function hash2d(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * 256×256 seamless pixel-art sunlit golden-tan sand courtyard tile.
 * Includes grain dithering, scattered pebbles, dry streaks, and faint footprints.
 */
function createSandTileCanvas() {
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;

  // Base golden-tan dirt
  ctx.fillStyle = P.sandBase;
  ctx.fillRect(0, 0, size, size);

  // Broad soft sun-dappled sand patches (4px pixel clusters)
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      const h = hash2d(x, y) % 100;
      if (h < 18) {
        ctx.fillStyle = P.sandLight;
        ctx.fillRect(x, y, 6, 4);
        ctx.fillRect(x + 2, y + 4, 4, 2);
      } else if (h < 35) {
        ctx.fillStyle = P.sandDark;
        ctx.fillRect(x, y, 6, 4);
      }
    }
  }

  // Fine pixel grain specks (2px crisp pixels)
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const h = hash2d(x + 91, y + 37) % 120;
      if (h < 8) {
        ctx.fillStyle = P.sandHighlight;
        ctx.fillRect(x, y, 2, 2);
      } else if (h < 18) {
        ctx.fillStyle = P.sandDark;
        ctx.fillRect(x, y, 2, 2);
      } else if (h < 22) {
        ctx.fillStyle = P.sandLight;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  // Faint horizontal wind ripples across the sand
  ctx.fillStyle = P.sandDark;
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 14; i++) {
    const h = hash2d(i * 17, 503);
    const rx = (h % (size - 28)) | 0;
    const ry = ((h >>> 8) % size) | 0;
    const rw = 10 + (h % 16);
    ctx.fillRect(rx, ry, rw, 2);
  }
  ctx.globalAlpha = 1;

  // Scattered small pebbles with light top bevel & tiny shadow
  const pebbles = [
    [22, 30], [74, 18], [134, 46], [198, 28], [238, 66],
    [48, 92], [110, 108], [176, 98], [218, 134], [18, 152],
    [82, 174], [150, 160], [202, 198], [44, 224], [122, 236],
    [186, 240], [244, 210], [64, 138],
  ];
  for (let i = 0; i < pebbles.length; i++) {
    const [px, py] = pebbles[i];
    const big = i % 3 === 0;
    ctx.fillStyle = P.pebbleDark;
    ctx.fillRect(px + 1, py + (big ? 3 : 2), big ? 5 : 3, 2);
    ctx.fillStyle = P.pebbleMid;
    ctx.fillRect(px, py, big ? 5 : 3, big ? 3 : 2);
    ctx.fillStyle = P.sandHighlight;
    ctx.fillRect(px, py, big ? 3 : 2, 1);
  }

  // Subtle faint shoe footprints headed up toward the finish line
  ctx.fillStyle = P.sandDark;
  ctx.globalAlpha = 0.36;
  const tracks = [
    [60, 212], [66, 196], [60, 180], [66, 164],
    [184, 110], [190, 94], [184, 78], [190, 62],
    [126, 244], [132, 228],
  ];
  for (let i = 0; i < tracks.length; i++) {
    const [fx, fy] = tracks[i];
    ctx.fillRect(fx, fy, 4, 6);
    ctx.fillRect(fx + 1, fy + 8, 2, 2);
  }
  ctx.globalAlpha = 1;

  return c;
}

/**
 * Iconic flat-shaded painted warehouse sky backdrop spanning the top of the
 * arena behind the finish line (0..skyH), complete with painted wall seams,
 * crisp pixel clouds, pastel distant hills, and a low sandstone retaining wall.
 */
function createSkyBackdropTileCanvas(skyH = 200) {
  const tileW = 640;
  const c = makeCanvas(tileW, skyH);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;

  // Vertical stepped pixel sky-blue painted wall gradient
  const horizonY = skyH - 54;
  ctx.fillStyle = P.skyTop;
  ctx.fillRect(0, 0, tileW, Math.round(horizonY * 0.36));
  ctx.fillStyle = P.skyMid;
  ctx.fillRect(0, Math.round(horizonY * 0.36), tileW, Math.round(horizonY * 0.42));
  ctx.fillStyle = P.skyHorizon;
  ctx.fillRect(0, Math.round(horizonY * 0.78), tileW, horizonY - Math.round(horizonY * 0.78) + 12);

  // Subtle giant warehouse soundstage vertical panel seams (tells the Squid Game set story!)
  ctx.fillStyle = 'rgba(42, 92, 130, 0.14)';
  for (let x = 0; x < tileW; x += 128) {
    ctx.fillRect(x, 0, 2, horizonY);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let x = 2; x < tileW; x += 128) {
    ctx.fillRect(x, 0, 1, horizonY);
  }

  // Soft flat-shaded painted pixel clouds
  const drawCloud = (cx, cy, w) => {
    const h = Math.max(12, Math.round(w * 0.28));
    // Crisp flat cloud shadow base
    ctx.fillStyle = P.cloudShade;
    ctx.fillRect(cx + 4, cy + h - 4, w - 8, 6);
    ctx.fillRect(cx, cy + h - 8, w, 6);
    // Main white pixel puffs
    ctx.fillStyle = P.cloudLight;
    ctx.fillRect(cx, cy + h - 10, w, 6);
    ctx.fillRect(cx + 8, cy + 4, w - 16, h - 10);
    ctx.fillRect(cx + Math.round(w * 0.2), cy, Math.round(w * 0.34), 8);
    ctx.fillRect(cx + Math.round(w * 0.52), cy + 2, Math.round(w * 0.24), 6);
  };

  drawCloud(28, 22, 96);
  drawCloud(204, 14, 120);
  drawCloud(392, 28, 88);
  drawCloud(516, 16, 108);

  // Subtle secondary wispy flat clouds lower near horizon
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(130, 66, 56, 4);
  ctx.fillRect(140, 62, 34, 4);
  ctx.fillRect(318, 72, 62, 4);
  ctx.fillRect(332, 68, 32, 4);
  ctx.fillRect(468, 62, 48, 4);

  // Distant pastel hills along the painted wall (stepped pixel ridges)
  const hillBase = skyH - 42;
  ctx.fillStyle = P.hillFar;
  for (let x = 0; x < tileW; x += 8) {
    const wave =
      Math.sin((x / tileW) * Math.PI * 2 * 2) * 16 +
      Math.sin((x / tileW) * Math.PI * 2 * 4 + 0.8) * 6;
    const top = Math.round((hillBase - 28 - wave) / 4) * 4;
    ctx.fillRect(x, top, 8, hillBase - top + 6);
  }

  // Midground muted sage pastel hills
  ctx.fillStyle = P.hillMid;
  for (let x = 0; x < tileW; x += 8) {
    const wave =
      Math.sin((x / tileW) * Math.PI * 2 * 3 + 1.4) * 11 +
      Math.cos((x / tileW) * Math.PI * 2 * 5) * 4;
    const top = Math.round((hillBase - 14 - wave) / 4) * 4;
    ctx.fillRect(x, top, 8, hillBase - top + 6);
  }

  // Low sandy ridge right behind the retaining wall
  ctx.fillStyle = P.hillWarm;
  ctx.fillRect(0, hillBase - 4, tileW, 8);

  // Low sandstone retaining wall & top cap anchoring sky wall to the dirt courtyard
  const wallTop = skyH - 36;
  const wallHeight = 36;

  // Outline & sunlit coping ledge
  ctx.fillStyle = P.wallOutline;
  ctx.fillRect(0, wallTop - 2, tileW, 2);
  ctx.fillStyle = P.wallLight;
  ctx.fillRect(0, wallTop, tileW, 6);
  ctx.fillStyle = P.wallMid;
  ctx.fillRect(0, wallTop + 6, tileW, 2);

  // Sandstone concrete block courses
  ctx.fillStyle = P.wallBase;
  ctx.fillRect(0, wallTop + 8, tileW, wallHeight - 10);
  // Subtle lower wall shadow
  ctx.fillStyle = P.wallMid;
  ctx.fillRect(0, wallTop + 26, tileW, 8);
  ctx.fillStyle = P.wallOutline;
  ctx.fillRect(0, skyH - 2, tileW, 2);

  // Staggered pixel mortar seams
  ctx.fillStyle = P.wallMortar;
  ctx.fillRect(0, wallTop + 20, tileW, 2);
  for (let x = 0; x < tileW; x += 64) {
    ctx.fillRect(x, wallTop + 8, 2, 12);
    ctx.fillRect(x + 32, wallTop + 22, 2, 12);
    // Tiny weathered pixel speckle on blocks
    ctx.fillStyle = P.wallShade;
    ctx.fillRect(x + 12, wallTop + 12, 4, 2);
    ctx.fillRect(x + 44, wallTop + 26, 6, 2);
    ctx.fillStyle = P.wallMortar;
  }

  // Ground shadow where retaining wall meets the dirt sand
  ctx.fillStyle = 'rgba(72, 48, 24, 0.24)';
  ctx.fillRect(0, skyH - 2, tileW, 2);

  return c;
}

/**
 * Tall gnarled pixel-art dead tree centered directly behind the finish line & Watcher Doll.
 * 192×176 logical pixels (drawn crisp with nearest-neighbor scaling).
 */
function createGiantDeadTreeCanvas() {
  const w = 192;
  const h = 176;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;

  const px = (x, y, rw, rh, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh));
  };

  // Helper to plot chunky pixelated tapered branch segments
  const drawBranch = (x0, y0, x1, y1, rStart, rEnd) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const n = Math.max(4, Math.ceil(steps / 3));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = Math.round((x0 + (x1 - x0) * t) / 2) * 2;
      const cy = Math.round((y0 + (y1 - y0) * t) / 2) * 2;
      const r = Math.max(2, Math.round(rStart + (rEnd - rStart) * t));
      // Deep outline pass
      px(cx - r - 2, cy - r - 2, r * 2 + 4, r * 2 + 4, P.barkOutline);
    }
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = Math.round((x0 + (x1 - x0) * t) / 2) * 2;
      const cy = Math.round((y0 + (y1 - y0) * t) / 2) * 2;
      const r = Math.max(2, Math.round(rStart + (rEnd - rStart) * t));
      px(cx - r, cy - r, r * 2, r * 2, P.barkDark);
      px(cx - r + 2, cy - r, Math.max(2, r * 2 - 4), Math.max(2, r * 2 - 2), P.barkMid);
      // Warm sunlit left-top rim highlight
      if (r >= 2) {
        px(cx - r + 2, cy - r, Math.max(2, Math.floor(r * 0.85)), Math.max(2, r), P.barkLight);
      }
    }
  };

  // Soft wide grounded tree shadow across the base dirt
  ctx.fillStyle = 'rgba(72, 48, 22, 0.28)';
  px(34, h - 18, 124, 16, 'rgba(72, 48, 22, 0.24)');
  px(48, h - 22, 96, 20, 'rgba(72, 48, 22, 0.20)');

  // Gnarled buttress roots gripping the sand
  drawBranch(88, h - 42, 46, h - 12, 10, 4);
  drawBranch(104, h - 42, 148, h - 12, 10, 4);
  drawBranch(78, h - 34, 62, h - 10, 8, 3);
  drawBranch(114, h - 34, 130, h - 10, 8, 3);

  // Main sprawling gnarled branches reaching into the painted sky
  // Far-left main limb
  drawBranch(86, 86, 44, 52, 9, 5);
  drawBranch(44, 52, 12, 34, 5, 2);
  drawBranch(44, 52, 32, 16, 4, 2);
  drawBranch(62, 66, 24, 70, 5, 2);

  // Upper-left crown limb
  drawBranch(90, 74, 68, 36, 8, 4);
  drawBranch(68, 36, 52, 12, 4, 2);
  drawBranch(68, 36, 82, 10, 4, 2);

  // Center crown limb
  drawBranch(96, 68, 98, 22, 7, 3);
  drawBranch(98, 34, 114, 10, 3, 2);

  // Upper-right crown limb
  drawBranch(102, 74, 128, 38, 8, 4);
  drawBranch(128, 38, 144, 14, 4, 2);
  drawBranch(128, 38, 118, 18, 3, 2);

  // Far-right main limb
  drawBranch(106, 86, 150, 54, 9, 5);
  drawBranch(150, 54, 180, 34, 5, 2);
  drawBranch(150, 54, 166, 20, 4, 2);
  drawBranch(130, 68, 168, 74, 5, 2);

  // Main thick twisted trunk over branch bases
  drawBranch(96, h - 18, 96, 66, 18, 11);

  // Vertical bark crevices & knots on trunk
  px(86, 98, 2, 44, P.barkOutline);
  px(98, 84, 2, 58, P.barkOutline);
  px(108, 104, 2, 36, P.barkOutline);
  px(90, 112, 6, 8, P.barkOutline);
  px(92, 114, 2, 4, P.barkDark);
  px(82, 86, 4, 28, P.barkLight);

  // Tiny sparse dry dead leaves/twigs clinging to outer branches
  const twigs = [
    [16, 30], [30, 14], [50, 10], [80, 8], [114, 8],
    [144, 12], [166, 18], [178, 32], [22, 68], [168, 72],
    [40, 42], [154, 44], [94, 16], [62, 24], [134, 26],
  ];
  for (let i = 0; i < twigs.length; i++) {
    const [tx, ty] = twigs[i];
    px(tx, ty, 4, 4, i % 2 === 0 ? '#9B7646' : '#B58E58');
    px(tx + 2, ty - 2, 2, 2, '#C8A36A');
  }

  return c;
}

/**
 * Detailed 24×32 crisp pixel-art Pink Jumpsuit Masked Guard holding a rifle / motion scanner.
 */
function createDetailedGuardCanvas(shape = 'triangle', holdingSide = 'right') {
  const w = 24;
  const h = 32;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;

  const px = (x, y, rw, rh, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, rw, rh);
  };

  // Boots shadow / ground contact
  px(6, 29, 12, 3, 'rgba(0,0,0,0.28)');

  // Black outline silhouette for crisp readability against sunlit sand
  px(7, 2, 10, 12, '#000000'); // hood outline
  px(6, 4, 12, 8, '#000000');
  px(5, 13, 14, 10, '#000000'); // torso + arms
  px(6, 23, 5, 8, '#000000'); // left leg
  px(13, 23, 5, 8, '#000000'); // right leg

  // Hood pink body
  px(7, 3, 10, 9, P.guardPink);
  px(8, 2, 8, 2, P.guardPinkHi);
  px(7, 10, 10, 2, P.guardPinkSh);

  // Black fencing mask visor
  px(8, 4, 8, 7, '#0E1118');
  px(7, 5, 10, 5, '#0E1118');
  // Subtle mesh shading
  px(8, 5, 2, 1, '#1E2430');

  // Crisp white shape glyph (△ / □ / ○)
  ctx.fillStyle = '#FFFFFF';
  if (shape === 'triangle') {
    px(11, 5, 2, 1, '#FFFFFF');
    px(10, 6, 4, 1, '#FFFFFF');
    px(9, 7, 1, 1, '#FFFFFF');
    px(14, 7, 1, 1, '#FFFFFF');
    px(9, 8, 6, 1, '#FFFFFF');
  } else if (shape === 'square') {
    px(9, 5, 6, 1, '#FFFFFF');
    px(9, 6, 1, 3, '#FFFFFF');
    px(14, 6, 1, 3, '#FFFFFF');
    px(9, 9, 6, 1, '#FFFFFF');
  } else {
    px(10, 5, 4, 1, '#FFFFFF');
    px(9, 6, 1, 3, '#FFFFFF');
    px(14, 6, 1, 3, '#FFFFFF');
    px(10, 9, 4, 1, '#FFFFFF');
  }

  // Torso jumpsuit
  px(6, 13, 12, 10, P.guardPink);
  px(7, 13, 10, 2, P.guardPinkHi); // shoulder highlight
  px(11, 13, 2, 7, '#7D153D'); // zipper
  // Black waist belt + buckle
  px(6, 20, 12, 2, '#10141C');
  px(11, 20, 2, 2, '#8F9BBF');

  // Legs + black combat boots
  px(7, 22, 4, 6, P.guardPink);
  px(13, 22, 4, 6, P.guardPink);
  px(15, 22, 2, 6, P.guardPinkSh);
  px(7, 28, 4, 2, '#12161E');
  px(13, 28, 4, 2, '#12161E');

  // Black gloves
  px(5, 19, 3, 2, '#12161E');
  px(16, 19, 3, 2, '#12161E');

  // Rifle / motion scanner angled across torso
  if (holdingSide === 'right') {
    px(4, 18, 16, 2, '#000000');
    px(5, 18, 14, 1, '#2D3748');
    px(15, 16, 6, 2, '#141923'); // barrel angled toward front/center
    px(19, 15, 3, 2, '#000000');
    px(19, 15, 2, 1, '#4A5568'); // barrel tip highlight
    px(12, 16, 3, 2, '#1E2430'); // scope / scanner box
    px(13, 16, 1, 1, '#00E5FF'); // scanner pip
    px(17, 19, 2, 3, '#10141C'); // magazine
  } else {
    px(4, 18, 16, 2, '#000000');
    px(5, 18, 14, 1, '#2D3748');
    px(3, 16, 6, 2, '#141923');
    px(2, 15, 3, 2, '#000000');
    px(3, 15, 2, 1, '#4A5568');
    px(9, 16, 3, 2, '#1E2430');
    px(10, 16, 1, 1, '#00E5FF');
    px(5, 19, 2, 3, '#10141C');
  }

  return c;
}

/**
 * Crisp thick white-and-red painted chalk finish line stretching across the dirt courtyard.
 */
function createCourtyardFinishLineCanvas(worldW = 2400) {
  const h = 28;
  const c = makeCanvas(worldW, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;

  // Soft pressed dirt rim beneath chalk paint
  ctx.fillStyle = 'rgba(138, 96, 42, 0.45)';
  ctx.fillRect(0, 2, worldW, h - 4);

  // Outer crisp white chalk top & bottom borders
  ctx.fillStyle = P.chalkWhite;
  ctx.fillRect(0, 4, worldW, 4);
  ctx.fillRect(0, h - 8, worldW, 4);

  // Thick alternating white and red painted chalk center band
  const segW = 36;
  for (let x = 0; x < worldW; x += segW) {
    const isRed = ((x / segW) | 0) % 2 === 0;
    ctx.fillStyle = isRed ? P.chalkRed : P.chalkWhite;
    ctx.fillRect(x, 8, segW, h - 16);
    if (isRed) {
      ctx.fillStyle = P.chalkRedDark;
      ctx.fillRect(x, h - 10, segW, 2);
    }
  }

  // Authentic pixel chalk speckle & slight sand wear notches along edges
  for (let x = 0; x < worldW; x += 12) {
    const hVal = hash2d(x, 777) % 100;
    if (hVal < 36) {
      ctx.fillStyle = P.chalkWhite;
      ctx.fillRect(x, 2, 4, 2);
      ctx.fillRect(x + 4, h - 4, 4, 2);
    } else if (hVal < 58) {
      // Tiny dirt scuff chip through the painted edge
      ctx.fillStyle = P.sandBase;
      ctx.fillRect(x + 2, 4, 4, 2);
      ctx.fillRect(x + 6, h - 6, 4, 2);
    }
  }

  // Bold red marker end-blocks anchored against left & right sandstone walls
  ctx.fillStyle = P.chalkRed;
  ctx.fillRect(28, 0, 14, h);
  ctx.fillRect(worldW - 42, 0, 14, h);
  ctx.fillStyle = '#000000';
  ctx.fillRect(28, 0, 2, h);
  ctx.fillRect(worldW - 30, 0, 2, h);

  return c;
}

/**
 * Draw tall sunlit sandstone/concrete perimeter walls along left, right, bottom,
 * and top rim (with soft grounded shadow cast onto the sand).
 */
export function drawSandstoneWalls(ctx, worldW, worldH, camLeft, camTop, viewW, viewH, skyH = 0) {
  const t = 32; // tall thick perimeter wall frame
  const camRight = camLeft + viewW;
  const camBottom = camTop + viewH;

  // Left vertical sandstone wall
  if (camLeft < t + 28) {
    const yStart = Math.max(0, Math.floor(camTop / 32) * 32);
    const yEnd = Math.min(worldH, Math.ceil(camBottom / 32) * 32 + 32);

    // Cast warm shadow on sand courtyard beside the left wall
    ctx.fillStyle = 'rgba(72, 48, 22, 0.20)';
    ctx.fillRect(t, Math.max(skyH, yStart), 16, Math.max(0, yEnd - Math.max(skyH, yStart)));
    ctx.fillStyle = 'rgba(72, 48, 22, 0.10)';
    ctx.fillRect(t + 16, Math.max(skyH, yStart), 10, Math.max(0, yEnd - Math.max(skyH, yStart)));

    // Main sandstone body
    ctx.fillStyle = P.wallBase;
    ctx.fillRect(0, yStart, t, yEnd - yStart);
    // Sunlit inner face bevel
    ctx.fillStyle = P.wallLight;
    ctx.fillRect(t - 8, yStart, 6, yEnd - yStart);
    // Shaded outer face edge
    ctx.fillStyle = P.wallMid;
    ctx.fillRect(2, yStart, 8, yEnd - yStart);

    // Staggered pixel mortar joints
    ctx.fillStyle = P.wallMortar;
    for (let y = yStart; y < yEnd; y += 32) {
      ctx.fillRect(2, y, t - 4, 2);
      ctx.fillRect(2, y + 16, t - 4, 2);
      ctx.fillRect(14, y + 2, 2, 14);
      ctx.fillRect(22, y + 18, 2, 14);
      // Occasional subtle expansion vent pip
      if (((y / 32) | 0) % 6 === 2) {
        ctx.fillStyle = P.wallShade;
        ctx.fillRect(8, y + 6, 4, 6);
        ctx.fillStyle = P.wallMortar;
      }
    }

    // Crisp outer and inner border outlines
    ctx.fillStyle = P.wallOutline;
    ctx.fillRect(0, yStart, 2, yEnd - yStart);
    ctx.fillRect(t - 2, yStart, 2, yEnd - yStart);
  }

  // Right vertical sandstone wall
  if (camRight > worldW - t - 28) {
    const x = worldW - t;
    const yStart = Math.max(0, Math.floor(camTop / 32) * 32);
    const yEnd = Math.min(worldH, Math.ceil(camBottom / 32) * 32 + 32);

    // Cast warm shadow on sand courtyard beside the right wall
    ctx.fillStyle = 'rgba(72, 48, 22, 0.22)';
    ctx.fillRect(x - 18, Math.max(skyH, yStart), 18, Math.max(0, yEnd - Math.max(skyH, yStart)));
    ctx.fillStyle = 'rgba(72, 48, 22, 0.11)';
    ctx.fillRect(x - 28, Math.max(skyH, yStart), 10, Math.max(0, yEnd - Math.max(skyH, yStart)));

    // Main sandstone body
    ctx.fillStyle = P.wallBase;
    ctx.fillRect(x, yStart, t, yEnd - yStart);
    // Shaded inner edge (sun from left)
    ctx.fillStyle = P.wallMid;
    ctx.fillRect(x + 2, yStart, 8, yEnd - yStart);
    ctx.fillStyle = P.wallLight;
    ctx.fillRect(x + t - 8, yStart, 6, yEnd - yStart);

    ctx.fillStyle = P.wallMortar;
    for (let y = yStart; y < yEnd; y += 32) {
      ctx.fillRect(x + 2, y, t - 4, 2);
      ctx.fillRect(x + 2, y + 16, t - 4, 2);
      ctx.fillRect(x + 16, y + 2, 2, 14);
      ctx.fillRect(x + 8, y + 18, 2, 14);
      if (((y / 32) | 0) % 6 === 4) {
        ctx.fillStyle = P.wallShade;
        ctx.fillRect(x + 20, y + 6, 4, 6);
        ctx.fillStyle = P.wallMortar;
      }
    }

    ctx.fillStyle = P.wallOutline;
    ctx.fillRect(x, yStart, 2, yEnd - yStart);
    ctx.fillRect(worldW - 2, yStart, 2, yEnd - yStart);
  }

  // Top parapet cap beam crowning the painted sky wall
  if (camTop < 14) {
    const xStart = Math.max(0, Math.floor(camLeft / 32) * 32);
    const xEnd = Math.min(worldW, Math.ceil(camRight / 32) * 32 + 32);
    ctx.fillStyle = P.wallOutline;
    ctx.fillRect(xStart, 0, xEnd - xStart, 10);
    ctx.fillStyle = P.wallBase;
    ctx.fillRect(xStart, 2, xEnd - xStart, 6);
    ctx.fillStyle = P.wallLight;
    ctx.fillRect(xStart, 2, xEnd - xStart, 2);
    ctx.fillStyle = P.wallMortar;
    for (let x = xStart; x < xEnd; x += 48) {
      ctx.fillRect(x, 2, 2, 6);
    }
  }

  // Bottom sandstone wall framing the courtyard behind the starting line
  if (camBottom > worldH - t - 10) {
    const y = worldH - t;
    const xStart = Math.max(0, Math.floor(camLeft / 32) * 32);
    const xEnd = Math.min(worldW, Math.ceil(camRight / 32) * 32 + 32);

    ctx.fillStyle = P.wallBase;
    ctx.fillRect(xStart, y, xEnd - xStart, t);
    ctx.fillStyle = P.wallLight;
    ctx.fillRect(xStart, y + 2, xEnd - xStart, 6);
    ctx.fillStyle = P.wallMid;
    ctx.fillRect(xStart, y + t - 10, xEnd - xStart, 8);
    ctx.fillStyle = P.wallMortar;
    ctx.fillRect(xStart, y + 16, xEnd - xStart, 2);
    for (let x = xStart; x < xEnd; x += 48) {
      ctx.fillRect(x, y + 2, 2, 14);
      ctx.fillRect(x + 24, y + 18, 2, 12);
    }
    ctx.fillStyle = P.wallOutline;
    ctx.fillRect(xStart, y, xEnd - xStart, 2);
    ctx.fillRect(xStart, worldH - 2, xEnd - xStart, 2);
  }
}

/**
 * Draw matching crisp white-and-red painted chalk starting line on the sand.
 */
export function drawChalkStartLine(ctx, worldW, syLine, viewWZoom, lineHeight) {
  const segW = Math.max(18, Math.round(36 * (viewWZoom / Math.max(1, worldW))));
  const h = Math.max(6, lineHeight);
  // Subtle dark scuff rim
  ctx.fillStyle = 'rgba(138, 96, 42, 0.45)';
  ctx.fillRect(0, syLine - 2, viewWZoom, h + 4);
  // Top and bottom white chalk borders
  ctx.fillStyle = P.chalkWhite;
  ctx.fillRect(0, syLine, viewWZoom, Math.max(2, Math.floor(h * 0.25)));
  ctx.fillRect(0, syLine + h - Math.max(2, Math.floor(h * 0.25)), viewWZoom, Math.max(2, Math.floor(h * 0.25)));
  // Center red-and-white painted stripe
  const midY = syLine + Math.max(2, Math.floor(h * 0.25));
  const midH = Math.max(2, h - 2 * Math.max(2, Math.floor(h * 0.25)));
  for (let x = 0; x < viewWZoom; x += segW) {
    ctx.fillStyle = ((x / segW) | 0) % 2 === 0 ? P.chalkRed : P.chalkWhite;
    ctx.fillRect(x, midY, segW, midH);
  }
}

/**
 * Factory creating cached courtyard offscreen buffers (disposed on unmount).
 */
export function createCourtyardAssets(worldW = 2400, finishY = 200) {
  const skyH = Math.max(140, finishY - 12);
  const sandTile = createSandTileCanvas();
  const skyTile = createSkyBackdropTileCanvas(skyH);
  const deadTree = createGiantDeadTreeCanvas();
  const finishLine = createCourtyardFinishLineCanvas(worldW);
  const guardTriLeft = createDetailedGuardCanvas('triangle', 'right');
  const guardTriRight = createDetailedGuardCanvas('triangle', 'left');
  const guardSqLeft = createDetailedGuardCanvas('square', 'right');
  const guardCirRight = createDetailedGuardCanvas('circle', 'left');

  return {
    skyH,
    sandTile,
    skyTile,
    deadTree,
    finishLine,
    guardTriLeft,
    guardTriRight,
    guardSqLeft,
    guardCirRight,
    buffers: [
      sandTile,
      skyTile,
      deadTree,
      finishLine,
      guardTriLeft,
      guardTriRight,
      guardSqLeft,
      guardCirRight,
    ],
    dispose() {
      for (let i = 0; i < this.buffers.length; i++) {
        this.buffers[i].width = 0;
        this.buffers[i].height = 0;
      }
      this.buffers.length = 0;
    },
  };
}
