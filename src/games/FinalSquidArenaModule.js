/**
 * FinalSquidArenaModule.js — Grand Finale Asymmetric Physics Showdown:
 * "THE ROYAL BETRAYAL: APEX COURT".
 *
 * Strictly 100% 16-bit integer-snapped pixel-art rendering (zero smooth vectors,
 * zero radial/linear gradients, zero blur).
 *
 * Core Systems:
 *   - Fixed-timestep (1/60s) 2D rigid-body physics with velocity, mass, accel,
 *     wet-mud traction/skid deceleration, and elastic circle-vs-circle impulse
 *   - Exact point-in-polygon Squid Court geometry (Bottom Square, Waist Bridge,
 *     Central Triangle, Top Circle + Golden Pixel Eye)
 *   - Phase 1: Blind 10s Gambit Selection (VIP's Dagger, Iron Resolve, Shadow Feint)
 *   - Phase 2: Asymmetric Attacker/Defender rules (3 Chalk Strikes vs Golden Eye)
 *     + mid-match Role Reversal twist (at 30s or if Defender slips out once)
 *   - Phase 3: Sudden Death Lightning Cage (final 15s) — jagged pixel lightning
 *     strikes outside the Central Triangle every 2s
 */

import {
  getScaledFallSprite,
  getScaledIdleSprite,
  getScaledWalkSprite,
  randomizeCharacter,
} from '../engine/CharacterEngine.js';
import { PerfConfig } from '../state/PerfConfig.js';

export const FINAL_ARENA_DURATION_SEC = 75;
export const FINAL_ARENA_MAX_HP = 100;
export const GAMBIT_SELECT_SEC = 10.0;
export const ROLE_SWAP_AT_SEC = 30.0;
export const SUDDEN_DEATH_SEC = 15.0;
export const LIGHTNING_STRIKE_INTERVAL = 2.0;
export const RING_OUT_DPS = 25;
export const MAX_CHALK_STRIKES = 3;
export const HIT_STOP_SEC = 0.06; // crisp 60ms impact hit-stop freeze frame
export const FIXED_DT = 1 / 60;

export const GAMBIT_CARDS = [
  {
    id: 'vips_dagger',
    name: "VIP'S DAGGER",
    short: 'DAGGER',
    accent: '#FF2A4B',
    desc: '+30% ACCEL · +40% LUNGE · -25% MASS · 2X STRIKE',
  },
  {
    id: 'iron_resolve',
    name: 'IRON RESOLVE',
    short: 'IRON',
    accent: '#00E5FF',
    desc: '+50% MASS · +35% TRACTION · -15% MAX SPEED',
  },
  {
    id: 'shadow_feint',
    name: 'SHADOW FEINT',
    short: 'FEINT',
    accent: '#FFB800',
    desc: '1ST HIT INVERTS & REDIRECTS IMPULSE BEHIND',
  },
];

const BODY_RADIUS = 13;
const BASE_ACCEL = 980;
const BASE_MAX_SPEED = 165;
const BASE_FRICTION = 5.4; // wet-mud ground traction (lower = slicker slide)
const LUNGE_IMPULSE = 355;
const LUNGE_CD = 0.72;
const LUNGE_STAM_COST = 26;
const BRACE_DUR = 1.2;
const BRACE_CD = 1.8;
const BRACE_STAM_COST = 24;
const STAM_REGEN_RATE = 24;
const RAIN_COUNT = 56;
const STRIKE_GRACE_SEC = 1.25;

// Exact 2D ray-casting point-in-polygon check
export function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Build exact mathematical Squid Court shapes in screen pixel coordinates
export function buildSquidCourtGeometry(cx, cy, courtR, shrink = 1) {
  const rx = Math.max(52, courtR * shrink);
  const ry = Math.max(66, courtR * 1.18 * shrink);

  const topCircle = {
    cx,
    cy: cy - ry * 0.66,
    r: rx * 0.34,
  };
  const goldenEye = {
    cx: topCircle.cx,
    cy: topCircle.cy,
    r: Math.max(12, topCircle.r * 0.42),
  };
  const waistBridge = [
    { x: cx - rx * 0.22, y: cy - ry * 0.46 },
    { x: cx + rx * 0.22, y: cy - ry * 0.46 },
    { x: cx + rx * 0.22, y: cy - ry * 0.16 },
    { x: cx - rx * 0.22, y: cy - ry * 0.16 },
  ];
  const centralTriangle = [
    { x: cx, y: cy - ry * 0.34 },
    { x: cx + rx * 0.86, y: cy + ry * 0.52 },
    { x: cx - rx * 0.86, y: cy + ry * 0.52 },
  ];
  const bottomSquare = [
    { x: cx - rx * 0.46, y: cy + ry * 0.46 },
    { x: cx + rx * 0.46, y: cy + ry * 0.46 },
    { x: cx + rx * 0.46, y: cy + ry * 0.96 },
    { x: cx - rx * 0.46, y: cy + ry * 0.96 },
  ];

  return { rx, ry, topCircle, goldenEye, waistBridge, centralTriangle, bottomSquare };
}

export function isInsideTopCircle(px, py, cx, cy, courtR, shrink = 1) {
  const g = buildSquidCourtGeometry(cx, cy, courtR, shrink);
  return Math.hypot(px - g.topCircle.cx, py - g.topCircle.cy) <= g.topCircle.r;
}

export function isInsideCentralTriangle(px, py, cx, cy, courtR, shrink = 1) {
  const g = buildSquidCourtGeometry(cx, cy, courtR, shrink);
  return pointInPolygon(px, py, g.centralTriangle);
}

export function isInsideBottomSquare(px, py, cx, cy, courtR, shrink = 1) {
  const g = buildSquidCourtGeometry(cx, cy, courtR, shrink);
  return pointInPolygon(px, py, g.bottomSquare);
}

// Exact union check against all 4 chalk court shapes (zero loose oval fallback!)
export function isInsideSquidCourt(px, py, cx, cy, courtR, shrink = 1) {
  const g = buildSquidCourtGeometry(cx, cy, courtR, shrink);
  if (Math.hypot(px - g.topCircle.cx, py - g.topCircle.cy) <= g.topCircle.r) return true;
  if (pointInPolygon(px, py, g.waistBridge)) return true;
  if (pointInPolygon(px, py, g.centralTriangle)) return true;
  if (pointInPolygon(px, py, g.bottomSquare)) return true;
  return false;
}

function makeSeededRand(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Integer pixel rasterizers — 100% crisp 16-bit shapes, zero anti-aliasing
function fillPixelEllipse(ctx, cx, cy, rx, ry, color, step = 2) {
  ctx.fillStyle = color;
  const irx = Math.max(1, Math.round(rx));
  const iry = Math.max(1, Math.round(ry));
  for (let dy = -iry; dy <= iry; dy += step) {
    const t = dy / iry;
    const hw = Math.round(irx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (hw > 0) {
      ctx.fillRect(Math.round(cx - hw), Math.round(cy + dy), hw * 2, step);
    }
  }
}

function strokePixelCircle(ctx, cx, cy, r, color, thick = 4) {
  ctx.fillStyle = color;
  const segs = Math.max(24, Math.round(r * 1.4));
  const half = Math.floor(thick / 2);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const px = Math.round(cx + Math.cos(a) * r) - half;
    const py = Math.round(cy + Math.sin(a) * r) - half;
    ctx.fillRect(px, py, thick, thick);
  }
}

function drawPixelLine(ctx, x1, y1, x2, y2, color, thick = 4) {
  ctx.fillStyle = color;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, thick * 0.6)));
  const half = Math.floor(thick / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = Math.round(x1 + dx * t) - half;
    const py = Math.round(y1 + dy * t) - half;
    ctx.fillRect(px, py, thick, thick);
  }
}

