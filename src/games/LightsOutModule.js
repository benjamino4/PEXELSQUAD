/**
 * LightsOutModule.js — Dramatic 5-Minute (300s) 16-bit psychological stealth
 * survival mini-game: "LIGHTS OUT: MIDNIGHT DORMITORY".
 *
 * Features:
 *   - 5-minute (05:00 / 300s) endurance timer (90s option in quick Practice)
 *   - 3-second Front Man Broadcast Cutscene intro with PA static & pixel mask
 *   - Randomized "Front Man Midnight Decrees" every 45–55s (10–15s twists):
 *       A) STATUE CURFEW      — any movement emits massive red alarm rings
 *       B) FALSE DAWN         — 2.5s hum then 6s blinding light; exposed = caught
 *       C) MIMIC SHADOWS      — 2 trap hideouts with tiny 1px flickering spark tell
 *       D) HEARTBEAT HUNT     — highest-Panic survivor gets pulsing red target ring
 *       E) LOCKDOWN SHUTTERS  — heavy steel shutter seals Left or Right bunk wing
 *   - Progressive 5-minute guard speed & flashlight cone escalation + final 20s
 *     FRENZY LOCKDOWN with an extra Central Aisle Hunter Guard
 *   - 18 bunk alcove spots; 3–4 random active hideouts per wave (7s decay,
 *     4–5s "NO SHADOWS AVAILABLE" blackout gap, strict 1-player OCCUPIED lock)
 *   - Stamina, Noise, and Panic meters (hiding/sprinting/near beams builds panic;
 *     100% triggers involuntary gasp Sound Wave Ring)
 *   - Single clean STEALTHED badge above player, vertical stacked kill-feed,
 *     and screen-shake + red spotlight flash on nearby rival eliminations
 */

import {
  DORM_BUNKS,
  DORM_CENTER,
  DORM_CRATES,
  DORM_FLOOR_BOUNDS,
  DORM_WORLD_H,
  DORM_WORLD_W,
  buildDormitoryRoomBuffer,
  drawPinkGuard,
  drawSuspendedPiggyBank,
  resolveDormCollisions,
} from '../ui/DormitoryWorld.js';
import {
  getScaledFallSprite,
  getScaledIdleSprite,
  getScaledWalkSprite,
  randomizeCharacter,
} from '../engine/CharacterEngine.js';
import { PerfConfig } from '../state/PerfConfig.js';

export const LIGHTS_OUT_DURATION_SEC = 300; // 05:00 standard endurance round
export const LIGHTS_OUT_PRACTICE_DURATION_SEC = 90; // 01:30 quick practice
export const LIGHTS_OUT_INTRO_SEC = 3.0; // 3s Front Man Broadcast cutscene

export const ACTIVE_HIDEOUT_MIN = 3;
export const ACTIVE_HIDEOUT_MAX = 4;
export const ACTIVE_HIDEOUT_COUNT = 3; // backwards-compat export
export const HIDEOUT_ACTIVE_SEC = 7.0;
export const HIDEOUT_GAP_MIN_SEC = 4.0;
export const HIDEOUT_GAP_MAX_SEC = 5.0;
export const HIDEOUT_GAP_SEC = 4.0; // backwards-compat export
export const FRENZY_THRESHOLD_SEC = 20.0;

export const MIDNIGHT_DECREES = [
  {
    id: 'statue_curfew',
    title: 'STATUE CURFEW',
    subtitle: 'ANY MOVEMENT TRIGGERS RED ALARMS!',
    durationSec: 10.0,
  },
  {
    id: 'false_dawn',
    title: 'FALSE DAWN',
    subtitle: 'TAKE COVER! LIGHTS SLAM ON IN 2.5S!',
    durationSec: 8.5, // 2.5s hum warning + 6.0s blinding light
    warnSec: 2.5,
  },
  {
    id: 'mimic_shadows',
    title: 'MIMIC SHADOWS',
    subtitle: '2 HIDEOUTS ARE RIGGED TRAPS!',
    durationSec: 14.0,
  },
  {
    id: 'heartbeat_hunt',
    title: 'HEARTBEAT HUNT',
    subtitle: 'HIGHEST PANIC TARGETED!',
    durationSec: 10.0,
  },
  {
    id: 'lockdown_shutters',
    title: 'LOCKDOWN SHUTTERS',
    subtitle: 'BUNK WING SEALED! MOVE INWARD!',
    durationSec: 14.0,
  },
];

const PLAYER_RADIUS = 11;
const WALK_SPEED = 114;
const SPRINT_SPEED = 200;
const GUARD_PATROL_SPEED = 86;
const GUARD_INVESTIGATE_SPEED = 142;
const GUARD_CHASE_SPEED = 172;
const GUARD_CONE_RANGE = 242;
const GUARD_CONE_HALF_ANGLE = 0.42; // ~48 deg base wide beam
const SOUND_RING_SPRINT_MAX = 240;
const SOUND_RING_GASP_MAX = 265;
const SOUND_RING_CRATE_MAX = 295;
const SOUND_RING_ALARM_MAX = 360;
const SOUND_RING_TRAP_MAX = 430;

const STAMINA_DRAIN_RATE = 28;
const STAMINA_RECOVER_RATE = 21;
const STAMINA_RESUME_MIN = 18;

const PANIC_HIDE_RATE = 26;
const PANIC_SPRINT_RATE = 34;
const PANIC_BEAM_NEAR_RATE = 18;
const PANIC_RECOVER_RATE = 22;

const SHUTTER_LEFT_X = 300;
const SHUTTER_RIGHT_X = 1300;

// 18 possible bunk bed alcove coordinates across the dormitory (collision-free)
export const SHADOW_BUNK_HIDEOUTS = [
  // Outer West alcoves
  { id: 'hide_ow1_n', x: 86, y: 230, w: 120, h: 36, label: 'BUNK A1' },
  { id: 'hide_ow1_s', x: 86, y: 356, w: 120, h: 36, label: 'BUNK A2' },
  { id: 'hide_ow2_s', x: 86, y: 538, w: 120, h: 36, label: 'BUNK A3' },
  { id: 'hide_ow3_n', x: 86, y: 660, w: 120, h: 36, label: 'BUNK A4' },
  { id: 'hide_ow3_s', x: 86, y: 786, w: 120, h: 36, label: 'BUNK A5' },
  { id: 'hide_ow4_s', x: 86, y: 968, w: 120, h: 36, label: 'BUNK A6' },
  // Inner West alcoves
  { id: 'hide_iw1_n', x: 330, y: 304, w: 120, h: 36, label: 'BUNK B1' },
  { id: 'hide_iw1_s', x: 330, y: 430, w: 120, h: 36, label: 'BUNK B2' },
  { id: 'hide_iw2_n', x: 330, y: 734, w: 120, h: 36, label: 'BUNK B3' },
  { id: 'hide_iw2_s', x: 330, y: 860, w: 120, h: 36, label: 'BUNK B4' },
  // Outer East alcoves
  { id: 'hide_oe1_s', x: 1394, y: 356, w: 120, h: 36, label: 'BUNK C1' },
  { id: 'hide_oe2_s', x: 1394, y: 538, w: 120, h: 36, label: 'BUNK C2' },
  { id: 'hide_oe3_s', x: 1394, y: 786, w: 120, h: 36, label: 'BUNK C3' },
  { id: 'hide_oe4_s', x: 1394, y: 968, w: 120, h: 36, label: 'BUNK C4' },
  // Inner East alcoves
  { id: 'hide_ie1_n', x: 1150, y: 304, w: 120, h: 36, label: 'BUNK D1' },
  { id: 'hide_ie1_s', x: 1150, y: 430, w: 120, h: 36, label: 'BUNK D2' },
  { id: 'hide_ie2_n', x: 1150, y: 710, w: 120, h: 36, label: 'BUNK D3' },
  { id: 'hide_ie2_s', x: 1150, y: 836, w: 120, h: 36, label: 'BUNK D4' },
];

const GUARD_PATROLS = [
  {
    shape: 'triangle',
    points: [
      { x: 266, y: 260 },
      { x: 266, y: 980 },
      { x: 516, y: 980 },
      { x: 516, y: 260 },
    ],
  },
  {
    shape: 'circle',
    points: [
      { x: 1334, y: 260 },
      { x: 1334, y: 980 },
      { x: 1084, y: 980 },
      { x: 1084, y: 260 },
    ],
  },
  {
    shape: 'square',
    points: [
      { x: 560, y: 310 },
      { x: 1040, y: 310 },
      { x: 1040, y: 520 },
      { x: 560, y: 520 },
    ],
  },
  {
    shape: 'triangle',
    points: [
      { x: 1040, y: 890 },
      { x: 560, y: 890 },
      { x: 560, y: 690 },
      { x: 1040, y: 690 },
    ],
  },
  {
    shape: 'circle',
    points: [
      { x: 160, y: 640 },
      { x: 580, y: 640 },
      { x: 580, y: 1040 },
      { x: 160, y: 1040 },
    ],
  },
  {
    shape: 'square',
    points: [
      { x: 1440, y: 640 },
      { x: 1020, y: 640 },
      { x: 1020, y: 1040 },
      { x: 1440, y: 1040 },
    ],
  },
];

const CENTRAL_FRENZY_PATROL = {
  id: 'hunter_central',
  shape: 'square',
  points: [
    { x: 800, y: 260 },
    { x: 800, y: 1040 },
    { x: 640, y: 1040 },
    { x: 640, y: 600 },
    { x: 960, y: 600 },
    { x: 960, y: 1040 },
  ],
};

const EXIT_STROBES = [
  { x: 740, y: 186 },
  { x: 860, y: 186 },
  { x: 72, y: 210 },
  { x: 1528, y: 210 },
  { x: 72, y: 1110 },
  { x: 1528, y: 1110 },
];

const BOT_COLORS = [
  '#00B86B', '#0FA36B', '#0C8F70', '#16A394', '#1A936F', '#2B9348',
];

function segHitsRect(x1, y1, x2, y2, r) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-6) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function hasLineOfSight(x1, y1, x2, y2) {
  for (let i = 0; i < DORM_BUNKS.length; i++) {
    const b = DORM_BUNKS[i];
    const rect = { x: b.x + 6, y: b.y + 18, w: b.w - 12, h: b.h - 24 };
    if (segHitsRect(x1, y1, x2, y2, rect)) return false;
  }
  return true;
}