function drawPixelPolygonOutline(ctx, poly, color, thick = 4) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    drawPixelLine(ctx, a.x, a.y, b.x, b.y, color, thick);
  }
}

function drawPixelCrown(ctx, cx, cy) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(cx - 11, cy - 10, 22, 12);
  ctx.fillStyle = '#FFB800';
  ctx.fillRect(cx - 9, cy - 4, 18, 5);
  ctx.fillRect(cx - 9, cy - 8, 4, 5);
  ctx.fillRect(cx - 2, cy - 9, 4, 6);
  ctx.fillRect(cx + 5, cy - 8, 4, 5);
  ctx.fillStyle = '#FFE066';
  ctx.fillRect(cx - 8, cy - 7, 2, 2);
  ctx.fillRect(cx - 1, cy - 8, 2, 2);
  ctx.fillRect(cx + 6, cy - 7, 2, 2);
}

export function createFinalSquidArenaModule() {
  let arena = null;
  let crowd = null;
  let rng = Math.random;

  // Phase: 'gambit' | 'reveal' | 'play' | 'ko_win' | 'ko_loss'
  let phase = 'play';
  let timeLeft = FINAL_ARENA_DURATION_SEC;
  let totalDurationSec = FINAL_ARENA_DURATION_SEC;
  let gambitTimeLeft = GAMBIT_SELECT_SEC;
  let revealTimer = 0;
  let elapsed = 0;
  let accumulator = 0;
  let roundResult = null;
  let hitStopTimer = 0;
  let shakeAmp = 0;
  let flashEvent = null;

  // Asymmetric rules state
  let attackerChalkStrikes = 0;
  let roleReversed = false;
  let roleBannerTimer = 0;
  let suddenDeathActive = false;
  let lightningCageTimer = LIGHTNING_STRIKE_INTERVAL;
  let cageBolts = [];

  // Weather & scenery
  let lightningTimer = 4.2;
  let lightningFlash = 0;
  let skyBolt = null;
  let clouds = [];
  let rain = [];
  let splashes = [];
  let puddles = [];
  let sandPatches = [];
  let sandGranules = [];

  // Pixel FX pools
  let mudParticles = [];
  let sparks = [];
  let afterimages = [];
  let callouts = [];

  // Offscreen static backdrop cache (rebuilt only on resize/shrink/lightning state change)
  let staticCanvas = null;
  let staticCtx = null;
  let staticKey = '';

  let court = { cx: 180, cy: 360, r: 128, w: 360, h: 640 };

  let local = null;
  let rival = null;
  let parryCount = 0;
  let totalStartPlayers = 120;

  const getGambitStats = (gambitId) => {
    if (gambitId === 'vips_dagger') {
      return { mass: 0.75, accelMult: 1.3, lungeMult: 1.4, maxSpeedMult: 1.08, tractionMult: 1.0, strikePenalty: 2, hasFeint: false };
    }
    if (gambitId === 'iron_resolve') {
      return { mass: 1.5, accelMult: 0.96, lungeMult: 1.0, maxSpeedMult: 0.85, tractionMult: 1.35, strikePenalty: 1, hasFeint: false };
    }
    if (gambitId === 'shadow_feint') {
      return { mass: 1.0, accelMult: 1.05, lungeMult: 1.05, maxSpeedMult: 1.0, tractionMult: 1.0, strikePenalty: 1, hasFeint: true };
    }
    return { mass: 1.0, accelMult: 1.0, lungeMult: 1.0, maxSpeedMult: 1.0, tractionMult: 1.0, strikePenalty: 1, hasFeint: false };
  };

  const applyGambitToFighter = (f, gambitId) => {
    f.gambitId = gambitId;
    const gs = getGambitStats(gambitId);
    f.mass = gs.mass;
    f.accelMult = gs.accelMult;
    f.lungeMult = gs.lungeMult;
    f.maxSpeedMult = gs.maxSpeedMult;
    f.tractionMult = gs.tractionMult;
    f.strikePenalty = gs.strikePenalty;
    f.feintArmed = gs.hasFeint;
  };

  const spawnFighter = (x, y, cfg, isLocal, role) => ({
    x,
    y,
    vx: 0,
    vy: 0,
    mass: 1.0,
    accelMult: 1.0,
    lungeMult: 1.0,
    maxSpeedMult: 1.0,
    tractionMult: 1.0,
    strikePenalty: 1,
    feintArmed: false,
    gambitId: null,
    role,
    inspectorUnlocked: false,
    facing: isLocal ? 'back' : 'front',
    aimAngle: isLocal ? -Math.PI / 2 : Math.PI / 2,
    hp: FINAL_ARENA_MAX_HP,
    stamina: 100,
    lungeCd: 0,
    lungeActiveTimer: 0,
    offBalanceTimer: 0,
    braceTimer: 0,
    braceCd: 0,
    stunTimer: 0,
    strikeGrace: 0,
    outOfBounds: false,
    walkDist: 0,
    walkFrame: 0,
    skidCd: 0,
    afterimageCd: 0,
    config: cfg,
    isLocal,
    name: isLocal ? 'YOU' : '#218 RIVAL',
    number: isLocal ? String(cfg?.number || 42).padStart(3, '0') : '218',
    aiThink: 0.4,
    aiStrafe: 1,
  });

  const getShrinkScale = () => {
    if (timeLeft > SUDDEN_DEATH_SEC) return 1.0;
    const t = Math.max(0, Math.min(1, (SUDDEN_DEATH_SEC - timeLeft) / SUDDEN_DEATH_SEC));
    return 1.0 - t * 0.24;
  };

  const initScenery = () => {
    const sr = makeSeededRand(909);
    clouds = [];
    for (let i = 0; i < 6; i++) {
      clouds.push({ x: sr() * 1.2 - 0.1, y: sr() * 0.11, w: 0.24 + sr() * 0.2, h: 0.045, speed: 0.01 + sr() * 0.015 });
    }
    rain = [];
    for (let i = 0; i < RAIN_COUNT; i++) {
      rain.push({ x: sr(), y: sr(), len: 10 + Math.floor(sr() * 10), spd: 0.9 + sr() * 0.5 });
    }
    puddles = [];
    for (let i = 0; i < 7; i++) {
      puddles.push({ ox: (sr() - 0.5) * 1.5, oy: (sr() - 0.4) * 1.35, rx: 18 + Math.floor(sr() * 20), ry: 8 + Math.floor(sr() * 8) });
    }
    sandPatches = [];
    for (let i = 0; i < 24; i++) {
      sandPatches.push({ ox: (sr() - 0.5) * 1.9, oy: (sr() - 0.45) * 1.8, w: 20 + Math.floor(sr() * 32), h: 10 + Math.floor(sr() * 16) });
    }
    sandGranules = [];
    for (let i = 0; i < 90; i++) {
      sandGranules.push({ ox: (sr() - 0.5) * 1.95, oy: (sr() - 0.5) * 1.9, sz: sr() < 0.35 ? 3 : 2 });
    }
  };

  const spawnMudSpray = (x, y, vx, vy, count = 5) => {
    const cap = PerfConfig.isLiteMode() ? 14 : 72;
    const actualCount = PerfConfig.isLiteMode() ? Math.min(2, count) : count;
    for (let i = 0; i < actualCount; i++) {
      mudParticles.push({
        x: Math.round(x + (rng() - 0.5) * 8),
        y: Math.round(y + (rng() - 0.5) * 6),
        vx: -vx * 0.22 + (rng() - 0.5) * 70,
        vy: -vy * 0.22 + (rng() - 0.5) * 70 - 20,
        sz: rng() < 0.5 ? 2 : 3,
        color: rng() < 0.5 ? '#3D2B18' : '#634828',
        age: 0,
        life: 0.25 + rng() * 0.18,
      });
    }
    if (mudParticles.length > cap) mudParticles.splice(0, mudParticles.length - cap);
  };

  const spawnSparks = (x, y, color, count = 10, speed = 160) => {
    const cap = PerfConfig.isLiteMode() ? 16 : 96;
    const actualCount = PerfConfig.isLiteMode() ? Math.min(4, count) : count;
    for (let i = 0; i < actualCount; i++) {
      const a = rng() * Math.PI * 2;
      const sp = speed * (0.4 + rng() * 0.8);
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, sz: rng() < 0.4 ? 4 : 2, life: 0.24 + rng() * 0.2, age: 0 });
    }
    if (sparks.length > cap) sparks.splice(0, sparks.length - cap);
  };

  const pushCallout = (x, y, text, color = '#FFE066') => {
    callouts.push({ x, y, text, color, age: 0, life: 0.9 });
    if (callouts.length > 8) callouts.shift();
  };

  const spawnSkyLightning = (w, skyH) => {
    const startX = Math.round(w * (0.18 + rng() * 0.64));
    const pts = [{ x: startX, y: 0 }];
    let cx = startX;
    let cy = 0;
    while (cy < skyH + 16) {
      cx += Math.round((rng() - 0.5) * 32);
      cy += Math.round(10 + rng() * 14);
      pts.push({ x: cx, y: cy });
    }
    skyBolt = pts;
    lightningFlash = 0.12;
  };

  const spawnCageLightningStrike = () => {
    const shrink = getShrinkScale();
    cageBolts = [];
    for (let i = 0; i < 3; i++) {
      const side = i === 0 ? -1 : i === 1 ? 1 : 0;
      const tx = Math.round(court.cx + side * court.r * 0.92 + (rng() - 0.5) * 36);
      const ty = Math.round(court.cy + (i === 2 ? -court.r * 0.95 : (rng() - 0.4) * court.r * 1.4));
      const pts = [{ x: tx + Math.round((rng() - 0.5) * 24), y: 0 }];
      let cy = 0;
      let cx = pts[0].x;
      while (cy < ty) {
        cx += Math.round((rng() - 0.5) * 22);
        cy += Math.round(24 + rng() * 20);
        pts.push({ x: cx, y: Math.min(ty, cy) });
      }
      cageBolts.push({ pts, tx, ty, age: 0, life: 0.35 });
      spawnSparks(tx, ty, '#00E5FF', 10, 150);
    }
    lightningFlash = 0.12;
    shakeAmp = Math.max(shakeAmp, 5);

    // Electrify fighters outside the Central Triangle!
    for (const f of [local, rival]) {
      if (!f) continue;
      if (!isInsideCentralTriangle(f.x, f.y, court.cx, court.cy, court.r, shrink)) {
        f.hp = Math.max(0, f.hp - 12);
        const dx = court.cx - f.x;
        const dy = court.cy - f.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        f.vx += (dx / d) * 190;
        f.vy += (dy / d) * 190;
        spawnSparks(f.x, f.y, '#00E5FF', 12, 180);
        pushCallout(f.x, f.y - 34, 'SHOCKED!', '#00E5FF');
      }
    }
  };

  const triggerRoleReversal = (reasonText = 'ROLES REVERSED!') => {
    if (roleReversed || !local || !rival) return;
    roleReversed = true;
    roleBannerTimer = 2.0;
    const prevLocalRole = local.role;
    local.role = rival.role;
    rival.role = prevLocalRole;
    local.strikeGrace = 1.8;
    rival.strikeGrace = 1.8;
    attackerChalkStrikes = 0;
    flashEvent = 'red';
    shakeAmp = Math.max(shakeAmp, 9);
    pushCallout(court.cx, court.cy - 20, reasonText, '#FFE066');
  };

  const finishMatch = (localWon, reason) => {
    if (phase === 'ko_win' || phase === 'ko_loss') return;
    phase = localWon ? 'ko_win' : 'ko_loss';
    flashEvent = localWon ? 'green' : 'red';
    shakeAmp = 10;
    if (crowd?.localPlayer) {
      crowd.localPlayer.alive = localWon;
      crowd.localPlayer.finished = localWon;
    }
    roundResult = {
      survived: localWon,
      isChampion: localWon,
      rank: localWon ? 1 : 2,
      totalPlayers: totalStartPlayers,
      survivorsCount: localWon ? 1 : 1,
      survivedSeconds: elapsed,
      bonusClick: localWon ? 500 : 120,
      bonusXp: localWon ? 750 : 180,
      killedBy: localWon ? null : reason,
      parryCount,
    };
  };

  const performLunge = (f, dirX, dirY) => {
    if (phase !== 'play' || f.stunTimer > 0 || f.lungeCd > 0 || f.stamina < LUNGE_STAM_COST) return false;
    const mag = Math.hypot(dirX, dirY);
    const nx = mag > 0.05 ? dirX / mag : Math.cos(f.aimAngle);
    const ny = mag > 0.05 ? dirY / mag : Math.sin(f.aimAngle);
    const impulse = LUNGE_IMPULSE * f.lungeMult;
    f.vx = nx * impulse;
    f.vy = ny * impulse;
    f.aimAngle = Math.atan2(ny, nx);
    f.facing = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : ny > 0 ? 'front' : 'back';
    f.stamina = Math.max(0, f.stamina - LUNGE_STAM_COST);
    f.lungeCd = LUNGE_CD;
    f.lungeActiveTimer = 0.22;
    f.offBalanceTimer = 0.26; // post-lunge slide recovery if whiffed
    spawnMudSpray(f.x, f.y, f.vx, f.vy, 7);
    return true;
  };

  const activateBrace = (f) => {
    if (phase !== 'play' || f.stunTimer > 0 || f.braceCd > 0 || f.stamina < BRACE_STAM_COST) return false;
    f.stamina = Math.max(0, f.stamina - BRACE_STAM_COST);
    f.braceTimer = BRACE_DUR;
    f.braceCd = BRACE_CD;
    spawnSparks(f.x, f.y - 12, '#FFE066', 6, 90);
    return true;
  };

  const revealGambits = () => {
    if (phase !== 'gambit') return;
    if (!local.gambitId) {
      applyGambitToFighter(local, GAMBIT_CARDS[Math.floor(rng() * GAMBIT_CARDS.length)].id);
    }
    const rivalChoice = GAMBIT_CARDS[Math.floor(rng() * GAMBIT_CARDS.length)].id;
    applyGambitToFighter(rival, rivalChoice);
    phase = 'reveal';
    revealTimer = 1.1;
    spawnSkyLightning(court.w, Math.round(court.h * 0.2));
    shakeAmp = 7;
    flashEvent = 'red';
  };

  const resolveElasticCollision = () => {
    const dx = rival.x - local.x;
    const dy = rival.y - local.y;
    const dist = Math.hypot(dx, dy);
    const minDist = BODY_RADIUS * 2;
    if (dist <= 0.001 || dist >= minDist) return;

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;

    const mA = local.mass * (local.braceTimer > 0 ? 2.0 : 1.0);
    const mB = rival.mass * (rival.braceTimer > 0 ? 2.0 : 1.0);
    const invA = 1 / mA;
    const invB = 1 / mB;
    const invSum = invA + invB;

    // Positional separation proportional to inverse mass
    local.x -= nx * overlap * (invA / invSum);
    local.y -= ny * overlap * (invA / invSum);
    rival.x += nx * overlap * (invB / invSum);
    rival.y += ny * overlap * (invB / invSum);

    // Relative velocity along contact normal
    const rvx = rival.vx - local.vx;
    const rvy = rival.vy - local.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return;

    const restitution = 0.72;
    let j = (-(1 + restitution) * velAlongNormal) / invSum;
    const hitSpeed = Math.abs(velAlongNormal);

    // Check Shadow Feint momentum-inversion counter!
    if (rival.feintArmed && local.lungeActiveTimer > 0) {
      rival.feintArmed = false;
      local.vx = -nx * Math.max(260, hitSpeed * 1.15);
      local.vy = -ny * Math.max(260, hitSpeed * 1.15);
      local.stunTimer = 0.45;
      hitStopTimer = HIT_STOP_SEC;
      shakeAmp = 6;
      spawnSparks((local.x + rival.x) / 2, (local.y + rival.y) / 2 - 12, '#FFB800', 14, 190);
      pushCallout(rival.x, rival.y - 42, 'SHADOW FEINT!', '#FFB800');
      return;
    }
    if (local.feintArmed && rival.lungeActiveTimer > 0) {
      local.feintArmed = false;
      parryCount += 1;
      rival.vx = nx * Math.max(260, hitSpeed * 1.15);
      rival.vy = ny * Math.max(260, hitSpeed * 1.15);
      rival.stunTimer = 0.55;
      hitStopTimer = HIT_STOP_SEC;
      shakeAmp = 6;
      spawnSparks((local.x + rival.x) / 2, (local.y + rival.y) / 2 - 12, '#FFB800', 14, 190);
      pushCallout(local.x, local.y - 42, 'SHADOW FEINT!', '#FFB800');
      return;
    }

    // Apply kinetic impulse transfer
    const boost = local.lungeActiveTimer > 0 || rival.lungeActiveTimer > 0 ? 1.25 : 1.0;
    j *= boost;
    local.vx -= j * invA * nx;
    local.vy -= j * invA * ny;
    rival.vx += j * invB * nx;
    rival.vy += j * invB * ny;

    if (hitSpeed > 120) {
      hitStopTimer = HIT_STOP_SEC;
      shakeAmp = Math.max(shakeAmp, 5);
      const midX = Math.round((local.x + rival.x) / 2);
      const midY = Math.round((local.y + rival.y) / 2 - 12);
      spawnSparks(midX, midY, '#FFE066', 10, 170);
      spawnMudSpray(midX, midY + 12, rvx, rvy, 5);
      if (local.braceTimer > 0 && rival.lungeActiveTimer > 0) {
        parryCount += 1;
        rival.stunTimer = 0.45;
        pushCallout(local.x, local.y - 42, 'BRACED!', '#00E5FF');
      } else if (rival.braceTimer > 0 && local.lungeActiveTimer > 0) {
        local.stunTimer = 0.45;
        pushCallout(rival.x, rival.y - 42, 'BRACED!', '#00E5FF');
      } else {
        if (local.lungeActiveTimer > 0) {
          rival.hp = Math.max(0, rival.hp - 12);
          local.offBalanceTimer = 0;
        }
        if (rival.lungeActiveTimer > 0) {
          local.hp = Math.max(0, local.hp - 12);
          rival.offBalanceTimer = 0;
        }
        pushCallout(midX, midY - 12, 'CLANG!', '#FFFFFF');
      }
      local.lungeActiveTimer = 0;
      rival.lungeActiveTimer = 0;
    }
  };

  const stepPhysics = (dt, input) => {
    const shrink = getShrinkScale();
    const geom = buildSquidCourtGeometry(court.cx, court.cy, court.r, shrink);

    // 1. Local input -> real 2D acceleration & wet-mud traction
    let ix = Number(input.moveX) || 0;
    let iy = Number(input.moveY) || 0;
    const imag = Math.hypot(ix, iy);
    if (imag > 1) {
      ix /= imag;
      iy /= imag;
    }

    if (input.arenaDash || input.arenaStrike) {
      performLunge(local, ix, iy);
    }
    if (input.arenaGuard) {
      if (local.braceTimer <= 0 && local.braceCd <= 0 && local.stamina >= BRACE_STAM_COST) {
        activateBrace(local);
      }
    }

    // 2. Rival AI (asymmetric!)
    rival.aiThink -= dt;
    const dxLR = local.x - rival.x;
    const dyLR = local.y - rival.y;
    const distLR = Math.hypot(dxLR, dyLR);
    let rix = 0;
    let riy = 0;
    if (rival.stunTimer <= 0) {
      if (rival.role === 'attacker') {
        // Aim for the Golden Pixel Eye inside the Top Circle!
        const ex = geom.goldenEye.cx - rival.x;
        const ey = geom.goldenEye.cy - rival.y;
        const ed = Math.max(1, Math.hypot(ex, ey));
        rix = ex / ed;
        riy = ey / ed;
        if (distLR < 70 && rival.lungeCd <= 0 && rng() < 0.03) {
          performLunge(rival, rix, riy);
        }
      } else {
        // Defender guards the Waist Bridge / intercepts Attacker
        const targetX = local.y < court.cy ? local.x : court.cx + (local.x - court.cx) * 0.45;
        const targetY = Math.min(court.cy + court.r * 0.25, Math.max(geom.topCircle.cy + 20, local.y - 26));
        const tx = targetX - rival.x;
        const ty = targetY - rival.y;
        const td = Math.max(1, Math.hypot(tx, ty));
        rix = tx / td;
        riy = ty / td;
        if (distLR < 76 && rival.lungeCd <= 0 && rng() < 0.045) {
          performLunge(rival, dxLR, dyLR);
        }
        if (local.lungeActiveTimer > 0 && distLR < 68 && rival.braceCd <= 0 && rng() < 0.35) {
          activateBrace(rival);
        }
      }
    }

    // 3. Integrate velocities & wet-mud friction for both fighters
    const minY = Math.round(court.h * 0.24);
    const maxY = court.h - 24;
    const fighters = [
      { f: local, ix, iy },
      { f: rival, ix: rix, iy: riy },
    ];
    for (const { f, ix: fx, iy: fy } of fighters) {
      f.lungeCd = Math.max(0, f.lungeCd - dt);
      f.lungeActiveTimer = Math.max(0, f.lungeActiveTimer - dt);
      f.offBalanceTimer = Math.max(0, f.offBalanceTimer - dt);
      f.braceTimer = Math.max(0, f.braceTimer - dt);
      f.braceCd = Math.max(0, f.braceCd - dt);
      f.stunTimer = Math.max(0, f.stunTimer - dt);
      f.strikeGrace = Math.max(0, f.strikeGrace - dt);
      f.skidCd = Math.max(0, f.skidCd - dt);
      f.afterimageCd = Math.max(0, f.afterimageCd - dt);

      if (f.braceTimer <= 0 && f.lungeActiveTimer <= 0) {
        f.stamina = Math.min(100, f.stamina + STAM_REGEN_RATE * dt);
      }

      const speed = Math.hypot(f.vx, f.vy);
      // Detect sharp 180-degree wet-mud turn skid!
      if (speed > 55 && Math.hypot(fx, fy) > 0.2) {
        const dot = (fx * f.vx + fy * f.vy) / speed;
        if (dot < -0.25 && f.skidCd <= 0) {
          spawnMudSpray(f.x, f.y, f.vx, f.vy, 4);
          f.skidCd = 0.22;
        }
      }

      const inspectorMult = f.inspectorUnlocked ? 1.14 : 1.0;
      const braceSlow = f.braceTimer > 0 ? 0.35 : 1.0;
      const offBalSlow = f.offBalanceTimer > 0 ? 0.55 : 1.0;

      if (f.stunTimer <= 0) {
        const accel = BASE_ACCEL * f.accelMult * inspectorMult * braceSlow * offBalSlow;
        f.vx += fx * accel * dt;
        f.vy += fy * accel * dt;
      }

      // Apply wet-mud friction (doubled while Bracing!)
      const fric = BASE_FRICTION * f.tractionMult * (f.braceTimer > 0 ? 2.1 : 1.0);
      const damp = Math.max(0, 1 - fric * dt);
      f.vx *= damp;
      f.vy *= damp;

      // Clamp normal run speed (lunges exceed temporarily)
      const maxRun = BASE_MAX_SPEED * f.maxSpeedMult * inspectorMult;
      const newSpd = Math.hypot(f.vx, f.vy);
      if (f.lungeActiveTimer <= 0 && newSpd > maxRun) {
        f.vx = (f.vx / newSpd) * maxRun;
        f.vy = (f.vy / newSpd) * maxRun;
      }

      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // Keep inside courtyard walls
      f.x = Math.max(24, Math.min(court.w - 24, f.x));
      f.y = Math.max(minY, Math.min(maxY, f.y));

      if (Math.hypot(fx, fy) > 0.15) {
        f.aimAngle = Math.atan2(fy, fx);
        f.facing = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 'right' : 'left') : fy > 0 ? 'front' : 'back';
      }
      const moveAmt = Math.hypot(f.vx, f.vy) * dt;
      f.walkDist += moveAmt;
      f.walkFrame = moveAmt > 0.4 ? (Math.floor(f.walkDist / 7) % 2) + 1 : 0;

      if (f.lungeActiveTimer > 0 && f.afterimageCd <= 0) {
        afterimages.push({ x: Math.round(f.x), y: Math.round(f.y), age: 0, life: 0.18, color: f.isLocal ? '#00E5FF' : '#FF2A4B' });
        f.afterimageCd = 0.04;
      }

      // Secret Inspector unlock when Attacker crosses into Central Triangle!
      if (f.role === 'attacker' && !f.inspectorUnlocked && isInsideCentralTriangle(f.x, f.y, court.cx, court.cy, court.r, shrink)) {
        f.inspectorUnlocked = true;
        pushCallout(f.x, f.y - 38, 'SECRET INSPECTOR!', '#5AF0AE');
      }
    }

    // 4. True elastic circle-vs-circle collision & momentum transfer
    resolveElasticCollision();

    // 5. Exact point-in-polygon Chalk Court boundary checks!
    for (const f of [local, rival]) {
      const inside = isInsideSquidCourt(f.x, f.y, court.cx, court.cy, court.r, shrink);
      f.outOfBounds = !inside;
      if (!inside) {
        f.hp = Math.max(0, f.hp - RING_OUT_DPS * dt * 0.45);
        if (f.strikeGrace <= 0) {
          if (f.role === 'attacker') {
            attackerChalkStrikes += f.strikePenalty;
            f.strikeGrace = STRIKE_GRACE_SEC;
            spawnSparks(f.x, f.y - 10, '#FF2A4B', 10, 140);
            shakeAmp = Math.max(shakeAmp, 6);
            pushCallout(f.x, f.y - 38, `CHALK STRIKE ${Math.min(MAX_CHALK_STRIKES, attackerChalkStrikes)}/${MAX_CHALK_STRIKES}!`, '#FF2A4B');
            if (attackerChalkStrikes >= MAX_CHALK_STRIKES) {
              finishMatch(f !== local, '3 CHALK STRIKES');
              return;
            }
          } else {
            // Mid-match twist: Defender slipped outside chalk lines once -> ROLES REVERSED!
            triggerRoleReversal('SLIPPED! ROLES REVERSED!');
          }
        }
      }
    }

    // 6. Golden Pixel Eye Victory Check (Attacker touches eye inside Top Circle)
    for (const f of [local, rival]) {
      if (f.role === 'attacker') {
        const dEye = Math.hypot(f.x - geom.goldenEye.cx, f.y - geom.goldenEye.cy);
        if (dEye <= geom.goldenEye.r + BODY_RADIUS) {
          spawnSparks(geom.goldenEye.cx, geom.goldenEye.cy, '#FFE066', 24, 220);
          finishMatch(f === local, 'RIVAL CLAIMED GOLDEN EYE');
          return;
        }
      }
    }

    // 7. KO HP check
    if (local.hp <= 0) {
      finishMatch(false, 'KNOCKED OUT');
    } else if (rival.hp <= 0) {
      finishMatch(true, null);
    }
  };

  return {
    id: 'squid_arena',
    isScreenSpace: true,
    controlMode: 'squid_arena',

    init(arenaCtx, crowdCtx) {
      arena = arenaCtx;
      crowd = crowdCtx;
      rng = arenaCtx?.rng || Math.random;

      const w = arenaCtx?.screenW || 360;
      const h = arenaCtx?.screenH || 640;
      court = {
        w,
        h,
        cx: Math.round(w / 2),
        cy: Math.round(h * 0.56),
        r: Math.round(Math.min(w * 0.36, h * 0.24)),
      };

      totalDurationSec = Number(arenaCtx?.roundSpec?.durationSec) || FINAL_ARENA_DURATION_SEC;
      timeLeft = totalDurationSec;
      const skipGambit = Boolean(arenaCtx?.roundSpec?.skipGambit) || totalDurationSec <= 15;
      phase = skipGambit ? 'play' : 'gambit';
      gambitTimeLeft = GAMBIT_SELECT_SEC;
      revealTimer = 0;
      elapsed = 0;
      accumulator = 0;
      roundResult = null;
      hitStopTimer = 0;
      shakeAmp = 0;
      flashEvent = null;
      attackerChalkStrikes = 0;
      roleReversed = false;
      roleBannerTimer = 0;
      suddenDeathActive = false;
      lightningCageTimer = LIGHTNING_STRIKE_INTERVAL;
      cageBolts = [];
      mudParticles = [];
      sparks = [];
      afterimages = [];
      callouts = [];
      parryCount = 0;

      const localCfg = crowd?.localPlayer?.config || randomizeCharacter(rng);
      const rivalCfg = randomizeCharacter(rng);
      rivalCfg.bodyColor = '#0C8F70';

      local = spawnFighter(court.cx, court.cy + court.r * 0.84, localCfg, true, 'attacker');
      rival = spawnFighter(court.cx, court.cy - court.r * 0.14, rivalCfg, false, 'defender');
      if (skipGambit) {
        applyGambitToFighter(local, 'iron_resolve');
        applyGambitToFighter(rival, 'vips_dagger');
      }
      totalStartPlayers = Math.max(2, crowd?.players?.length || 120);
      initScenery();
    },

    selectGambit(gambitId) {
      if (phase !== 'gambit') return false;
      if (!GAMBIT_CARDS.some((c) => c.id === gambitId)) return false;
      applyGambitToFighter(local, gambitId);
      revealGambits();
      return true;
    },

    dash(dx = 0, dy = -1) {
      return performLunge(local, dx, dy);
    },

    strike() {
      return performLunge(local, Math.cos(local.aimAngle), Math.sin(local.aimAngle));
    },

    setGuard(on) {
      if (on) activateBrace(local);
    },

    getState() {
      return {
        phase,
        timeLeft,
        gambitTimeLeft: Math.max(0, gambitTimeLeft),
        localGambit: local?.gambitId || null,
        rivalGambit: phase === 'gambit' ? null : rival?.gambitId || null,
        localRole: local?.role || 'attacker',
        rivalRole: rival?.role || 'defender',
        roleReversed,
        chalkStrikes: attackerChalkStrikes,
        maxChalkStrikes: MAX_CHALK_STRIKES,
        suddenDeath: timeLeft <= SUDDEN_DEATH_SEC,
        shrinkScale: getShrinkScale(),
        localHp: Math.round(local?.hp ?? 0),
        rivalHp: Math.round(rival?.hp ?? 0),
        localStamina: Math.round(local?.stamina ?? 0),
        rivalStamina: Math.round(rival?.stamina ?? 0),
        localGuard: Boolean(local && local.braceTimer > 0),
        localOutOfBounds: Boolean(local?.outOfBounds),
        localVx: local?.vx || 0,
        localVy: local?.vy || 0,
        parryCount,
        inspectorUnlocked: Boolean(local?.inspectorUnlocked),
      };
    },

    getBannerState() {
      if (phase === 'gambit') {
        return { phase: 'transition', text: `PICK GAMBIT CARD · ${Math.ceil(gambitTimeLeft)}S` };
      }
      if (phase === 'reveal') {
        return { phase: 'red', text: 'GAMBITS REVEALED!' };
      }
      if (phase === 'ko_win') return { phase: 'green', text: 'APEX CHAMPION!' };
      if (phase === 'ko_loss') return { phase: 'red', text: 'DEFEATED!' };
      if (roleBannerTimer > 0) return { phase: 'red', text: 'ROLES REVERSED!' };
      if (local?.outOfBounds) return { phase: 'red', text: 'OUT OF BOUNDS!' };
      if (timeLeft <= SUDDEN_DEATH_SEC) return { phase: 'red', text: 'LIGHTNING CAGE! CENTER!' };
      return {
        phase: 'green',
        text: local?.role === 'attacker' ? 'REACH GOLDEN EYE!' : `STRIKES: ${attackerChalkStrikes}/${MAX_CHALK_STRIKES}`,
      };
    },

    getMetrics() {
      return {
        aliveCount: phase === 'ko_win' || phase === 'ko_loss' ? 1 : 2,
        roundTimeRemaining: Math.max(0, timeLeft),
        elapsedSimTime: elapsed,
      };
    },

    consumeFeedbackFlash() {
      const f = flashEvent;
      flashEvent = null;
      return f;
    },

    update(dt, input = {}) {
      if (phase === 'ko_win' || phase === 'ko_loss') return;
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      elapsed += safeDt;
      shakeAmp = Math.max(0, shakeAmp - safeDt * 22);
      lightningFlash = Math.max(0, lightningFlash - safeDt);
      roleBannerTimer = Math.max(0, roleBannerTimer - safeDt);

      // Update continuous rain & splashes (strictly capped in LITE mode)
      const isLiteUpdate = PerfConfig.isLiteMode();
      const maxSplashes = isLiteUpdate ? 6 : 18;
      for (const r of rain) {
        r.y += r.spd * safeDt;
        r.x -= r.spd * 0.2 * safeDt;
        if (r.y > 1) {
          r.y = -0.05;
          r.x = rng() * 1.15;
          if (splashes.length < maxSplashes && rng() < 0.35) {
            splashes.push({ x: Math.round(r.x * court.w), y: Math.round(court.h * (0.28 + rng() * 0.65)), age: 0 });
          }
        }
      }
      for (let i = splashes.length - 1; i >= 0; i--) {
        splashes[i].age += safeDt;
        if (splashes[i].age > 0.22) splashes.splice(i, 1);
      }
      for (let i = mudParticles.length - 1; i >= 0; i--) {
        const p = mudParticles[i];
        p.age += safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.vy += 180 * safeDt;
        if (p.age >= p.life) mudParticles.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += safeDt;
        s.x += s.vx * safeDt;
        s.y += s.vy * safeDt;
        if (s.age >= s.life) sparks.splice(i, 1);
      }
      for (let i = afterimages.length - 1; i >= 0; i--) {
        afterimages[i].age += safeDt;
        if (afterimages[i].age >= afterimages[i].life) afterimages.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        callouts[i].age += safeDt;
        callouts[i].y -= 24 * safeDt;
        if (callouts[i].age >= callouts[i].life) callouts.splice(i, 1);
      }
      for (let i = cageBolts.length - 1; i >= 0; i--) {
        cageBolts[i].age += safeDt;
        if (cageBolts[i].age >= cageBolts[i].life) cageBolts.splice(i, 1);
      }

      if (phase === 'gambit') {
        gambitTimeLeft = Math.max(0, gambitTimeLeft - safeDt);
        if (gambitTimeLeft <= 0) revealGambits();
        return;
      }
      if (phase === 'reveal') {
        revealTimer -= safeDt;
        if (revealTimer <= 0) {
          phase = 'play';
          pushCallout(court.cx, court.cy, 'FIGHT!', '#FFE066');
        }
        return;
      }

      if (hitStopTimer > 0) {
        hitStopTimer -= safeDt;
        return;
      }

      // Ambient storm lightning
      lightningTimer -= safeDt;
      if (lightningTimer <= 0) {
        spawnSkyLightning(court.w, Math.round(court.h * 0.14));
        lightningTimer = 4.0 + rng() * 3.5;
      }

      // Match timer, mid-match role reversal & Sudden Death Lightning Cage
      timeLeft = Math.max(0, timeLeft - safeDt);
      if (!roleReversed && totalDurationSec > 45 && timeLeft <= ROLE_SWAP_AT_SEC && timeLeft > SUDDEN_DEATH_SEC) {
        triggerRoleReversal('ROLES REVERSED!');
      }
      if (timeLeft <= SUDDEN_DEATH_SEC) {
        if (!suddenDeathActive) {
          suddenDeathActive = true;
          pushCallout(court.cx, court.cy - 20, 'LIGHTNING CAGE!', '#00E5FF');
        }
        lightningCageTimer -= safeDt;
        if (lightningCageTimer <= 0) {
          spawnCageLightningStrike();
          lightningCageTimer = LIGHTNING_STRIKE_INTERVAL;
        }
      }

      if (timeLeft <= 0) {
        // Defender wins on timeout if Attacker never reached Golden Eye!
        const localWon = local.role === 'defender' || local.hp >= rival.hp;
        finishMatch(localWon, 'TIME EXPIRED');
        return;
      }

      // Fixed-timestep physics accumulator (1/60s)
      accumulator += safeDt;
      while (accumulator >= FIXED_DT) {
        stepPhysics(FIXED_DT, input);
        accumulator -= FIXED_DT;
        if (phase !== 'play') break;
      }
    },

    render(ctx) {
      const w = arena?.screenW || ctx.canvas.width || 360;
      const h = arena?.screenH || ctx.canvas.height || 640;
      const skyH = Math.round(h * 0.14);
      const wallH = Math.round(h * 0.1);
      const groundTop = skyH + wallH;
      const shrink = getShrinkScale();
      const geom = buildSquidCourtGeometry(court.cx, court.cy, court.r, shrink);

      const sx = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;
      const sy = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.imageSmoothingEnabled = false;

      // 1-4. Static storm sky, concrete wall, VIP balcony, wet mud, puddles & chalk court
      // Cached on offscreen canvas and rebuilt only on resize, shrink bucket, or lightning flash state change.
      const flashOn = lightningFlash > 0 ? 1 : 0;
      const shrinkBucket = Math.round(shrink * 100);
      const nextStaticKey = `${w}x${h}:${court.cx}:${court.cy}:${court.r}:${shrinkBucket}:${flashOn}`;
      const drawStaticBackdrop = (targetCtx) => {
        targetCtx.imageSmoothingEnabled = false;
        // Storm-slate sky base
        targetCtx.fillStyle = flashOn ? '#32486E' : '#0D1321';
        targetCtx.fillRect(0, 0, w, skyH + 4);
        // Concrete perimeter wall + brick mortar
        targetCtx.fillStyle = flashOn ? '#6E6359' : '#4A423B';
        targetCtx.fillRect(0, skyH, w, wallH);
        targetCtx.fillStyle = '#2E2824';
        for (let yy = skyH; yy < groundTop; yy += 14) {
          targetCtx.fillRect(0, yy, w, 2);
        }
        // Elevated Golden VIP Balcony glass window & amber chandeliers
        const bx = Math.round(w * 0.16);
        const bw = Math.round(w * 0.68);
        const by = skyH + 6;
        const bh = Math.round(wallH * 0.66);
        targetCtx.fillStyle = '#000000';
        targetCtx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        targetCtx.fillStyle = '#2A1D12';
        targetCtx.fillRect(bx, by, bw, bh);
        targetCtx.fillStyle = '#5C3A16';
        targetCtx.fillRect(bx + 2, by + 2, bw - 4, 8);
        // 3 Golden Animal Mask VIP silhouettes (Lion, Panther, Stag)
        for (let i = 0; i < 3; i++) {
          const vx = Math.round(bx + bw * (0.22 + i * 0.28));
          const vy = by + bh - 6;
          targetCtx.fillStyle = '#120E0B';
          targetCtx.fillRect(vx - 8, vy - 18, 16, 18);
          targetCtx.fillStyle = '#FFB800';
          targetCtx.fillRect(vx - 5, vy - 26, 10, 9);
          targetCtx.fillStyle = '#FFE066';
          if (i === 0) {
            targetCtx.fillRect(vx - 7, vy - 28, 3, 3);
            targetCtx.fillRect(vx + 4, vy - 28, 3, 3);
          } else if (i === 1) {
            targetCtx.fillRect(vx - 5, vy - 29, 3, 3);
            targetCtx.fillRect(vx + 2, vy - 29, 3, 3);
          } else {
            targetCtx.fillRect(vx - 8, vy - 32, 2, 6);
            targetCtx.fillRect(vx + 6, vy - 32, 2, 6);
          }
        }
        // Wet mud/sand ground + damp patches + granules + reflective puddles
        targetCtx.fillStyle = flashOn ? '#916E44' : '#7A5B36';
        targetCtx.fillRect(0, groundTop, w, h - groundTop + 10);
        targetCtx.fillStyle = '#634828';
        for (const p of sandPatches) {
          targetCtx.fillRect(Math.round(court.cx + p.ox * court.r), Math.round(court.cy + p.oy * court.r), p.w, p.h);
        }
        targetCtx.fillStyle = '#947247';
        for (const g of sandGranules) {
          targetCtx.fillRect(Math.round(court.cx + g.ox * court.r), Math.round(court.cy + g.oy * court.r), g.sz, g.sz);
        }
        for (const pd of puddles) {
          fillPixelEllipse(
            targetCtx,
            court.cx + pd.ox * court.r,
            court.cy + pd.oy * court.r,
            pd.rx,
            pd.ry,
            flashOn ? '#7DD3FC' : '#3E4C5E',
            2
          );
        }
        // Chunky White Pixel Chalk Squid Court (#F2EFE9)
        const chalk = '#F2EFE9';
        drawPixelPolygonOutline(targetCtx, geom.bottomSquare, chalk, 4);
        drawPixelPolygonOutline(targetCtx, geom.centralTriangle, chalk, 4);
        drawPixelPolygonOutline(targetCtx, geom.waistBridge, chalk, 4);
        strokePixelCircle(targetCtx, geom.topCircle.cx, geom.topCircle.cy, geom.topCircle.r, chalk, 4);
      };

      if (typeof document !== 'undefined') {
        if (!staticCanvas) {
          staticCanvas = document.createElement('canvas');
          staticCtx = staticCanvas.getContext('2d');
        }
        if (staticCanvas.width !== w || staticCanvas.height !== h || staticKey !== nextStaticKey) {
          staticCanvas.width = w;
          staticCanvas.height = h;
          staticKey = nextStaticKey;
          if (staticCtx) drawStaticBackdrop(staticCtx);
        }
        ctx.drawImage(staticCanvas, 0, 0);
      } else {
        drawStaticBackdrop(ctx);
      }

      // Dynamic storm clouds + sky lightning over cached sky band
      ctx.fillStyle = '#1A2236';
      const cloudLimit = PerfConfig.isLiteMode() ? 3 : clouds.length;
      for (let ci = 0; ci < cloudLimit; ci++) {
        const c = clouds[ci];
        const cx = Math.round(((c.x + elapsed * c.speed) % 1.3 - 0.15) * w);
        const cy = Math.round(c.y * h);
        const cw = Math.round(c.w * w);
        const ch = Math.round(c.h * h);
        ctx.fillRect(cx, cy + 4, cw, ch);
        ctx.fillRect(cx + 8, cy, Math.max(8, cw - 16), ch);
      }
      if (skyBolt && lightningFlash > 0) {
        for (let i = 0; i < skyBolt.length - 1; i++) {
          drawPixelLine(ctx, skyBolt[i].x, skyBolt[i].y, skyBolt[i + 1].x, skyBolt[i + 1].y, '#E0FFFF', 3);
        }
      }

      // Glowing pulsing Golden Pixel Eye inside Top Circle (Attacker's Win Goal!)
      const eyePulse = Math.floor(elapsed * 6) % 2 === 0;
      fillPixelEllipse(ctx, geom.goldenEye.cx, geom.goldenEye.cy, geom.goldenEye.r, geom.goldenEye.r, '#FFB800', 2);
      fillPixelEllipse(
        ctx,
        geom.goldenEye.cx,
        geom.goldenEye.cy,
        Math.max(4, geom.goldenEye.r * (eyePulse ? 0.65 : 0.45)),
        Math.max(4, geom.goldenEye.r * (eyePulse ? 0.65 : 0.45)),
        '#FFE066',
        2
      );
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(Math.round(geom.goldenEye.cx - 3), Math.round(geom.goldenEye.cy - 3), 6, 6);

      // 5. 4 Masked Pink Guards along perimeter (step inward during Sudden Death!)
      const guardInset = suddenDeathActive ? 18 : 0;
      const guardsPos = [
        { x: 24 + guardInset, y: groundTop + 26, shape: 'triangle' },
        { x: w - 24 - guardInset, y: groundTop + 26, shape: 'circle' },
        { x: 24 + guardInset, y: court.cy + 10, shape: 'square' },
        { x: w - 24 - guardInset, y: court.cy + 10, shape: 'triangle' },
      ];
      for (let i = 0; i < guardsPos.length; i++) {
        const gp = guardsPos[i];
        const bob = Math.round(Math.sin(elapsed * 3 + i) * 1);
        ctx.fillStyle = '#000000';
        ctx.fillRect(gp.x - 8, gp.y - 24 + bob, 16, 26);
        ctx.fillStyle = '#E11D64';
        ctx.fillRect(gp.x - 6, gp.y - 16 + bob, 12, 16);
        ctx.fillStyle = '#18181B';
        ctx.fillRect(gp.x - 5, gp.y - 22 + bob, 10, 8);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(gp.x - 2, gp.y - 19 + bob, 4, 3);
      }

      // 6. Afterimages, mud-spray particles & fighters
      for (const ai of afterimages) {
        ctx.fillStyle = ai.color;
        ctx.globalAlpha = Math.max(0.12, 1 - ai.age / ai.life) * 0.55;
        ctx.fillRect(ai.x - 10, ai.y - 30, 20, 30);
      }
      ctx.globalAlpha = 1;

      for (const mp of mudParticles) {
        ctx.fillStyle = mp.color;
        ctx.fillRect(Math.round(mp.x), Math.round(mp.y), mp.sz, mp.sz);
      }

      const drawFighter = (f) => {
        const fx = Math.round(f.x);
        const fy = Math.round(f.y);
        // Pixel shadow block
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(fx - 12, fy - 4, 24, 6);

        // Brace golden pixel shield aura!
        if (f.braceTimer > 0) {
          strokePixelCircle(ctx, fx, fy - 16, 22, '#FFE066', 3);
        }
        // Role pip ring beneath feet
        strokePixelCircle(ctx, fx, fy - 2, 14, f.role === 'attacker' ? '#00E5FF' : '#FF2A4B', 2);

        const spr =
          f.hp <= 0
            ? getScaledFallSprite(f.config, f.facing, 1, 38)
            : f.walkFrame > 0
            ? getScaledWalkSprite(f.config, f.facing, f.walkFrame - 1, 38)
            : getScaledIdleSprite(f.config, f.facing, 0, false, 38);
        if (spr && typeof document !== 'undefined') {
          ctx.drawImage(spr, fx - 19, fy - 35, 38, 38);
        } else {
          ctx.fillStyle = f.isLocal ? '#00B86B' : '#0C8F70';
          ctx.fillRect(fx - 10, fy - 28, 20, 28);
        }

        // Role badge above head
        const roleTag = f.role === 'attacker' ? 'ATK' : 'DEF';
        ctx.fillStyle = '#000000';
        ctx.fillRect(fx - 18, fy - 48, 36, 12);
        ctx.fillStyle = f.role === 'attacker' ? '#00E5FF' : '#FF2A4B';
        ctx.fillRect(fx - 16, fy - 46, 32, 8);
        ctx.fillStyle = '#0B0E14';
        ctx.font = 'bold 7px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(roleTag, fx, fy - 42);

        if (phase === 'ko_win' && f.isLocal) {
          drawPixelCrown(ctx, fx, fy - 52);
        }
      };

      drawFighter(rival);
      drawFighter(local);

      // 7. Sudden Death Lightning Cage bolts!
      for (const b of cageBolts) {
        for (let i = 0; i < b.pts.length - 1; i++) {
          drawPixelLine(ctx, b.pts[i].x, b.pts[i].y, b.pts[i + 1].x, b.pts[i + 1].y, '#00E5FF', 4);
        }
        fillPixelEllipse(ctx, b.tx, b.ty, 14, 7, '#E0FFFF', 2);
      }

      // 8. Sparks & rain streaks & 2-frame splash rings (strictly capped in LITE mode)
      for (const sp of sparks) {
        ctx.fillStyle = sp.color;
        ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.sz, sp.sz);
      }
      ctx.fillStyle = '#BFD7EA';
      const rainLimit = PerfConfig.isLiteMode() ? Math.min(20, rain.length) : rain.length;
      for (let ri = 0; ri < rainLimit; ri++) {
        const r = rain[ri];
        const rx = Math.round(r.x * w);
        const ry = Math.round(r.y * h);
        ctx.fillRect(rx, ry, 2, r.len);
      }
      for (const s of splashes) {
        ctx.fillStyle = '#E2E8F0';
        const rad = s.age < 0.11 ? 3 : 6;
        ctx.fillRect(s.x - rad, s.y, 2, 2);
        ctx.fillRect(s.x + rad, s.y, 2, 2);
      }

      // 9. Callouts
      for (const c of callouts) {
        ctx.font = 'bold 10px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000000';
        ctx.fillText(c.text, Math.round(c.x) + 2, Math.round(c.y) + 2);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, Math.round(c.x), Math.round(c.y));
      }

      ctx.restore();
    },

    validateMove() {
      return { valid: true };
    },

    getPlayerStatus(player) {
      if (!player.alive) return 'eliminated';
      return phase === 'ko_win' ? 'champion' : 'fighting';
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      mudParticles = [];
      sparks = [];
      afterimages = [];
      callouts = [];
      cageBolts = [];
      splashes = [];
      if (staticCanvas) {
        staticCanvas.width = 0;
        staticCanvas.height = 0;
        staticCanvas = null;
      }
      staticCtx = null;
      staticKey = '';
    },
  };
}