function isNearBunkCover(x, y, margin = 38) {
  for (let i = 0; i < DORM_BUNKS.length; i++) {
    const b = DORM_BUNKS[i];
    if (
      x >= b.x - margin &&
      x <= b.x + b.w + margin &&
      y >= b.y - margin &&
      y <= b.y + b.h + margin
    ) {
      return true;
    }
  }
  return false;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function isPointInRect(x, y, h) {
  return x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h;
}

function isTouchingCrate(x, y, radius = PLAYER_RADIUS + 4) {
  for (let i = 0; i < DORM_CRATES.length; i++) {
    const c = DORM_CRATES[i];
    const cx = Math.max(c.x, Math.min(x, c.x + c.w));
    const cy = Math.max(c.y, Math.min(y, c.y + c.h));
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy <= radius * radius) return true;
  }
  return false;
}

function facingFromVec(dx, dy, fallback = 'front') {
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'front' : 'back';
}

function drawFrontManMask(ctx, cx, cy, scale = 2) {
  // Crisp geometric 16-bit silhouetted Front Man faceted mask
  const s = scale;
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(cx - 8 * s, cy - 10 * s, 16 * s, 20 * s);
  // Hood silhouette
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(cx - 10 * s, cy - 12 * s, 20 * s, 22 * s);
  ctx.fillStyle = '#0A0D12';
  ctx.fillRect(cx - 7 * s, cy - 9 * s, 14 * s, 17 * s);
  // Angular facets (specular gunmetal)
  ctx.fillStyle = '#4B5563';
  ctx.fillRect(cx - 6 * s, cy - 8 * s, 4 * s, 3 * s);
  ctx.fillRect(cx + 2 * s, cy - 8 * s, 4 * s, 3 * s);
  ctx.fillRect(cx - 1 * s, cy - 6 * s, 2 * s, 9 * s);
  // Dark recessed visor eyes
  ctx.fillStyle = '#000000';
  ctx.fillRect(cx - 5 * s, cy - 4 * s, 4 * s, 2 * s);
  ctx.fillRect(cx + 1 * s, cy - 4 * s, 4 * s, 2 * s);
  // Subtle crimson visor glint
  ctx.fillStyle = '#FF2A4B';
  ctx.fillRect(cx - 4 * s, cy - 4 * s, 1 * s, 1 * s);
  ctx.fillRect(cx + 3 * s, cy - 4 * s, 1 * s, 1 * s);
  // Cheek & jaw facets
  ctx.fillStyle = '#374151';
  ctx.fillRect(cx - 5 * s, cy + 1 * s, 3 * s, 4 * s);
  ctx.fillRect(cx + 2 * s, cy + 1 * s, 3 * s, 4 * s);
  ctx.fillStyle = '#1F2937';
  ctx.fillRect(cx - 3 * s, cy + 5 * s, 6 * s, 3 * s);
}

function drawPASpeakerIcon(ctx, x, y, waveOn) {
  ctx.fillStyle = '#FFE066';
  ctx.fillRect(x, y + 3, 4, 6);
  ctx.fillRect(x + 4, y + 1, 3, 10);
  ctx.fillRect(x + 7, y - 1, 2, 14);
  if (waveOn) {
    ctx.fillStyle = '#FF2A4B';
    ctx.fillRect(x + 11, y + 2, 2, 8);
    ctx.fillRect(x + 15, y, 2, 12);
  }
}

export function createLightsOutModule() {
  let arena = null;
  let crowd = null;
  let rng = Math.random;
  let isPractice = false;

  let roomBuffer = null;
  let darkCanvas = null;
  let darkCtx = null;
  let botAiAccum = 0;

  let phase = 'intro'; // 'intro' | 'play' | 'caught' | 'win'
  let introTimeLeft = LIGHTS_OUT_INTRO_SEC;
  let totalDurationSec = LIGHTS_OUT_DURATION_SEC;
  let timeLeft = LIGHTS_OUT_DURATION_SEC;
  let elapsed = 0;
  let roundResult = null;
  let flashEvent = null;
  let shakeAmp = 0;
  let nearbyKillFlashTimer = 0;

  // Randomized decaying hideouts (3–4 active, 7s decay, 4–5s gap)
  let hideoutPhase = 'active'; // 'active' | 'gap'
  let hideoutTimer = HIDEOUT_ACTIVE_SEC;
  let activeHideouts = [];
  let prevHideoutIds = new Set();
  let blockedByOccupied = false;

  // Frenzy Lockdown (final 20s)
  let frenzyActive = false;
  let frenzyPulseTimer = 0;

  // Front Man Midnight Decrees
  let nextDecreeTimer = 48.0;
  let activeDecree = null; // { id, title, subtitle, remaining, duration, warnSec?, shutterSide? }
  let prevDecreeId = null;
  let decreeStaticTimer = 0;
  let shutterSide = null; // 'left' | 'right' | null
  let huntTargetId = null;
  let falseDawnLit = false;

  // Local player stealth, stamina & panic state
  let local = {
    x: 800,
    y: 605,
    facing: 'front',
    walkDist: 0,
    walkFrame: 0,
    sprinting: false,
    exhausted: false,
    hidden: false,
    hideoutId: null,
    noiseLevel: 0,
    panicLevel: 0,
    staminaLevel: 100,
    gaspBannerTimer: 0,
    curfewRingCd: 0,
    sprintRingCd: 0,
    crateBumpCd: 0,
    alive: true,
  };

  let cam = { x: 800, y: 605 };
  let lastView = { w: 360, h: 640, zoom: 1.35 };

  let guards = [];
  let bots = [];
  let soundRings = [];
  let feed = [];
  let feedSeq = 0;
  let aliveCount = 120;
  let totalStartPlayers = 120;
  let nearestGuardDist = 999;
  let tensionLevel = 0;

  const pushFeed = (text, kind = 'bad') => {
    feedSeq += 1;
    feed.unshift({ id: feedSeq, text, kind, age: 0 });
    if (feed.length > 4) feed.pop();
  };

  const getProgressRatio = () => {
    if (totalDurationSec <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - timeLeft / totalDurationSec));
  };

  const getConeHalfAngle = () => {
    // Progressive widening across the 5-minute endurance clock (up to +28%), plus +25% in Frenzy
    const progMult = 1 + getProgressRatio() * 0.28;
    const frenzyMult = frenzyActive ? 1.25 : 1.0;
    return GUARD_CONE_HALF_ANGLE * progMult * frenzyMult;
  };

  const getGuardSpeedMult = () => {
    // Progressive ramp from 1.0x -> 1.30x across the match, plus Frenzy +30%
    const progMult = 1 + getProgressRatio() * 0.30;
    return frenzyActive ? Math.max(1.3, progMult * 1.15) : progMult;
  };

  const clampByShutter = (x, y, radius = PLAYER_RADIUS) => {
    let cx = x;
    if (shutterSide === 'left') cx = Math.max(SHUTTER_LEFT_X + radius + 4, cx);
    if (shutterSide === 'right') cx = Math.min(SHUTTER_RIGHT_X - radius - 4, cx);
    return resolveDormCollisions(cx, y, radius);
  };

  const pickActiveHideouts = ({ forceMimic = false } = {}) => {
    const useMimic = forceMimic || activeDecree?.id === 'mimic_shadows';
    const wantCount = useMimic
      ? 4
      : ACTIVE_HIDEOUT_MIN + Math.floor(rng() * (ACTIVE_HIDEOUT_MAX - ACTIVE_HIDEOUT_MIN + 1));

    let candidates = SHADOW_BUNK_HIDEOUTS.filter((h) => !prevHideoutIds.has(h.id));
    if (shutterSide === 'left') {
      candidates = candidates.filter((h) => h.x >= SHUTTER_LEFT_X + 6);
    } else if (shutterSide === 'right') {
      candidates = candidates.filter((h) => h.x + h.w <= SHUTTER_RIGHT_X - 6);
    }
    const pool =
      candidates.length >= wantCount
        ? [...candidates]
        : SHADOW_BUNK_HIDEOUTS.filter((h) =>
            shutterSide === 'left'
              ? h.x >= SHUTTER_LEFT_X + 6
              : shutterSide === 'right'
              ? h.x + h.w <= SHUTTER_RIGHT_X - 6
              : true
          );

    const picked = [];
    while (picked.length < wantCount && pool.length > 0) {
      const idx = Math.floor(rng() * pool.length);
      const spot = pool.splice(idx, 1)[0];
      picked.push({
        ...spot,
        occupantId: null,
        remaining: HIDEOUT_ACTIVE_SEC,
        isTrap: false,
        trapTriggered: false,
      });
    }

    // Rig 2 trap hideouts during Mimic Shadows decree!
    if (useMimic && picked.length >= 2) {
      const trapIndices = [];
      while (trapIndices.length < 2) {
        const ti = Math.floor(rng() * picked.length);
        if (!trapIndices.includes(ti)) trapIndices.push(ti);
      }
      for (const ti of trapIndices) picked[ti].isTrap = true;
    }

    prevHideoutIds = new Set(picked.map((h) => h.id));
    activeHideouts = picked;
    hideoutPhase = 'active';
    hideoutTimer = HIDEOUT_ACTIVE_SEC;
  };

  const clearHideoutOccupancy = (entityId) => {
    for (let i = 0; i < activeHideouts.length; i++) {
      if (activeHideouts[i].occupantId === entityId) {
        activeHideouts[i].occupantId = null;
      }
    }
  };

  const findHideoutAt = (x, y) => {
    if (hideoutPhase !== 'active') return null;
    for (let i = 0; i < activeHideouts.length; i++) {
      if (isPointInRect(x, y, activeHideouts[i])) return activeHideouts[i];
    }
    return null;
  };

  const emitSoundRing = (x, y, maxRadius, sourceId = 'local', kind = 'sprint') => {
    const isCrate = kind === 'crate' || kind === true;
    const isGasp = kind === 'gasp';
    const isAlarm = kind === 'alarm' || kind === 'trap';
    soundRings.push({
      x,
      y,
      r: 10,
      maxR: maxRadius,
      speed: isAlarm ? 340 : isCrate ? 300 : isGasp ? 275 : 260,
      sourceId,
      isCrate,
      isGasp,
      isAlarm,
      alertedIds: new Set(),
    });
    const maxRings = PerfConfig.isLiteMode() ? 12 : 32;
    while (soundRings.length > maxRings) soundRings.shift();

    if (sourceId === 'local') {
      local.noiseLevel = Math.min(
        100,
        local.noiseLevel + (isAlarm ? 70 : isCrate ? 52 : isGasp ? 55 : 32)
      );
    }
  };

  const triggerTrapHideout = (hd, entityId) => {
    hd.trapTriggered = true;
    hd.occupantId = null;
    emitSoundRing(hd.x + hd.w / 2, hd.y + hd.h / 2, SOUND_RING_TRAP_MAX, entityId, 'trap');
    shakeAmp = Math.max(shakeAmp, 12);
    flashEvent = 'red';
    // Pull closest 2 guards immediately to this bunk!
    const sorted = [...guards].sort(
      (a, b) =>
        Math.hypot(a.x - hd.x, a.y - hd.y) - Math.hypot(b.x - hd.x, b.y - hd.y)
    );
    for (let i = 0; i < Math.min(2, sorted.length); i++) {
      const g = sorted[i];
      g.state = 'chase';
      g.targetX = hd.x + hd.w / 2;
      g.targetY = hd.y + hd.h / 2;
      g.alertTimer = 5.5;
      g.alertIcon = '!';
      if (entityId === 'local') g.chasingTargetId = 'local';
    }
    if (entityId === 'local') {
      local.panicLevel = Math.min(100, local.panicLevel + 40);
      pushFeed('MIMIC TRAP! GUARDS INCOMING!', 'bad');
    } else {
      pushFeed('TRAP TRIGGERED IN DORM!', 'bad');
    }
  };

  const tryEnterHideout = (entityId, x, y, canHide) => {
    if (!canHide || hideoutPhase !== 'active') {
      clearHideoutOccupancy(entityId);
      return { hidden: false, hideoutId: null, occupiedByOther: false };
    }
    const hd = findHideoutAt(x, y);
    if (!hd) {
      clearHideoutOccupancy(entityId);
      return { hidden: false, hideoutId: null, occupiedByOther: false };
    }
    if (hd.isTrap) {
      if (!hd.trapTriggered) triggerTrapHideout(hd, entityId);
      clearHideoutOccupancy(entityId);
      return { hidden: false, hideoutId: null, occupiedByOther: false };
    }
    if (hd.occupantId && hd.occupantId !== entityId) {
      clearHideoutOccupancy(entityId);
      return { hidden: false, hideoutId: null, occupiedByOther: true };
    }
    if (hd.occupantId !== entityId) {
      clearHideoutOccupancy(entityId);
      hd.occupantId = entityId;
    }
    return { hidden: true, hideoutId: hd.id, occupiedByOther: false };
  };

  const makeGuard = (id, shape, points) => {
    const start = points[0];
    const next = points[1] || start;
    return {
      id,
      shape,
      points,
      wpIndex: points.length > 1 ? 1 : 0,
      x: start.x,
      y: start.y,
      angle: Math.atan2(next.y - start.y, next.x - start.x),
      state: 'patrol',
      targetX: next.x,
      targetY: next.y,
      alertTimer: 0,
      alertIcon: '',
      chasingTargetId: null,
      breathe: rng() * 6,
      checkBehindCd: 2.8 + rng() * 3.8,
      checkBehindTimer: 0,
      checkBehindAngle: 0,
      sweepTimer: 0,
      sweepBaseAngle: 0,
    };
  };

  const initGuards = () => {
    guards = GUARD_PATROLS.map((gp, idx) => makeGuard(`hunter_${idx}`, gp.shape, gp.points));
  };

  const activateFrenzyLockdown = () => {
    if (frenzyActive) return;
    frenzyActive = true;
    frenzyPulseTimer = 1.8;
    flashEvent = 'red';
    shakeAmp = 12;
    if (!guards.some((g) => g.id === CENTRAL_FRENZY_PATROL.id)) {
      guards.push(
        makeGuard(CENTRAL_FRENZY_PATROL.id, CENTRAL_FRENZY_PATROL.shape, CENTRAL_FRENZY_PATROL.points)
      );
    }
    pushFeed('FRENZY LOCKDOWN! +1 GUARD!', 'bad');
  };

  const triggerDecree = (forcedId = null) => {
    let spec = null;
    if (forcedId) {
      spec = MIDNIGHT_DECREES.find((d) => d.id === forcedId) || MIDNIGHT_DECREES[0];
    } else {
      const choices = MIDNIGHT_DECREES.filter((d) => d.id !== prevDecreeId);
      spec = choices[Math.floor(rng() * choices.length)] || MIDNIGHT_DECREES[0];
    }
    prevDecreeId = spec.id;
    decreeStaticTimer = 0.78;
    flashEvent = 'red';
    shakeAmp = Math.max(shakeAmp, 10);
    falseDawnLit = false;
    shutterSide = null;
    huntTargetId = null;

    activeDecree = {
      id: spec.id,
      title: spec.title,
      subtitle: spec.subtitle,
      duration: spec.durationSec,
      remaining: spec.durationSec,
      warnSec: spec.warnSec || 0,
      shutterSide: null,
    };

    if (spec.id === 'mimic_shadows') {
      pickActiveHideouts({ forceMimic: true });
      pushFeed('DECREE: MIMIC SHADOWS!', 'bad');
    } else if (spec.id === 'lockdown_shutters') {
      shutterSide = rng() < 0.5 ? 'left' : 'right';
      activeDecree.shutterSide = shutterSide;
      // Push local & bots safely inside the sealed wing
      const pushedLocal = clampByShutter(local.x, local.y, PLAYER_RADIUS);
      local.x = pushedLocal.x;
      local.y = pushedLocal.y;
      for (const b of bots) {
        if (!b.alive) continue;
        const p = clampByShutter(b.x, b.y, PLAYER_RADIUS);
        b.x = p.x;
        b.y = p.y;
      }
      // Re-roll any active hideout trapped inside the sealed shutter
      if (hideoutPhase === 'active') {
        activeHideouts = activeHideouts.filter((h) =>
          shutterSide === 'left' ? h.x >= SHUTTER_LEFT_X + 6 : h.x + h.w <= SHUTTER_RIGHT_X - 6
        );
      }
      pushFeed(`DECREE: ${shutterSide.toUpperCase()} WING SEALED!`, 'bad');
    } else if (spec.id === 'heartbeat_hunt') {
      pushFeed('DECREE: HEARTBEAT HUNT!', 'bad');
    } else if (spec.id === 'false_dawn') {
      pushFeed('DECREE: FALSE DAWN IN 2.5S!', 'bad');
    } else if (spec.id === 'statue_curfew') {
      pushFeed('DECREE: STATUE CURFEW! FREEZE!', 'bad');
    }
  };

  const endActiveDecree = () => {
    if (!activeDecree) return;
    if (activeDecree.id === 'lockdown_shutters') shutterSide = null;
    if (activeDecree.id === 'false_dawn') falseDawnLit = false;
    if (activeDecree.id === 'heartbeat_hunt') huntTargetId = null;
    activeDecree = null;
    nextDecreeTimer = 45 + rng() * 10; // Next unpredictable decree in 45–55s
    pushFeed('DECREE ENDED · STAY ALERT', 'good');
  };

  const initBots = () => {
    bots = [];
    const total = Math.max(14, Math.min(22, Math.floor((crowd?.players?.length || 80) / 5)));
    for (let i = 0; i < total; i++) {
      const startX = 240 + rng() * 1120;
      const startY = 260 + rng() * 760;
      const pos = resolveDormCollisions(startX, startY, PLAYER_RADIUS);
      const cfg = randomizeCharacter(rng);
      cfg.bodyColor = BOT_COLORS[i % BOT_COLORS.length];
      bots.push({
        id: `bot_${i}`,
        number: String(1 + Math.floor(rng() * 456)).padStart(3, '0'),
        config: cfg,
        color: cfg.bodyColor,
        x: pos.x,
        y: pos.y,
        tx: pos.x,
        ty: pos.y,
        facing: 'front',
        walkDist: 0,
        walkFrame: 0,
        sprinting: false,
        hidden: false,
        hideoutId: null,
        panicLevel: rng() * 35,
        alive: true,
        fallAge: 0,
        thinkTimer: 0.4 + rng() * 2.2,
        ringCd: 0.5,
      });
    }
  };

  const triggerLocalCaught = (guard, reason = 'NIGHT PATROL GUARD') => {
    if (phase !== 'play') return;
    flashEvent = 'red';
    shakeAmp = 14;
    clearHideoutOccupancy('local');

    if (isPractice) {
      timeLeft = Math.max(1, timeLeft - 8);
      const spotPool = activeHideouts.length > 0 ? activeHideouts : SHADOW_BUNK_HIDEOUTS;
      let bestHide = spotPool[0];
      let bestD = -1;
      for (const h of spotPool) {
        if (h.isTrap) continue;
        const d = Math.hypot(h.x + h.w / 2 - (guard?.x || 800), h.y + h.h / 2 - (guard?.y || 600));
        if (d > bestD) {
          bestD = d;
          bestHide = h;
        }
      }
      local.x = bestHide.x + bestHide.w / 2;
      local.y = bestHide.y + bestHide.h / 2;
      local.noiseLevel = 0;
      local.panicLevel = 0;
      local.staminaLevel = 100;
      local.exhausted = false;
      if (hideoutPhase === 'active' && bestHide.occupantId === null && !bestHide.isTrap) {
        bestHide.occupantId = 'local';
        local.hidden = true;
        local.hideoutId = bestHide.id;
      } else {
        local.hidden = false;
        local.hideoutId = null;
      }
      if (guard) {
        guard.state = 'patrol';
        guard.alertTimer = 0;
        guard.alertIcon = '';
        guard.chasingTargetId = null;
      }
      pushFeed('SPOTTED! -8S PENALTY', 'bad');
      return;
    }

    phase = 'caught';
    local.alive = false;
    if (crowd?.localPlayer) {
      crowd.localPlayer.alive = false;
      crowd.localPlayer.eliminatedBy = reason;
    }
    roundResult = {
      survived: false,
      rank: Math.min(totalStartPlayers, aliveCount + 1),
      totalPlayers: totalStartPlayers,
      survivorsCount: Math.max(1, aliveCount - 1),
      survivedSeconds: elapsed,
      killedBy: reason,
    };
  };

  const isPointInGuardCone = (g, px, py) => {
    const dx = px - g.x;
    const dy = py - g.y;
    const dist = Math.hypot(dx, dy);
    if (dist > GUARD_CONE_RANGE) return false;
    const ang = Math.atan2(dy, dx);
    if (Math.abs(normalizeAngle(ang - g.angle)) > getConeHalfAngle()) return false;
    return hasLineOfSight(g.x, g.y, px, py);
  };

  const computeConePolyPoints = (g, rays = 14) => {
    const halfAngle = getConeHalfAngle();
    const pts = [{ x: g.x, y: g.y }];
    for (let i = 0; i <= rays; i++) {
      const a = g.angle - halfAngle + (i / rays) * (halfAngle * 2);
      const ex = g.x + Math.cos(a) * GUARD_CONE_RANGE;
      const ey = g.y + Math.sin(a) * GUARD_CONE_RANGE;
      let bestT = 1;
      for (let bi = 0; bi < DORM_BUNKS.length; bi++) {
        const b = DORM_BUNKS[bi];
        const r = { x: b.x + 6, y: b.y + 18, w: b.w - 12, h: b.h - 24 };
        if (segHitsRect(g.x, g.y, ex, ey, r)) {
          let lo = 0;
          let hi = bestT;
          for (let s = 0; s < 5; s++) {
            const mid = (lo + hi) * 0.5;
            if (
              segHitsRect(
                g.x,
                g.y,
                g.x + Math.cos(a) * GUARD_CONE_RANGE * mid,
                g.y + Math.sin(a) * GUARD_CONE_RANGE * mid,
                r
              )
            ) {
              hi = mid;
            } else {
              lo = mid;
            }
          }
          bestT = Math.min(bestT, lo);
        }
      }
      pts.push({
        x: Math.round(g.x + Math.cos(a) * GUARD_CONE_RANGE * bestT),
        y: Math.round(g.y + Math.sin(a) * GUARD_CONE_RANGE * bestT),
      });
    }
    return pts;
  };

  const ensureDarkCanvas = (w, h) => {
    if (typeof document === 'undefined') return false;
    if (!darkCanvas) {
      darkCanvas = document.createElement('canvas');
      darkCtx = darkCanvas.getContext('2d');
    }
    if (darkCanvas.width !== w || darkCanvas.height !== h) {
      darkCanvas.width = w;
      darkCanvas.height = h;
    }
    return Boolean(darkCtx);
  };

  const drawEntitySprite = (ctx, sx, sy, cfg, facing, walkFrame, alive, hidden, fallAge, isLocal) => {
    ctx.save();
    if (hidden) ctx.globalAlpha = isLocal ? 0.44 : 0.26;
    const drawSize = 36;
    if (typeof document !== 'undefined' && cfg) {
      const spr = !alive
        ? getScaledFallSprite(cfg, facing, Math.min(1, fallAge * 2), drawSize)
        : walkFrame > 0
        ? getScaledWalkSprite(cfg, facing, walkFrame - 1, drawSize)
        : getScaledIdleSprite(cfg, facing, 0, false, drawSize);
      if (spr) {
        ctx.fillStyle = hidden ? 'rgba(0, 229, 255, 0.22)' : 'rgba(0, 0, 0, 0.48)';
        ctx.fillRect(Math.round(sx - 11), Math.round(sy - 3), 22, 6);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(spr, Math.round(sx - drawSize / 2), Math.round(sy - drawSize + 4), drawSize, drawSize);
      }
    } else {
      ctx.fillStyle = alive ? (cfg?.bodyColor || '#00B86B') : '#7F1D1D';
      ctx.fillRect(Math.round(sx - 10), Math.round(sy - 24), 20, 24);
    }
    ctx.restore();
  };

  return {
    id: 'lights_out',
    isScreenSpace: true,
    controlMode: 'lights_out',

    init(arenaCtx, crowdCtx) {
      arena = arenaCtx;
      crowd = crowdCtx;
      rng = arenaCtx?.rng || Math.random;
      isPractice = Boolean(arenaCtx?.roundSpec?.practice);

      const dur =
        Number(arenaCtx?.roundSpec?.durationSec) ||
        (isPractice ? LIGHTS_OUT_PRACTICE_DURATION_SEC : LIGHTS_OUT_DURATION_SEC);
      totalDurationSec = dur;
      timeLeft = dur;
      introTimeLeft = arenaCtx?.roundSpec?.skipIntro ? 0 : LIGHTS_OUT_INTRO_SEC;
      phase = introTimeLeft > 0 ? 'intro' : 'play';
      elapsed = 0;
      roundResult = null;
      flashEvent = null;
      shakeAmp = 0;
      nearbyKillFlashTimer = 0;
      soundRings = [];
      feed = [];
      feedSeq = 0;
      prevHideoutIds = new Set();
      blockedByOccupied = false;
      frenzyActive = false;
      frenzyPulseTimer = 0;

      nextDecreeTimer = 45 + rng() * 10;
      activeDecree = null;
      prevDecreeId = null;
      decreeStaticTimer = 0;
      shutterSide = null;
      huntTargetId = null;
      falseDawnLit = false;

      const spawnX = 800;
      const spawnY = 605;
      local = {
        x: spawnX,
        y: spawnY,
        facing: 'front',
        walkDist: 0,
        walkFrame: 0,
        sprinting: false,
        exhausted: false,
        hidden: false,
        hideoutId: null,
        noiseLevel: 0,
        panicLevel: 0,
        staminaLevel: 100,
        gaspBannerTimer: 0,
        curfewRingCd: 0,
        sprintRingCd: 0,
        crateBumpCd: 0,
        alive: true,
      };
      cam = { x: spawnX, y: spawnY };
      totalStartPlayers = Math.max(40, crowd?.players?.length || 120);
      aliveCount = totalStartPlayers;
      nearestGuardDist = 999;
      tensionLevel = 0;

      if (typeof document !== 'undefined' && !roomBuffer) {
        roomBuffer = buildDormitoryRoomBuffer();
      }
      pickActiveHideouts();
      initGuards();
      initBots();
      pushFeed('LIGHTS OUT! TRUST NO SHADOW.', 'bad');
    },

    triggerDecreeForTest(decreeId) {
      triggerDecree(decreeId);
    },

    getState() {
      const localHd = activeHideouts.find((h) => h.id === local.hideoutId) || null;
      return {
        phase,
        introTimeLeft,
        timeLeft,
        totalDurationSec,
        aliveCount,
        hidden: local.hidden,
        hideoutId: local.hideoutId,
        hideoutRemaining: localHd ? Math.max(0, localHd.remaining) : 0,
        hideoutPhase,
        hideoutTimer: Math.max(0, hideoutTimer),
        activeHideoutCount: hideoutPhase === 'active' ? activeHideouts.length : 0,
        activeHideouts: activeHideouts.map((h) => ({
          id: h.id,
          x: h.x,
          y: h.y,
          w: h.w,
          h: h.h,
          remaining: Math.max(0, h.remaining),
          occupantId: h.occupantId,
          isTrap: Boolean(h.isTrap),
        })),
        blockedByOccupied,
        frenzyActive,
        activeDecree: activeDecree ? { ...activeDecree } : null,
        nextDecreeIn: Math.max(0, nextDecreeTimer),
        shutterSide,
        falseDawnLit,
        huntTargetId,
        coneHalfAngle: getConeHalfAngle(),
        guardSpeedMult: getGuardSpeedMult(),
        sprinting: local.sprinting,
        noiseLevel: Math.round(local.noiseLevel),
        panicLevel: Math.round(local.panicLevel),
        staminaLevel: Math.round(local.staminaLevel),
        tensionLevel,
        nearestGuardDist: Math.round(nearestGuardDist),
        soundRingCount: soundRings.length,
        guardCount: guards.length,
        guards: guards.map((g) => ({
          id: g.id,
          x: g.x,
          y: g.y,
          angle: g.angle,
          state: g.state,
        })),
        local: {
          x: local.x,
          y: local.y,
          hidden: local.hidden,
          noiseLevel: local.noiseLevel,
          panicLevel: local.panicLevel,
          staminaLevel: local.staminaLevel,
        },
        feed,
      };
    },

    getBannerState() {
      if (phase === 'intro') {
        return { phase: 'red', text: `FRONT MAN BROADCAST · ${introTimeLeft.toFixed(1)}S` };
      }
      if (phase === 'caught') {
        return { phase: 'red', text: 'ELIMINATED IN BLACKOUT!' };
      }
      if (phase === 'win') {
        return { phase: 'green', text: 'DAWN BREAKS! SURVIVED!' };
      }
      if (activeDecree) {
        if (activeDecree.id === 'false_dawn' && !falseDawnLit) {
          const warnLeft = Math.max(0.1, activeDecree.remaining - (activeDecree.duration - activeDecree.warnSec));
          return { phase: 'red', text: `FALSE DAWN · COVER IN ${warnLeft.toFixed(1)}S!` };
        }
        return { phase: 'red', text: `${activeDecree.title} · ${Math.max(1, Math.ceil(activeDecree.remaining))}S` };
      }
      if (hideoutPhase === 'gap') {
        return {
          phase: 'red',
          text: `NEXT SHADOWS IN: ${Math.max(1, Math.ceil(hideoutTimer))}S`,
        };
      }
      const anyChasing = guards.some((g) => g.state === 'chase' && g.chasingTargetId === 'local');
      if (anyChasing) {
        return { phase: 'red', text: 'SPOTTED! BREAK LINE OF SIGHT!' };
      }
      if (frenzyActive) {
        return { phase: 'red', text: `FRENZY LOCKDOWN · ${Math.ceil(timeLeft)}S` };
      }
      if (local.hidden) {
        return { phase: 'green', text: `SHADOW CLOSING · ${Math.max(1, Math.ceil(hideoutTimer))}S` };
      }
      if (tensionLevel > 0.65) {
        return { phase: 'transition', text: 'PATROL NEARBY! FREEZE!' };
      }
      const mm = Math.floor(Math.max(0, Math.ceil(timeLeft)) / 60);
      const ss = String(Math.max(0, Math.ceil(timeLeft)) % 60).padStart(2, '0');
      return { phase: 'green', text: `SURVIVE UNTIL DAWN · ${mm}:${ss}` };
    },

    getMetrics() {
      return {
        aliveCount,
        roundTimeRemaining: phase === 'intro' ? timeLeft : Math.max(0, timeLeft),
        elapsedSimTime: elapsed,
      };
    },

    consumeFeedbackFlash() {
      const f = flashEvent;
      flashEvent = null;
      return f;
    },

    emitNoiseAt(x, y, maxR = SOUND_RING_SPRINT_MAX, sourceId = 'local', isCrate = false) {
      emitSoundRing(x, y, maxR, sourceId, isCrate ? 'crate' : 'sprint');
    },

    update(dt, input = {}) {
      if (phase === 'caught' || phase === 'win') return;
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      elapsed += safeDt;
      shakeAmp = Math.max(0, shakeAmp - safeDt * 24);
      frenzyPulseTimer = Math.max(0, frenzyPulseTimer - safeDt);
      decreeStaticTimer = Math.max(0, decreeStaticTimer - safeDt);
      nearbyKillFlashTimer = Math.max(0, nearbyKillFlashTimer - safeDt);
      local.gaspBannerTimer = Math.max(0, local.gaspBannerTimer - safeDt);

      // 3-Second Front Man Broadcast Cutscene
      if (phase === 'intro') {
        introTimeLeft = Math.max(0, introTimeLeft - safeDt);
        if (introTimeLeft <= 0) {
          phase = 'play';
          flashEvent = 'red';
          shakeAmp = 10;
        }
        return;
      }

      // 1. Round survival timer & Final 20s Frenzy Lockdown
      timeLeft = Math.max(0, timeLeft - safeDt);
      if (!frenzyActive && timeLeft <= FRENZY_THRESHOLD_SEC && timeLeft > 0) {
        activateFrenzyLockdown();
      }
      if (timeLeft <= 0) {
        phase = 'win';
        flashEvent = 'green';
        clearHideoutOccupancy('local');
        if (crowd?.localPlayer) {
          crowd.localPlayer.alive = true;
          crowd.localPlayer.finished = true;
        }
        roundResult = {
          survived: true,
          rank: Math.max(1, Math.min(aliveCount, Math.ceil(aliveCount * 0.2))),
          totalPlayers: totalStartPlayers,
          survivorsCount: Math.max(2, aliveCount),
          survivedSeconds: elapsed,
          killedBy: null,
        };
        return;
      }

      // 2. Front Man Midnight Decrees Scheduler
      if (activeDecree) {
        activeDecree.remaining -= safeDt;
        if (activeDecree.id === 'false_dawn') {
          const litNow = activeDecree.remaining <= activeDecree.duration - activeDecree.warnSec;
          if (litNow && !falseDawnLit) {
            falseDawnLit = true;
            flashEvent = 'red';
            shakeAmp = Math.max(shakeAmp, 10);
            pushFeed('LIGHTS ON! COVER OR DIE!', 'bad');
          }
          if (falseDawnLit) {
            // Anyone standing in open aisles outside a Shadow Hideout or solid bunk cover is spotted!
            if (!local.hidden && !isNearBunkCover(local.x, local.y)) {
              triggerLocalCaught(null, 'FALSE DAWN SPOTLIGHT');
              return;
            }
            for (const b of bots) {
              if (!b.alive) continue;
              if (!b.hidden && !isNearBunkCover(b.x, b.y) && rng() < safeDt * 1.4) {
                b.alive = false;
                b.fallAge = 0;
                clearHideoutOccupancy(b.id);
                aliveCount = Math.max(2, aliveCount - 1);
                pushFeed(`#${b.number} EXPOSED BY FALSE DAWN`, 'bad');
              }
            }
          }
        }
        if (activeDecree.id === 'heartbeat_hunt') {
          // Track survivor with highest Panic Meter!
          let bestId = 'local';
          let bestPanic = local.panicLevel;
          for (const b of bots) {
            if (!b.alive) continue;
            if (b.panicLevel > bestPanic) {
              bestPanic = b.panicLevel;
              bestId = b.id;
            }
          }
          huntTargetId = bestId;
        }
        if (activeDecree.remaining <= 0) {
          endActiveDecree();
        }
      } else {
        nextDecreeTimer -= safeDt;
        if (nextDecreeTimer <= 0 && timeLeft > 12) {
          triggerDecree();
        }
      }

      // 3. Randomized Hideout Decay (7s) & 4–5s "NO SHADOWS AVAILABLE" Blackout Gap
      hideoutTimer -= safeDt;
      if (hideoutPhase === 'active') {
        for (let i = 0; i < activeHideouts.length; i++) {
          activeHideouts[i].remaining = Math.max(0, hideoutTimer);
        }
        if (hideoutTimer <= 0) {
          activeHideouts = [];
          hideoutPhase = 'gap';
          hideoutTimer =
            HIDEOUT_GAP_MIN_SEC + Math.floor(rng() * (HIDEOUT_GAP_MAX_SEC - HIDEOUT_GAP_MIN_SEC + 1));
          local.hidden = false;
          local.hideoutId = null;
          blockedByOccupied = false;
          for (let bi = 0; bi < bots.length; bi++) {
            bots[bi].hidden = false;
            bots[bi].hideoutId = null;
          }
          shakeAmp = Math.max(shakeAmp, 6);
          pushFeed(`NO SHADOWS AVAILABLE! ${Math.ceil(hideoutTimer)}S!`, 'bad');
        }
      } else if (hideoutTimer <= 0) {
        pickActiveHideouts();
        pushFeed(`${activeHideouts.length} NEW SHADOWS OPEN!`, 'good');
      }

      // 4. Local Player movement + Stamina + Statue Curfew check
      let mx = Number(input.moveX) || 0;
      let my = Number(input.moveY) || 0;
      if (
        Math.abs(mx) < 0.05 &&
        Math.abs(my) < 0.05 &&
        input.pointerDown &&
        Number.isFinite(input.pointerX) &&
        Number.isFinite(input.pointerY)
      ) {
        const wx = cam.x + (input.pointerX - lastView.w * 0.5) / lastView.zoom;
        const wy = cam.y + (input.pointerY - lastView.h * 0.5) / lastView.zoom;
        const dx = wx - local.x;
        const dy = wy - local.y;
        const d = Math.hypot(dx, dy);
        if (d > 14) {
          mx = dx / d;
          my = dy / d;
        }
      }
      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }
      const moving = mag > 0.08;

      const wantSprint = Boolean(input.sprint) && moving && !local.exhausted && local.staminaLevel > 1;
      local.sprinting = wantSprint;
      if (local.sprinting) {
        local.staminaLevel = Math.max(0, local.staminaLevel - STAMINA_DRAIN_RATE * safeDt);
        if (local.staminaLevel <= 0) local.exhausted = true;
      } else {
        local.staminaLevel = Math.min(100, local.staminaLevel + STAMINA_RECOVER_RATE * safeDt);
        if (local.exhausted && local.staminaLevel >= STAMINA_RESUME_MIN) {
          local.exhausted = false;
        }
      }

      const spd = local.sprinting ? SPRINT_SPEED : WALK_SPEED;
      local.crateBumpCd = Math.max(0, local.crateBumpCd - safeDt);
      local.sprintRingCd = Math.max(0, local.sprintRingCd - safeDt);
      local.curfewRingCd = Math.max(0, local.curfewRingCd - safeDt);

      if (moving) {
        const prevX = local.x;
        const prevY = local.y;
        const resolved = clampByShutter(local.x + mx * spd * safeDt, local.y + my * spd * safeDt, PLAYER_RADIUS);
        const moved = Math.hypot(resolved.x - prevX, resolved.y - prevY);
        local.x = resolved.x;
        local.y = resolved.y;
        local.facing = facingFromVec(mx, my, local.facing);
        local.walkDist += moved;
        local.walkFrame = (Math.floor(local.walkDist / 7) % 2) + 1;

        // DECREE A: STATUE CURFEW — ANY movement emits massive red alarm rings!
        if (activeDecree?.id === 'statue_curfew' && local.curfewRingCd <= 0) {
          emitSoundRing(local.x, local.y, SOUND_RING_ALARM_MAX, 'local', 'alarm');
          local.curfewRingCd = 0.5;
          shakeAmp = Math.max(shakeAmp, 5);
          pushFeed('CURFEW BROKEN! ALARM RING!', 'bad');
        } else if (local.sprinting && local.sprintRingCd <= 0) {
          emitSoundRing(local.x, local.y, SOUND_RING_SPRINT_MAX, 'local', 'sprint');
          local.sprintRingCd = 0.4;
        }

        if (isTouchingCrate(local.x, local.y) && local.crateBumpCd <= 0) {
          emitSoundRing(local.x, local.y, SOUND_RING_CRATE_MAX, 'local', 'crate');
          local.crateBumpCd = 1.1;
          shakeAmp = Math.max(shakeAmp, 5);
          pushFeed('CRATE BUMP! NOISE ALERT!', 'bad');
        }
      } else {
        local.walkFrame = 0;
      }

      local.noiseLevel = Math.max(0, local.noiseLevel - (local.sprinting ? 8 : 34) * safeDt);

      // Strict 1-player Shadow Hideout check (with Mimic trap detection!)
      const hideRes = tryEnterHideout('local', local.x, local.y, !local.sprinting);
      local.hidden = hideRes.hidden;
      local.hideoutId = hideRes.hideoutId;
      blockedByOccupied = hideRes.occupiedByOther;

      // Breath / Panic Meter: hiding, sprinting, OR standing near guard beams fills Panic!
      const nearGuardBeam = nearestGuardDist < 210;
      if (local.hidden) {
        local.panicLevel = Math.min(100, local.panicLevel + PANIC_HIDE_RATE * safeDt);
      } else if (local.sprinting) {
        local.panicLevel = Math.min(100, local.panicLevel + PANIC_SPRINT_RATE * safeDt);
      } else if (nearGuardBeam) {
        local.panicLevel = Math.min(100, local.panicLevel + PANIC_BEAM_NEAR_RATE * safeDt);
      } else {
        const rec = frenzyActive ? PANIC_RECOVER_RATE * 0.6 : PANIC_RECOVER_RATE;
        local.panicLevel = Math.max(0, local.panicLevel - rec * safeDt);
      }
      if (local.panicLevel >= 100) {
        local.panicLevel = 32;
        local.gaspBannerTimer = 1.3;
        emitSoundRing(local.x, local.y, SOUND_RING_GASP_MAX, 'local', 'gasp');
        shakeAmp = Math.max(shakeAmp, 6);
        pushFeed('PANIC GASP! GUARDS HEARD!', 'bad');
      }

      if (crowd?.localPlayer) {
        crowd.localPlayer.x = local.x;
        crowd.localPlayer.y = local.y;
      }

      cam.x += (local.x - cam.x) * 0.14;
      cam.y += (local.y - cam.y) * 0.14;

      // 5. Expanding Sound Wave Rings alert Hunter Guards & trigger bunk-row sweep
      for (let i = soundRings.length - 1; i >= 0; i--) {
        const sr = soundRings[i];
        sr.r += sr.speed * safeDt;
        for (let gi = 0; gi < guards.length; gi++) {
          const g = guards[gi];
          if (sr.alertedIds.has(g.id)) continue;
          const d = Math.hypot(g.x - sr.x, g.y - sr.y);
          if (d <= sr.r + 14) {
            sr.alertedIds.add(g.id);
            if (g.state !== 'chase' || sr.sourceId === 'local' || sr.isAlarm) {
              g.state = d < 165 || sr.isAlarm ? 'chase' : 'investigate';
              g.targetX = sr.x;
              g.targetY = sr.y;
              g.alertTimer = sr.isAlarm ? 5.2 : d < 165 ? 4.8 : 3.8;
              g.alertIcon = sr.isAlarm || d < 165 ? '!' : '?';
              g.sweepTimer = 1.25;
              g.sweepBaseAngle = Math.atan2(sr.y - g.y, sr.x - g.x);
              g.checkBehindTimer = 0;
              if (sr.sourceId === 'local' && (d < 165 || sr.isAlarm)) {
                g.chasingTargetId = 'local';
              }
            }
          }
        }
        if (sr.r >= sr.maxR) {
          soundRings.splice(i, 1);
        }
      }

      // 6. Update Rival Bots (throttled to 20Hz in LITE mode for low-end CPUs)
      const aiStepInterval = 1 / PerfConfig.getAiTickHz();
      botAiAccum += safeDt;
      if (botAiAccum >= aiStepInterval) {
        const bDt = Math.min(0.08, botAiAccum);
        botAiAccum = 0;
        const minBotX = shutterSide === 'left' ? SHUTTER_LEFT_X + 32 : DORM_FLOOR_BOUNDS.minX + 60;
        const maxBotX = shutterSide === 'right' ? SHUTTER_RIGHT_X - 32 : DORM_FLOOR_BOUNDS.maxX - 60;
        for (let bi = 0; bi < bots.length; bi++) {
          const b = bots[bi];
          if (!b.alive) {
            b.fallAge += bDt;
            continue;
          }
          b.thinkTimer -= bDt;
          b.ringCd = Math.max(0, b.ringCd - bDt);
          if (b.thinkTimer <= 0) {
            b.thinkTimer = 1.2 + rng() * 2.4;
            const openHideouts =
              hideoutPhase === 'active'
                ? activeHideouts.filter((h) => !h.occupantId || h.occupantId === b.id)
                : [];
            if (activeDecree?.id === 'statue_curfew' && rng() < 0.72) {
              b.tx = b.x;
              b.ty = b.y;
              b.sprinting = false;
            } else if (openHideouts.length > 0 && rng() < 0.62) {
              const h = openHideouts[Math.floor(rng() * openHideouts.length)];
              b.tx = h.x + 18 + rng() * (h.w - 36);
              b.ty = h.y + 18;
              b.sprinting = rng() < 0.45;
            } else {
              b.tx = minBotX + rng() * Math.max(80, maxBotX - minBotX);
              b.ty = DORM_FLOOR_BOUNDS.minY + 60 + rng() * (DORM_FLOOR_BOUNDS.maxY - DORM_FLOOR_BOUNDS.minY - 120);
              b.sprinting = rng() < (frenzyActive ? 0.55 : 0.35);
            }
          }
          const dx = b.tx - b.x;
          const dy = b.ty - b.y;
          const d = Math.hypot(dx, dy);
          if (d > 10) {
            const bSpd = b.sprinting ? 148 : 80;
            const res = clampByShutter(b.x + (dx / d) * bSpd * bDt, b.y + (dy / d) * bSpd * bDt, PLAYER_RADIUS);
            b.walkDist += Math.hypot(res.x - b.x, res.y - b.y);
            b.walkFrame = (Math.floor(b.walkDist / 7) % 2) + 1;
            b.x = res.x;
            b.y = res.y;
            b.facing = facingFromVec(dx, dy, b.facing);
            if (b.sprinting && b.ringCd <= 0) {
              emitSoundRing(b.x, b.y, 185, b.id, 'sprint');
              b.ringCd = 1.1 + rng() * 0.7;
            }
          } else {
            b.walkFrame = 0;
            b.sprinting = false;
          }
          const bHide = tryEnterHideout(b.id, b.x, b.y, !b.sprinting);
          b.hidden = bHide.hidden;
          b.hideoutId = bHide.hideoutId;
          if (b.hidden || b.sprinting) b.panicLevel = Math.min(100, b.panicLevel + 18 * bDt);
          else b.panicLevel = Math.max(0, b.panicLevel - 14 * bDt);
        }
      }

      // 7. Update Escalated Pink Hunter Guards
      const speedMult = getGuardSpeedMult();
      let minDist = 999;
      let huntPos = null;
      if (huntTargetId === 'local') {
        huntPos = { x: local.x, y: local.y };
      } else if (huntTargetId) {
        const tb = bots.find((b) => b.id === huntTargetId && b.alive);
        if (tb) huntPos = { x: tb.x, y: tb.y };
      }

      for (let gi = 0; gi < guards.length; gi++) {
        const g = guards[gi];
        g.breathe += safeDt * 2.5 * speedMult;
        const distToLocal = Math.hypot(local.x - g.x, local.y - g.y);
        if (distToLocal < minDist) minDist = distToLocal;

        // Heartbeat Hunt pulls closest guards toward the pulsed target!
        if (huntPos && Math.hypot(huntPos.x - g.x, huntPos.y - g.y) < 420 && g.state === 'patrol') {
          g.state = 'chase';
          g.targetX = huntPos.x;
          g.targetY = huntPos.y;
          g.alertTimer = 2.0;
          g.alertIcon = '!';
          if (huntTargetId === 'local') g.chasingTargetId = 'local';
        }

        if (g.state === 'investigate' || g.state === 'chase') {
          g.alertTimer -= safeDt;
          if (g.chasingTargetId === 'local' && !local.hidden && distToLocal < 300) {
            g.targetX = local.x;
            g.targetY = local.y;
          }
          const tdx = g.targetX - g.x;
          const tdy = g.targetY - g.y;
          const td = Math.hypot(tdx, tdy);
          if (td > 14 && g.alertTimer > 0) {
            const baseSpd = g.state === 'chase' ? GUARD_CHASE_SPEED : GUARD_INVESTIGATE_SPEED;
            const gSpd = baseSpd * speedMult;
            const res = clampByShutter(g.x + (tdx / td) * gSpd * safeDt, g.y + (tdy / td) * gSpd * safeDt, 12);
            g.x = res.x;
            g.y = res.y;
            let wantAng = Math.atan2(tdy, tdx);
            if (g.sweepTimer > 0) {
              g.sweepTimer -= safeDt;
              wantAng += Math.sin(elapsed * 7.5 + gi) * 0.55;
            }
            g.angle = normalizeAngle(g.angle + normalizeAngle(wantAng - g.angle) * Math.min(1, safeDt * 7.5));
          } else if (g.sweepTimer > 0 && g.alertTimer > 0) {
            g.sweepTimer -= safeDt;
            const wantAng = g.sweepBaseAngle + Math.sin(elapsed * 5.6 + gi) * 1.15;
            g.angle = normalizeAngle(g.angle + normalizeAngle(wantAng - g.angle) * Math.min(1, safeDt * 7.0));
          } else {
            g.state = 'patrol';
            g.alertIcon = '';
            g.chasingTargetId = null;
            const wp = g.points[g.wpIndex];
            g.targetX = wp.x;
            g.targetY = wp.y;
          }
        } else {
          g.checkBehindCd -= safeDt;
          if (g.checkBehindTimer > 0) {
            g.checkBehindTimer -= safeDt;
            g.angle = normalizeAngle(
              g.angle + normalizeAngle(g.checkBehindAngle - g.angle) * Math.min(1, safeDt * 12)
            );
          } else if (g.checkBehindCd <= 0) {
            g.checkBehindTimer = 0.65;
            g.checkBehindAngle = normalizeAngle(g.angle + Math.PI);
            g.checkBehindCd = (frenzyActive ? 2.4 : 3.4) + rng() * 3.8;
          } else {
            const wp = g.points[g.wpIndex];
            const wdx = wp.x - g.x;
            const wdy = wp.y - g.y;
            const wd = Math.hypot(wdx, wdy);
            if (wd < 14) {
              g.wpIndex = (g.wpIndex + 1) % g.points.length;
            } else {
              const gSpd = GUARD_PATROL_SPEED * speedMult;
              const res = clampByShutter(
                g.x + (wdx / wd) * gSpd * safeDt,
                g.y + (wdy / wd) * gSpd * safeDt,
                12
              );
              g.x = res.x;
              g.y = res.y;
              const baseAng = Math.atan2(wdy, wdx);
              const sweep = Math.sin(elapsed * (frenzyActive ? 2.2 : 1.65) + gi * 1.7) * 0.4;
              const wantAng = baseAng + sweep;
              g.angle = normalizeAngle(g.angle + normalizeAngle(wantAng - g.angle) * Math.min(1, safeDt * 5.2));
            }
          }
        }

        const canCatchHidden = g.state === 'chase' && g.chasingTargetId === 'local' && distToLocal < 115;
        if ((!local.hidden || canCatchHidden) && isPointInGuardCone(g, local.x, local.y)) {
          triggerLocalCaught(g);
          return;
        }

        for (let bi = 0; bi < bots.length; bi++) {
          const b = bots[bi];
          if (!b.alive || b.hidden) continue;
          if (isPointInGuardCone(g, b.x, b.y)) {
            b.alive = false;
            b.fallAge = 0;
            clearHideoutOccupancy(b.id);
            aliveCount = Math.max(2, aliveCount - (1 + Math.floor(rng() * (frenzyActive ? 4 : 3))));
            pushFeed(`#${b.number} CAUGHT BY GUARD`, 'bad');
            // Dramatic screen shake + red spotlight flash if a nearby rival gets caught!
            const distFromLocal = Math.hypot(b.x - local.x, b.y - local.y);
            if (distFromLocal < 420) {
              shakeAmp = Math.max(shakeAmp, 9);
              nearbyKillFlashTimer = 0.28;
              flashEvent = 'red';
            }
            break;
          }
        }
      }

      nearestGuardDist = minDist;
      tensionLevel = Math.max(0, Math.min(1, 1 - (minDist - 70) / 270));
    },

    render(ctx) {
      const w = arena?.screenW || ctx.canvas.width || 360;
      const h = arena?.screenH || ctx.canvas.height || 640;
      const zoom = w >= 720 ? 1.55 : 1.25;
      lastView = { w, h, zoom };

      const halfVW = w / (2 * zoom);
      const halfVH = h / (2 * zoom);
      const cx = Math.max(halfVW, Math.min(DORM_WORLD_W - halfVW, cam.x));
      const cy = Math.max(halfVH, Math.min(DORM_WORLD_H - halfVH, cam.y));
      const camLeft = cx - halfVW;
      const camTop = cy - halfVH;

      const sx = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;
      const sy = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.imageSmoothingEnabled = false;

      // 1. Base Dormitory Map
      ctx.fillStyle = '#07090F';
      ctx.fillRect(-16, -16, w + 32, h + 32);

      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(-Math.round(camLeft), -Math.round(camTop));

      if (roomBuffer) {
        ctx.drawImage(roomBuffer, 0, 0);
      }

      const cullPad = 64;
      const cullMinX = camLeft - cullPad;
      const cullMaxX = camLeft + halfVW * 2 + cullPad;
      const cullMinY = camTop - cullPad;
      const cullMaxY = camTop + halfVH * 2 + cullPad;
      const isLite = PerfConfig.isLiteMode();
      const maxBotsDrawn = PerfConfig.getMaxVisibleRivals();

      // 2. Active Randomized Shadow Hideouts (3–4 per cycle, decay bar, 1-player lock, 1px Mimic spark tell)
      if (hideoutPhase === 'active') {
        const fastBlink = Math.floor(elapsed * 8) % 2 === 0;
        for (let i = 0; i < activeHideouts.length; i++) {
          const hd = activeHideouts[i];
          if (hd.x + hd.w < cullMinX || hd.x > cullMaxX || hd.y + hd.h < cullMinY || hd.y > cullMaxY) continue;
          const isLocalIn = hd.occupantId === 'local';
          const isOccupiedByOther = Boolean(hd.occupantId && hd.occupantId !== 'local');
          const ratio = Math.max(0, Math.min(1, hd.remaining / HIDEOUT_ACTIVE_SEC));
          const expiring = hd.remaining <= 2.0;

          ctx.fillStyle = isOccupiedByOther
            ? 'rgba(127, 29, 29, 0.45)'
            : expiring && fastBlink
            ? 'rgba(255, 42, 75, 0.30)'
            : isLocalIn
            ? 'rgba(0, 229, 255, 0.22)'
            : 'rgba(5, 8, 16, 0.62)';
          ctx.fillRect(hd.x, hd.y, hd.w, hd.h);

          ctx.strokeStyle = isOccupiedByOther
            ? '#FF2A4B'
            : expiring
            ? fastBlink
              ? '#FF2A4B'
              : '#FFB800'
            : isLocalIn
            ? '#5AF0AE'
            : '#00E5FF';
          ctx.lineWidth = 2;
          ctx.strokeRect(hd.x + 1, hd.y + 1, hd.w - 2, hd.h - 2);

          const barW = hd.w - 8;
          ctx.fillStyle = '#05080F';
          ctx.fillRect(hd.x + 4, hd.y + hd.h - 8, barW, 5);
          ctx.fillStyle = expiring ? '#FF2A4B' : isOccupiedByOther ? '#F59E0B' : '#5AF0AE';
          ctx.fillRect(hd.x + 4, hd.y + hd.h - 8, Math.round(barW * ratio), 5);

          ctx.fillStyle = isOccupiedByOther
            ? '#FF808B'
            : expiring
            ? '#FFE066'
            : isLocalIn
            ? '#5AF0AE'
            : '#BAE6FD';
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const secLabel = `${Math.max(1, Math.ceil(hd.remaining))}S`;
          const tileText = isOccupiedByOther ? 'OCCUPIED' : isLocalIn ? `SAFE · ${secLabel}` : `HIDE · ${secLabel}`;
          ctx.fillText(tileText, hd.x + hd.w / 2, hd.y + 14);
        }
      }

      // 3. Heartbeat Hunt crimson pulsing target ring under highest-panic survivor
      if (activeDecree?.id === 'heartbeat_hunt' && huntTargetId) {
        const tgt =
          huntTargetId === 'local'
            ? local
            : bots.find((b) => b.id === huntTargetId && b.alive);
        if (tgt) {
          const r = 18 + Math.sin(elapsed * 12) * 5;
          ctx.strokeStyle = '#FF2A4B';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(Math.round(tgt.x), Math.round(tgt.y), Math.round(r), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 4. Draw bots (viewport + 64px culled, capped to 15 in LITE) & local player
      let drawnBots = 0;
      for (let i = 0; i < bots.length; i++) {
        if (drawnBots >= maxBotsDrawn) break;
        const b = bots[i];
        if (b.x < cullMinX || b.x > cullMaxX || b.y < cullMinY || b.y > cullMaxY) continue;
        drawnBots += 1;
        drawEntitySprite(ctx, b.x, b.y, b.config, b.facing, b.walkFrame, b.alive, b.hidden, b.fallAge, false);
      }
      drawEntitySprite(
        ctx,
        local.x,
        local.y,
        crowd?.localPlayer?.config || { bodyColor: '#00B86B' },
        local.facing,
        local.walkFrame,
        local.alive,
        local.hidden,
        0,
        true
      );

      // 5. Draw patrolling Pink Hunter Guards (viewport + 64px culled)
      for (let i = 0; i < guards.length; i++) {
        const g = guards[i];
        if (g.x < cullMinX || g.x > cullMaxX || g.y < cullMinY || g.y > cullMaxY) continue;
        drawPinkGuard(ctx, Math.round(g.x), Math.round(g.y), {
          shape: g.shape,
          armed: true,
          breathe: g.breathe,
        });
      }

      drawSuspendedPiggyBank(ctx, { nowMs: elapsed * 1000, prizePool: 2500 });

      // 6. Lockdown Shutters steel barrier (Decree E)
      if (shutterSide) {
        const sx0 = shutterSide === 'left' ? 0 : SHUTTER_RIGHT_X;
        const sw = shutterSide === 'left' ? SHUTTER_LEFT_X : DORM_WORLD_W - SHUTTER_RIGHT_X;
        ctx.fillStyle = '#1E2430';
        ctx.fillRect(sx0, 0, sw, DORM_WORLD_H);
        ctx.fillStyle = '#2E3748';
        for (let yy = 0; yy < DORM_WORLD_H; yy += 24) {
          ctx.fillRect(sx0, yy, sw, 10);
        }
        // Yellow/black industrial hazard edge
        const edgeX = shutterSide === 'left' ? SHUTTER_LEFT_X - 10 : SHUTTER_RIGHT_X;
        for (let yy = 0; yy < DORM_WORLD_H; yy += 28) {
          ctx.fillStyle = '#FFB800';
          ctx.fillRect(edgeX, yy, 10, 14);
          ctx.fillStyle = '#0B0E14';
          ctx.fillRect(edgeX, yy + 14, 10, 14);
        }
      }

      ctx.restore();

      // 7. Midnight Blackout Overlay (#07090F) — drops blindingly bright during FALSE DAWN!
      const introFlickerRed =
        phase === 'intro' &&
        ((introTimeLeft > 2.2 && introTimeLeft < 2.65) ||
          (introTimeLeft > 1.2 && introTimeLeft < 1.55) ||
          (introTimeLeft > 0.35 && introTimeLeft < 0.7));
      const falseDawnHumFlicker =
        activeDecree?.id === 'false_dawn' && !falseDawnLit && Math.sin(elapsed * 32) > 0.5;
      const frenzySirenRed =
        frenzyActive && (frenzyPulseTimer > 0 ? Math.sin(elapsed * 18) > 0 : Math.sin(elapsed * 5.2) > 0.65);

      const darknessAlpha = falseDawnLit
        ? 0.08
        : phase === 'intro'
        ? introFlickerRed
          ? 0.55
          : 0.86
        : falseDawnHumFlicker
        ? 0.58
        : frenzySirenRed
        ? 0.84
        : 0.91;

      if (ensureDarkCanvas(w, h)) {
        darkCtx.clearRect(0, 0, w, h);
        darkCtx.globalCompositeOperation = 'source-over';
        darkCtx.fillStyle = falseDawnLit
          ? `rgba(255, 250, 232, ${darknessAlpha})`
          : introFlickerRed || frenzySirenRed
          ? `rgba(88, 10, 24, ${darknessAlpha})`
          : `rgba(7, 9, 15, ${darknessAlpha})`;
        darkCtx.fillRect(0, 0, w, h);

        if (!falseDawnLit) {
          darkCtx.globalCompositeOperation = 'destination-out';
          const toScreenX = (wx) => Math.round((wx - camLeft) * zoom);
          const toScreenY = (wy) => Math.round((wy - camTop) * zoom);

          const lx = toScreenX(local.x);
          const ly = toScreenY(local.y - 10);
          const pRad = Math.round((local.hidden ? 62 : 96) * zoom);
          const pGrad = darkCtx.createRadialGradient(lx, ly, 12, lx, ly, pRad);
          pGrad.addColorStop(0, 'rgba(0,0,0,1)');
          pGrad.addColorStop(0.65, 'rgba(0,0,0,0.82)');
          pGrad.addColorStop(1, 'rgba(0,0,0,0)');
          darkCtx.fillStyle = pGrad;
          darkCtx.beginPath();
          darkCtx.arc(lx, ly, pRad, 0, Math.PI * 2);
          darkCtx.fill();

          if (hideoutPhase === 'active') {
            for (let i = 0; i < activeHideouts.length; i++) {
              const hd = activeHideouts[i];
              const hx = toScreenX(hd.x + hd.w / 2);
              const hy = toScreenY(hd.y + hd.h / 2);
              const hGrad = darkCtx.createRadialGradient(hx, hy, 8, hx, hy, 76 * zoom);
              hGrad.addColorStop(0, 'rgba(0,0,0,0.85)');
              hGrad.addColorStop(1, 'rgba(0,0,0,0)');
              darkCtx.fillStyle = hGrad;
              darkCtx.beginPath();
              darkCtx.arc(hx, hy, 76 * zoom, 0, Math.PI * 2);
              darkCtx.fill();
            }
          }

          const px = toScreenX(DORM_CENTER.x);
          const py = toScreenY(DORM_CENTER.y - 40);
          const pigGrad = darkCtx.createRadialGradient(px, py, 8, px, py, 108 * zoom);
          pigGrad.addColorStop(0, 'rgba(0,0,0,0.7)');
          pigGrad.addColorStop(1, 'rgba(0,0,0,0)');
          darkCtx.fillStyle = pigGrad;
          darkCtx.beginPath();
          darkCtx.arc(px, py, 108 * zoom, 0, Math.PI * 2);
          darkCtx.fill();

          const strobeOn = Math.sin(elapsed * (frenzyActive ? 14 : 7.5)) > -0.1;
          if (strobeOn) {
            for (const st of EXIT_STROBES) {
              const ex = toScreenX(st.x);
              const ey = toScreenY(st.y);
              const stGrad = darkCtx.createRadialGradient(ex, ey, 4, ex, ey, 72 * zoom);
              stGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
              stGrad.addColorStop(1, 'rgba(0,0,0,0)');
              darkCtx.fillStyle = stGrad;
              darkCtx.beginPath();
              darkCtx.arc(ex, ey, 72 * zoom, 0, Math.PI * 2);
              darkCtx.fill();
            }
          }

          const coneRays = isLite ? 8 : 14;
          const conePad = GUARD_CONE_RANGE + 48;
          for (let i = 0; i < guards.length; i++) {
            const g = guards[i];
            if (
              g.x + conePad < camLeft ||
              g.x - conePad > camLeft + halfVW * 2 ||
              g.y + conePad < camTop ||
              g.y - conePad > camTop + halfVH * 2
            ) {
              continue;
            }
            const poly = computeConePolyPoints(g, coneRays);
            darkCtx.fillStyle = 'rgba(0,0,0,0.96)';
            darkCtx.beginPath();
            darkCtx.moveTo(toScreenX(poly[0].x), toScreenY(poly[0].y));
            for (let k = 1; k < poly.length; k++) {
              darkCtx.lineTo(toScreenX(poly[k].x), toScreenY(poly[k].y));
            }
            darkCtx.closePath();
            darkCtx.fill();
          }
        }

        darkCtx.globalCompositeOperation = 'source-over';
        ctx.drawImage(darkCanvas, 0, 0);
      }

      // 8. Above-darkness World Overlays (active hideouts, 1px mimic tell, beams, rings, single player badge)
      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(-Math.round(camLeft), -Math.round(camTop));

      if (hideoutPhase === 'active') {
        const fastBlink = Math.floor(elapsed * 8) % 2 === 0;
        for (let i = 0; i < activeHideouts.length; i++) {
          const hd = activeHideouts[i];
          const isOccupiedByOther = Boolean(hd.occupantId && hd.occupantId !== 'local');
          const expiring = hd.remaining <= 2.0;
          const ratio = Math.max(0, Math.min(1, hd.remaining / HIDEOUT_ACTIVE_SEC));

          ctx.strokeStyle = isOccupiedByOther
            ? '#FF2A4B'
            : expiring
            ? fastBlink
              ? '#FF2A4B'
              : '#FFB800'
            : 'rgba(0, 229, 255, 0.78)';
          ctx.lineWidth = 2;
          ctx.strokeRect(hd.x + 1, hd.y + 1, hd.w - 2, hd.h - 2);

          // Tiny subtle 1px–2px flickering spark tell on MIMIC TRAP hideouts!
          if (hd.isTrap && Math.sin(elapsed * 29 + i * 3.1) > 0.78) {
            ctx.fillStyle = '#FF2A4B';
            ctx.fillRect(hd.x + hd.w - 4, hd.y + 2, 2, 2);
            ctx.fillStyle = '#FFE066';
            ctx.fillRect(hd.x + hd.w - 3, hd.y + 3, 1, 1);
          }

          const barW = hd.w - 10;
          ctx.fillStyle = 'rgba(5, 8, 15, 0.85)';
          ctx.fillRect(hd.x + 5, hd.y + hd.h - 8, barW, 5);
          ctx.fillStyle = expiring ? '#FF2A4B' : isOccupiedByOther ? '#F59E0B' : '#5AF0AE';
          ctx.fillRect(hd.x + 5, hd.y + hd.h - 8, Math.round(barW * ratio), 5);

          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isOccupiedByOther ? '#FF808B' : expiring ? '#FFE066' : '#E0F2FE';
          const lbl = isOccupiedByOther ? 'OCCUPIED' : `${Math.max(1, Math.ceil(hd.remaining))}S`;
          ctx.fillText(lbl, hd.x + hd.w / 2, hd.y + 13);
        }
      }

      for (let i = 0; i < guards.length; i++) {
        const g = guards[i];
        const poly = computeConePolyPoints(g, 14);
        const isAlert = g.state === 'chase' || frenzyActive;
        ctx.fillStyle =
          g.state === 'chase'
            ? 'rgba(255, 42, 75, 0.36)'
            : frenzyActive
            ? 'rgba(255, 70, 90, 0.28)'
            : g.state === 'investigate'
            ? 'rgba(255, 110, 42, 0.28)'
            : 'rgba(255, 184, 0, 0.22)';
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let k = 1; k < poly.length; k++) {
          ctx.lineTo(poly[k].x, poly[k].y);
        }
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = isAlert ? 'rgba(255, 90, 120, 0.72)' : 'rgba(255, 224, 102, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (g.alertIcon) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(Math.round(g.x - 10), Math.round(g.y - 62), 20, 20);
          ctx.fillStyle = g.alertIcon === '!' ? '#FF2A4B' : '#FFB800';
          ctx.fillRect(Math.round(g.x - 8), Math.round(g.y - 60), 16, 16);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 12px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(g.alertIcon, Math.round(g.x), Math.round(g.y - 51));
        }
      }

      const strobeOn = Math.sin(elapsed * (frenzyActive ? 14 : 7.5)) > -0.1;
      for (const st of EXIT_STROBES) {
        ctx.fillStyle = strobeOn ? '#FF2A4B' : '#4A121C';
        ctx.fillRect(st.x - 5, st.y - 5, 10, 10);
        if (strobeOn) {
          ctx.fillStyle = '#FFE0E6';
          ctx.fillRect(st.x - 2, st.y - 2, 4, 4);
        }
      }

      for (let i = 0; i < soundRings.length; i++) {
        const sr = soundRings[i];
        const alpha = Math.max(0.12, 1 - sr.r / sr.maxR);
        ctx.strokeStyle = sr.isAlarm
          ? `rgba(255, 42, 75, ${alpha.toFixed(2)})`
          : sr.isCrate
          ? `rgba(255, 184, 0, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = sr.isAlarm ? 4 : sr.isCrate || sr.isGasp ? 3 : 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(Math.round(sr.x), Math.round(sr.y), Math.round(sr.r), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // SINGLE clean status badge above local player
      if (local.gaspBannerTimer > 0) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(local.x - 28), Math.round(local.y - 54), 56, 16);
        ctx.fillStyle = '#FF2A4B';
        ctx.fillRect(Math.round(local.x - 26), Math.round(local.y - 52), 52, 12);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GASP!', Math.round(local.x), Math.round(local.y - 46));
      } else if (local.hidden) {
        const hd = activeHideouts.find((h) => h.id === local.hideoutId);
        const rem = hd ? Math.max(1, Math.ceil(hd.remaining)) : 1;
        const expiring = hd && hd.remaining <= 2.0;
        const badgeText = `STEALTHED ${rem}S`;
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(local.x - 44), Math.round(local.y - 54), 88, 16);
        ctx.fillStyle = expiring ? '#7F1D1D' : '#0B1B24';
        ctx.fillRect(Math.round(local.x - 42), Math.round(local.y - 52), 84, 12);
        ctx.fillStyle = expiring ? '#FFE066' : '#5AF0AE';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, Math.round(local.x), Math.round(local.y - 46));
      } else if (blockedByOccupied) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(local.x - 36), Math.round(local.y - 54), 72, 16);
        ctx.fillStyle = '#7F1D1D';
        ctx.fillRect(Math.round(local.x - 34), Math.round(local.y - 52), 68, 12);
        ctx.fillStyle = '#FF808B';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('OCCUPIED!', Math.round(local.x), Math.round(local.y - 46));
      } else {
        const my = Math.round(local.y - 44 + Math.sin(elapsed * 6) * 2);
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(local.x - 6), my - 2, 12, 6);
        ctx.fillStyle = local.sprinting ? '#FF2A4B' : '#FFE066';
        ctx.fillRect(Math.round(local.x - 4), my, 8, 4);
        ctx.fillRect(Math.round(local.x - 2), my + 4, 4, 2);
      }

      ctx.restore();

      // 9. Nearby rival kill red spotlight flash
      if (nearbyKillFlashTimer > 0) {
        ctx.fillStyle = `rgba(255, 42, 75, ${(nearbyKillFlashTimer * 0.95).toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 10. PA Static Interruption lines (on Intro OR Decree trigger)
      if (phase === 'intro' || decreeStaticTimer > 0) {
        const staticIntensity = phase === 'intro' ? 0.35 : 0.65;
        for (let i = 0; i < 16; i++) {
          const syLine = Math.floor(((elapsed * 430 + i * 71) % h));
          ctx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${staticIntensity})` : `rgba(255,42,75,${staticIntensity * 0.6})`;
          ctx.fillRect(0, syLine, w, i % 4 === 0 ? 3 : 1);
        }
      }

      // 11. 3-Second Front Man Broadcast Cutscene Overlay
      if (phase === 'intro') {
        ctx.fillStyle = 'rgba(7, 9, 15, 0.72)';
        ctx.fillRect(0, 0, w, h);

        // Corner broadcast monitor frame with Front Man portrait & PA speaker
        const mx = 16;
        const my = Math.max(76, Math.round(h * 0.14));
        const mw = 86;
        const mh = 86;
        ctx.fillStyle = '#000000';
        ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
        ctx.fillStyle = '#151923';
        ctx.fillRect(mx, my, mw, mh);
        ctx.strokeStyle = '#FF2A4B';
        ctx.lineWidth = 2;
        ctx.strokeRect(mx + 1, my + 1, mw - 2, mh - 2);
        drawFrontManMask(ctx, mx + Math.round(mw / 2), my + 40, 2);
        drawPASpeakerIcon(ctx, mx + 8, my + 66, Math.floor(elapsed * 8) % 2 === 0);
        ctx.fillStyle = '#FFE066';
        ctx.font = 'bold 7px "Press Start 2P", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('PA LIVE', mx + 30, my + 74);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 18px "Press Start 2P", monospace';
        ctx.fillStyle = '#000000';
        ctx.fillText('LIGHTS OUT.', w / 2 + 3, h * 0.44 + 3);
        ctx.fillStyle = introFlickerRed ? '#FF2A4B' : '#FFFFFF';
        ctx.fillText('LIGHTS OUT.', w / 2, h * 0.44);

        ctx.font = 'bold 11px "Press Start 2P", monospace';
        ctx.fillStyle = '#FFE066';
        ctx.fillText('TRUST NO SHADOW.', w / 2, h * 0.51);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = 'bold 9px "Press Start 2P", monospace';
        ctx.fillText('SURVIVE UNTIL DAWN.', w / 2, h * 0.56);
      }

      // 12. Close-range / Frenzy / Decree Crimson Heartbeat Vignette
      if (phase === 'play' && (tensionLevel > 0.08 || frenzyActive || activeDecree)) {
        const baseT = frenzyActive ? Math.max(0.34, tensionLevel) : activeDecree ? Math.max(0.24, tensionLevel) : tensionLevel;
        const beat = 0.55 + Math.abs(Math.sin(elapsed * (3.2 + baseT * 7.5))) * 0.45;
        const a = Math.min(0.68, baseT * 0.62 * beat);
        ctx.strokeStyle = `rgba(255, 42, 75, ${a.toFixed(2)})`;
        ctx.lineWidth = Math.round(10 + baseT * 20);
        ctx.strokeRect(0, 0, w, h);
      }

      ctx.restore();
    },

    validateMove() {
      return { valid: true };
    },

    getPlayerStatus(player) {
      if (!player.alive) return 'eliminated';
      if (phase === 'win') return 'finished';
      return local.hidden ? 'hidden' : 'sneaking';
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      soundRings = [];
      guards = [];
      bots = [];
      feed = [];
      activeHideouts = [];
      prevHideoutIds = new Set();
      activeDecree = null;
      shutterSide = null;
      if (roomBuffer) {
        roomBuffer.width = 0;
        roomBuffer.height = 0;
        roomBuffer = null;
      }
      if (darkCanvas) {
        darkCanvas.width = 0;
        darkCanvas.height = 0;
        darkCanvas = null;
      }
      darkCtx = null;
    },
  };
}
