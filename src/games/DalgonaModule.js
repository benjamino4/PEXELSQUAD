/**
 * DalgonaModule.js — Round 2: "DALGONA HONEYCOMB — THE SWEAT & TREMOR EDITION"
 *
 * Extreme-precision 16-bit pixel-art mini-game rendered inside a moody shadowy
 * dormitory under an overhead spotlight on a scratched silver tin box.
 *
 * Features:
 *   - 5s high-stakes shape selection: CIRCLE (1.0x), TRIANGLE (1.3x), STAR (1.7x), UMBRELLA (2.5x)
 *     (random shape forced if player doesn't pick in time)
 *   - Needle Heat & Speed Penalty: holding continuously overheats needle tip (orange-red),
 *     spiking CRACK METER rapidly unless player carves in controlled cooling bursts
 *   - Micro-Tremor & Narrow Groove: jagged black-and-amber spiderweb fractures + tin vibration
 *   - Guard Shadow Sabotage: Pink Guard silhouette dims spotlight for 1.5s periodically
 *   - Dynamic screen-edge pixel sweat drops & live rival cookie-shatter feed
 */

export const DALGONA_SHAPES = [
  { id: 'circle', label: 'CIRCLE', mult: '1.0x', multVal: 1.0, tolerancePx: 14, color: '#00B86B', points: 110 },
  { id: 'triangle', label: 'TRIANGLE', mult: '1.3x', multVal: 1.3, tolerancePx: 12, color: '#00E5FF', points: 125 },
  { id: 'star', label: 'STAR', mult: '1.7x', multVal: 1.7, tolerancePx: 10.5, color: '#FFB800', points: 150 },
  { id: 'umbrella', label: 'UMBRELLA', mult: '2.5x', multVal: 2.5, tolerancePx: 9.5, color: '#FF2D7A', points: 175 },
];

export function getDalgonaShapeMeta(shapeId) {
  return DALGONA_SHAPES.find((s) => s.id === shapeId) || DALGONA_SHAPES[0];
}

/**
 * Generates normalized cookie-space polyline points in range [-1, 1] x [-1, 1].
 */
export function buildDalgonaPath(shapeId, totalSamples = 128) {
  const pts = [];
  if (shapeId === 'circle') {
    for (let i = 0; i <= totalSamples; i++) {
      const t = (i / totalSamples) * Math.PI * 2 - Math.PI / 2;
      pts.push({ x: Math.cos(t) * 0.66, y: Math.sin(t) * 0.66 });
    }
    return pts;
  }

  if (shapeId === 'triangle') {
    const verts = [
      { x: 0, y: -0.72 },
      { x: 0.68, y: 0.56 },
      { x: -0.68, y: 0.56 },
    ];
    return samplePolygon(verts, totalSamples, true);
  }

  if (shapeId === 'star') {
    const verts = [];
    const outer = 0.74;
    const inner = 0.31;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? outer : inner;
      verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return samplePolygon(verts, totalSamples, true);
  }

  // Umbrella (closed dramatic silhouette: arched canopy + 3 scallops + vertical stem + J-hook)
  const verts = [];
  // Dome arch (left to right)
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI + (i / 24) * Math.PI;
    verts.push({ x: Math.cos(a) * 0.68, y: -0.06 + Math.sin(a) * 0.6 });
  }
  // Scalloped bottom right -> left (3 arches)
  for (let s = 2; s >= 0; s--) {
    const xEnd = -0.68 + s * (1.36 / 3);
    const xStart = xEnd + 1.36 / 3;
    const cx = (xStart + xEnd) / 2;
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      const a = Math.PI * t;
      verts.push({
        x: xStart + (xEnd - xStart) * t,
        y: -0.06 - Math.sin(a) * 0.14,
      });
    }
    // Keep center clean
    if (cx > 99) verts.push({ x: cx, y: -0.06 });
  }
  // Return to stem top along scalloped rim (rightwards to x=0)
  verts.push({ x: -0.22, y: -0.06 });
  verts.push({ x: 0.04, y: -0.06 });
  // Stem down
  verts.push({ x: 0.04, y: 0.56 });
  // J-hook bottom curve
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    verts.push({ x: -0.09 + Math.cos(a) * 0.13, y: 0.56 + Math.sin(a) * 0.16 });
  }
  verts.push({ x: -0.22, y: 0.48 });
  // Trace inner hook back to dome seam
  verts.push({ x: -0.15, y: 0.48 });
  for (let i = 10; i >= 0; i--) {
    const a = (i / 10) * Math.PI;
    verts.push({ x: -0.09 + Math.cos(a) * 0.06, y: 0.56 + Math.sin(a) * 0.09 });
  }
  verts.push({ x: -0.03, y: -0.06 });
  // Close lightly at left lip
  verts.push({ x: -0.68, y: -0.06 });
  return samplePolygon(verts, totalSamples, false);
}

function samplePolygon(verts, totalSamples, closed) {
  const segs = [];
  let totalLen = 0;
  const count = closed ? verts.length : verts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 1e-6) {
      segs.push({ a, b, len });
      totalLen += len;
    }
  }
  const out = [];
  for (let s = 0; s <= totalSamples; s++) {
    let target = (s / totalSamples) * totalLen;
    let picked = segs[segs.length - 1];
    for (let i = 0; i < segs.length; i++) {
      if (target <= segs[i].len || i === segs.length - 1) {
        picked = segs[i];
        break;
      }
      target -= segs[i].len;
    }
    const frac = picked.len > 1e-6 ? Math.max(0, Math.min(1, target / picked.len)) : 0;
    out.push({
      x: picked.a.x + (picked.b.x - picked.a.x) * frac,
      y: picked.a.y + (picked.b.y - picked.a.y) * frac,
    });
  }
  return out;
}

export function createDalgonaModule() {
  let arena = null;
  let crowd = null;
  let rng = Math.random;

  let phase = 'select'; // 'select' | 'reveal' | 'play' | 'win' | 'shatter'
  let selectTimeLeft = 5.0;
  let revealTimeLeft = 0;
  const REVEAL_DUR_SEC = 0.95;
  let pickedTinIndex = -1;
  let tinLabels = ['TIN A', 'TIN B', 'TIN C', 'TIN D'];
  let tinOrder = ['circle', 'triangle', 'star', 'umbrella']; // secretly shuffled each init

  let roundDuration = 45.0;
  let timeLeft = 45.0;
  let elapsed = 0;
  let roundResult = null;
  let flashEvent = null;
  let isPractice = false;

  let selectedShape = DALGONA_SHAPES[0];
  let path = [];
  let carvedCount = 0; // how many points along path have been carved cleanly
  let progress = 0;

  let needleHeat = 0; // 0..1
  let crackMeter = 0; // 0..100
  let continuousHoldSec = 0;
  let offTrackAccum = 0;
  let lastPointer = null;
  let activeNeedle = { x: 0, y: 0, down: false };

  // Visual FX state
  let shakeAmp = 0;
  let cracks = []; // { x1,y1,x2,y2,segs:[] }
  let crumbs = []; // flying biscuit particles
  let sweatDrops = [];
  let guardShadowTimer = 7.5;
  let guardShadowActive = 0; // >0 while dimming
  let guardShadowPos = -0.3; // -0.3 -> 1.3

  // Live rival status feed
  let rivalFeed = [];
  let rivalTimer = 1.6;
  let aliveCount = 200;
  let totalStartPlayers = 200;

  // Cached layout geometry for pointer conversion
  let layout = { cx: 180, cy: 300, cookieR: 112, tinR: 138, w: 360, h: 640 };

  const addCrackFracture = (normX, normY, severity = 1) => {
    const segs = [];
    const baseAngle = Math.atan2(normY, normX) + (rng() - 0.5) * 1.4;
    let cx = normX;
    let cy = normY;
    const steps = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < steps; i++) {
      const a = baseAngle + (rng() - 0.5) * 1.25;
      const len = (0.09 + rng() * 0.14) * Math.min(1.4, 0.7 + severity * 0.5);
      const nx = cx + Math.cos(a) * len;
      const ny = cy + Math.sin(a) * len;
      segs.push({ x1: cx, y1: cy, x2: nx, y2: ny });
      // Branch
      if (rng() < 0.55) {
        const ba = a + (rng() < 0.5 ? -0.75 : 0.75);
        segs.push({
          x1: nx,
          y1: ny,
          x2: nx + Math.cos(ba) * len * 0.65,
          y2: ny + Math.sin(ba) * len * 0.65,
        });
      }
      cx = nx;
      cy = ny;
    }
    cracks.push(...segs);
    if (cracks.length > 90) cracks.splice(0, cracks.length - 90);
    shakeAmp = Math.max(shakeAmp, 4 + severity * 4);
  };

  const spawnCrumbs = (wx, wy, count, isShatter = false) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const spd = isShatter ? 60 + rng() * 200 : 22 + rng() * 65;
      crumbs.push({
        x: wx,
        y: wy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (isShatter ? 70 : 28),
        size: isShatter ? 4 + Math.floor(rng() * 6) : 2 + Math.floor(rng() * 2),
        color: rng() < 0.35 ? '#FFF0B8' : rng() < 0.75 ? '#D48C32' : '#7A4311',
        life: isShatter ? 1.1 + rng() * 0.5 : 0.35 + rng() * 0.25,
        age: 0,
      });
    }
    if (crumbs.length > 140) crumbs.splice(0, crumbs.length - 140);
  };

  const spawnSweatDrop = () => {
    const side = rng() < 0.5 ? 0 : 1;
    sweatDrops.push({
      x: side === 0 ? 10 + rng() * 28 : layout.w - 14 - rng() * 28,
      y: 72 + rng() * 24,
      vy: 34 + rng() * 48,
      size: rng() < 0.45 ? 6 : 4,
      alpha: 0.9,
      life: 3.5,
      age: 0,
    });
    if (sweatDrops.length > 18) sweatDrops.shift();
  };

  const pushRivalEvent = () => {
    const num = String(1 + Math.floor(rng() * 456)).padStart(3, '0');
    const shapePick = DALGONA_SHAPES[Math.floor(rng() * DALGONA_SHAPES.length)];
    const didShatter = rng() < 0.78;
    const text = didShatter
      ? `#${num} SHATTERED (${shapePick.label})`
      : `#${num} CLEAN CUT! (${shapePick.mult})`;
    rivalFeed.unshift({ text, kind: didShatter ? 'bad' : 'good', age: 0 });
    if (rivalFeed.length > 3) rivalFeed.pop();
    if (didShatter && aliveCount > 2) {
      aliveCount = Math.max(2, aliveCount - (1 + Math.floor(rng() * 3)));
      if (crowd?.players) {
        for (let i = 0; i < crowd.players.length; i++) {
          const p = crowd.players[i];
          if (!p.isLocal && p.alive) {
            p.alive = false;
            break;
          }
        }
      }
    }
  };

  const shuffleTinOrder = () => {
    const arr = DALGONA_SHAPES.map((s) => s.id);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  const getBonusRewards = (shape) => {
    if (!shape || isPractice) return { bonusClick: 0, bonusXp: 0 };
    if (shape.id === 'umbrella') return { bonusClick: 60, bonusXp: 150 };
    if (shape.id === 'star') return { bonusClick: 25, bonusXp: 70 };
    if (shape.id === 'triangle') return { bonusClick: 10, bonusXp: 30 };
    return { bonusClick: 0, bonusXp: 0 };
  };

  const beginRevealTin = (idx) => {
    const clampedIdx = Math.max(0, Math.min(3, idx));
    pickedTinIndex = clampedIdx;
    const secretShapeId = tinOrder[clampedIdx] || 'circle';
    selectedShape = getDalgonaShapeMeta(secretShapeId);
    path = buildDalgonaPath(selectedShape.id, selectedShape.points);
    carvedCount = 0;
    progress = 0;
    needleHeat = 0;
    crackMeter = 0;
    continuousHoldSec = 0;
    offTrackAccum = 0;
    cracks = [];
    phase = 'reveal';
    revealTimeLeft = REVEAL_DUR_SEC;
    shakeAmp = selectedShape.id === 'umbrella' ? 12 : selectedShape.id === 'star' ? 8 : 4;
    flashEvent = selectedShape.id === 'umbrella' ? 'red' : 'green';
    spawnCrumbs(layout.cx, layout.cy - 18, 22, false);
    activeNeedle = {
      x: layout.cx + path[0].x * layout.cookieR,
      y: layout.cy + path[0].y * layout.cookieR,
      down: false,
    };
  };

  const startPlayWithShape = (shapeId) => {
    selectedShape = getDalgonaShapeMeta(shapeId);
    path = buildDalgonaPath(selectedShape.id, selectedShape.points);
    carvedCount = 0;
    progress = 0;
    needleHeat = 0;
    crackMeter = 0;
    continuousHoldSec = 0;
    offTrackAccum = 0;
    cracks = [];
    phase = 'play';
    flashEvent = 'green';
    activeNeedle = {
      x: layout.cx + path[0].x * layout.cookieR,
      y: layout.cy + path[0].y * layout.cookieR,
      down: false,
    };
  };

  const triggerShatter = (reason = 'SHATTERED DALGONA') => {
    if (phase === 'shatter' || phase === 'win') return;
    phase = 'shatter';
    crackMeter = 100;
    shakeAmp = 14;
    flashEvent = 'red';
    spawnCrumbs(layout.cx, layout.cy, 58, true);
    for (let i = 0; i < 6; i++) {
      addCrackFracture((rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9, 1.8);
    }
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
      shape: selectedShape.id,
      multiplier: selectedShape.multVal,
      bonusClick: 0,
      bonusXp: 0,
    };
  };

  const triggerWin = () => {
    if (phase === 'win' || phase === 'shatter') return;
    phase = 'win';
    progress = 1;
    carvedCount = path.length - 1;
    flashEvent = 'green';
    spawnCrumbs(layout.cx, layout.cy, 22, false);
    if (crowd?.localPlayer) {
      crowd.localPlayer.alive = true;
      crowd.localPlayer.finished = true;
    }
    const { bonusClick, bonusXp } = getBonusRewards(selectedShape);
    roundResult = {
      survived: true,
      rank: Math.max(1, Math.min(aliveCount, Math.ceil(aliveCount * 0.25))),
      totalPlayers: totalStartPlayers,
      survivorsCount: Math.max(2, Math.floor(aliveCount * 0.62)),
      survivedSeconds: elapsed,
      killedBy: null,
      shape: selectedShape.id,
      multiplier: selectedShape.multVal,
      bonusClick,
      bonusXp,
    };
  };

  return {
    isScreenSpace: true,
    controlMode: 'dalgona',

    getShapes() {
      return DALGONA_SHAPES;
    },

    selectTin(index) {
      if (phase === 'select') {
        beginRevealTin(index);
        return true;
      }
      return false;
    },

    selectShape(shapeId) {
      if (phase === 'select') {
        startPlayWithShape(shapeId);
        return true;
      }
      return false;
    },

    getState() {
      const revealProgress = phase === 'reveal' ? 1 - revealTimeLeft / REVEAL_DUR_SEC : phase === 'select' ? 0 : 1;
      return {
        phase,
        selectTimeLeft,
        revealTimeLeft,
        revealProgress,
        pickedTinIndex,
        pickedTinLabel: pickedTinIndex >= 0 ? tinLabels[pickedTinIndex] : '',
        tinLabels,
        timeLeft,
        shape: phase === 'select' ? null : selectedShape,
        progress,
        needleHeat,
        crackMeter,
        guardShadowActive: guardShadowActive > 0,
        aliveCount,
        rivalFeed,
      };
    },

    consumeFeedbackFlash() {
      const f = flashEvent;
      flashEvent = null;
      return f;
    },

    getLayout() {
      return { ...layout };
    },

    getMetrics() {
      return {
        aliveCount,
        totalPlayers: totalStartPlayers,
        elapsedSimTime: elapsed,
        roundTimeRemaining: phase === 'select' ? roundDuration : timeLeft,
      };
    },

    getBannerState() {
      if (phase === 'select') {
        return { phase: 'transition', text: `PICK MYSTERY TIN · ${Math.ceil(selectTimeLeft)}S` };
      }
      if (phase === 'reveal') {
        return {
          phase: selectedShape.id === 'umbrella' ? 'red' : 'transition',
          text: `${tinLabels[pickedTinIndex] || 'TIN'}: ${selectedShape.label}! (${selectedShape.mult})`,
        };
      }
      if (phase === 'win') {
        return { phase: 'green', text: `CLEAN CUT! ${selectedShape.mult}` };
      }
      if (phase === 'shatter') {
        return { phase: 'red', text: 'COOKIE SHATTERED!' };
      }
      if (guardShadowActive > 0) {
        return { phase: 'red', text: 'GUARD SHADOW — STEADY!' };
      }
      if (needleHeat > 0.72) {
        return { phase: 'red', text: 'OVERHEATING! RELEASE!' };
      }
      if (crackMeter >= 55) {
        return { phase: 'transition', text: `CRACKING! ${Math.round(crackMeter)}%` };
      }
      return { phase: 'green', text: `CARVE ${selectedShape.label} (${selectedShape.mult})` };
    },

    init(arenaCtx, crowdRef) {
      arena = arenaCtx;
      crowd = crowdRef;
      rng = arenaCtx?.rng || Math.random;
      const spec = arenaCtx?.roundSpec || {};
      isPractice = Boolean(spec.practice);
      roundDuration = Math.max(30, Number(spec.durationSec) || 45);
      timeLeft = roundDuration;
      elapsed = 0;
      selectTimeLeft = 5.0;
      revealTimeLeft = 0;
      pickedTinIndex = -1;
      tinOrder = shuffleTinOrder();
      phase = 'select';
      roundResult = null;
      flashEvent = null;
      needleHeat = 0;
      crackMeter = 0;
      continuousHoldSec = 0;
      offTrackAccum = 0;
      lastPointer = null;
      shakeAmp = 0;
      cracks = [];
      crumbs = [];
      sweatDrops = [];
      rivalFeed = [];
      rivalTimer = 1.4;
      guardShadowTimer = 7.0;
      guardShadowActive = 0;
      guardShadowPos = -0.3;

      totalStartPlayers = crowd?.players?.length || 200;
      aliveCount = totalStartPlayers;
      selectedShape = DALGONA_SHAPES[0];
      path = buildDalgonaPath(selectedShape.id, selectedShape.points);
      carvedCount = 0;
      progress = 0;
      if (crowd?.localPlayer) {
        crowd.localPlayer.alive = true;
        crowd.localPlayer.finished = false;
      }
      if (arenaCtx?.roundSpec?.autoShape) {
        startPlayWithShape(arenaCtx.roundSpec.autoShape);
      }
    },

    update(dt, input = {}) {
      elapsed += dt;
      shakeAmp = Math.max(0, shakeAmp - dt * 22);

      // Update falling crumbs
      for (let i = crumbs.length - 1; i >= 0; i--) {
        const c = crumbs[i];
        c.age += dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 320 * dt;
        if (c.age >= c.life) crumbs.splice(i, 1);
      }

      // Update sweat drops
      for (let i = sweatDrops.length - 1; i >= 0; i--) {
        const d = sweatDrops[i];
        d.age += dt;
        d.y += d.vy * dt;
        d.vy += 18 * dt;
        if (d.age >= d.life || d.y > layout.h + 20) sweatDrops.splice(i, 1);
      }

      // Age rival feed items
      for (let i = rivalFeed.length - 1; i >= 0; i--) {
        rivalFeed[i].age += dt;
        if (rivalFeed[i].age > 5.0) rivalFeed.splice(i, 1);
      }

      if (phase === 'select') {
        if (Number.isInteger(input.selectTin)) {
          beginRevealTin(input.selectTin);
          return;
        }
        if (input.selectShape) {
          startPlayWithShape(input.selectShape);
          return;
        }
        selectTimeLeft = Math.max(0, selectTimeLeft - dt);
        if (selectTimeLeft <= 0) {
          const randTin = Math.floor(rng() * 4);
          beginRevealTin(randTin);
        }
        return;
      }

      if (phase === 'reveal') {
        revealTimeLeft = Math.max(0, revealTimeLeft - dt);
        if (revealTimeLeft <= 0) {
          phase = 'play';
          activeNeedle = {
            x: layout.cx + path[0].x * layout.cookieR,
            y: layout.cy + path[0].y * layout.cookieR,
            down: false,
          };
        }
        return;
      }

      if (phase === 'win' || phase === 'shatter') {
        return;
      }

      // Active play timer & pressure
      timeLeft = Math.max(0, timeLeft - dt);
      if (timeLeft <= 0) {
        triggerShatter('OUT OF TIME');
        return;
      }

      // Dynamic pixel sweat drops intensify as time runs low or cracks grow
      const stress = Math.max(crackMeter / 100, 1 - timeLeft / roundDuration);
      if (rng() < dt * (0.35 + stress * 1.6)) {
        spawnSweatDrop();
      }

      // Live rival cookie shatters
      rivalTimer -= dt;
      if (rivalTimer <= 0) {
        rivalTimer = 1.6 + rng() * 1.8;
        pushRivalEvent();
      }

      // Pink Guard silhouette shadow sabotage (dims spotlight for 1.5s)
      if (guardShadowActive > 0) {
        guardShadowActive = Math.max(0, guardShadowActive - dt);
        guardShadowPos += dt * 1.1;
      } else {
        guardShadowTimer -= dt;
        if (guardShadowTimer <= 0) {
          guardShadowActive = 1.5;
          guardShadowPos = -0.3;
          guardShadowTimer = 8.5 + rng() * 3.5;
        }
      }

      // Needle carving & heat / tremor physics
      const isDown = Boolean(input.pointerDown);
      const px = Number.isFinite(input.pointerX) ? input.pointerX : activeNeedle.x;
      const py = Number.isFinite(input.pointerY) ? input.pointerY : activeNeedle.y;
      activeNeedle.down = isDown;

      if (isDown) {
        continuousHoldSec += dt;

        // Micro-tremor jitter scales with heat + stress
        const tremorAmt = (0.8 + needleHeat * 3.2 + (crackMeter / 100) * 2.2);
        const tx = (Math.sin(elapsed * 37.0) + Math.cos(elapsed * 53.0)) * 0.5 * tremorAmt;
        const ty = (Math.cos(elapsed * 41.0) - Math.sin(elapsed * 61.0)) * 0.5 * tremorAmt;
        const nx = px + tx;
        const ny = py + ty;
        activeNeedle.x = nx;
        activeNeedle.y = ny;

        // Measure pointer speed
        let pointerSpeed = 0;
        if (lastPointer) {
          pointerSpeed = Math.hypot(px - lastPointer.x, py - lastPointer.y) / Math.max(0.008, dt);
        }
        lastPointer = { x: px, y: py };

        // Needle Heat rises continuously when pressed; carving fast adds extra heat!
        const speedHeatFactor = Math.min(1.6, pointerSpeed / 190);
        needleHeat = Math.min(1, needleHeat + dt * (0.34 + speedHeatFactor * 0.38));

        // Overheat & speed penalty spikes crack meter rapidly
        if (needleHeat > 0.72) {
          const overheat = (needleHeat - 0.72) / 0.28;
          crackMeter = Math.min(100, crackMeter + dt * (18 + overheat * 34));
          if (rng() < dt * 7) {
            spawnCrumbs(nx, ny, 2, false);
          }
          if (rng() < dt * 1.9) {
            addCrackFracture((nx - layout.cx) / layout.cookieR, (ny - layout.cy) / layout.cookieR, 0.9);
          }
        }
        if (pointerSpeed > 260 && continuousHoldSec > 0.12) {
          crackMeter = Math.min(100, crackMeter + dt * 26);
        }

        // Convert needle position to cookie-normalized coordinates
        const scaleTol = Math.max(0.85, layout.cookieR / 112);
        const tol = selectedShape.tolerancePx * scaleTol;

        // Search forward window along path (prevents accidental skip, rewards tracing in order)
        const searchEnd = Math.min(path.length - 1, carvedCount + 14);
        let bestIdx = carvedCount;
        let bestDist = Infinity;
        for (let i = carvedCount; i <= searchEnd; i++) {
          const sx = layout.cx + path[i].x * layout.cookieR;
          const sy = layout.cy + path[i].y * layout.cookieR;
          const d = Math.hypot(nx - sx, ny - sy);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }

        if (bestDist <= tol) {
          // On groove! Advance cleanly
          if (bestIdx > carvedCount) {
            carvedCount = bestIdx;
            progress = carvedCount / (path.length - 1);
            offTrackAccum = 0;
            if (rng() < 0.55) spawnCrumbs(nx, ny, 1, false);
          }
        } else if (bestDist <= tol * 1.85) {
          // Near edge — subtle amber tremor warning
          offTrackAccum += dt;
          if (offTrackAccum > 0.08) {
            crackMeter = Math.min(100, crackMeter + dt * 16);
          }
        } else {
          // Strayed off the narrow groove! Check if player is anywhere near cookie surface
          const distFromCenter = Math.hypot(nx - layout.cx, ny - layout.cy);
          if (distFromCenter <= layout.cookieR * 1.05) {
            crackMeter = Math.min(100, crackMeter + dt * (isPractice ? 28 : 42));
            if (rng() < dt * 4.5) {
              addCrackFracture((nx - layout.cx) / layout.cookieR, (ny - layout.cy) / layout.cookieR, 1.15);
              spawnCrumbs(nx, ny, 3, false);
            }
          }
        }

        // Check win / shatter
        if (crackMeter >= 100) {
          triggerShatter('SHATTERED DALGONA');
        } else if (carvedCount >= path.length - 2) {
          triggerWin();
        }
      } else {
        // Releasing cools needle rapidly and resets continuous hold!
        continuousHoldSec = 0;
        offTrackAccum = 0;
        lastPointer = null;
        needleHeat = Math.max(0, needleHeat - dt * 0.92);
        activeNeedle.x = px;
        activeNeedle.y = py;
      }
    },

    render(ctx) {
      const w = arena?.screenW || ctx.canvas.width || 360;
      const h = arena?.screenH || ctx.canvas.height || 640;
      const cx = Math.round(w / 2);
      const cy = Math.round(h * 0.48);
      // Large tactile centerpiece: ~320px diameter on mobile, up to 440px diameter on desktop!
      const isWide = w >= 720;
      const targetDiam = isWide
        ? Math.min(440, w - 64, h - 220)
        : Math.min(w - 20, h - 235, 360);
      const tinR = Math.max(128, Math.min(220, Math.round(targetDiam * 0.5)));
      const cookieR = Math.round(tinR * 0.8);
      layout = { cx, cy, cookieR, tinR, w, h };

      const sx = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;
      const sy = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;

      ctx.save();
      ctx.imageSmoothingEnabled = false;

      // 1. Moody shadowy dormitory floor & metal bunk bed silhouettes
      ctx.fillStyle = '#090C12';
      ctx.fillRect(0, 0, w, h);

      // Subtle checkerboard concrete floor
      ctx.fillStyle = '#0E121B';
      const tile = 24;
      for (let y = 0; y < h; y += tile) {
        for (let x = ((y / tile) % 2) * tile; x < w; x += tile * 2) {
          ctx.fillRect(x, y, tile, tile);
        }
      }

      // Dormitory wall tiles at top edge
      ctx.fillStyle = '#121824';
      ctx.fillRect(0, 0, w, Math.round(h * 0.16));
      ctx.fillStyle = '#06080D';
      ctx.fillRect(0, Math.round(h * 0.16), w, 4);

      // Overhead warm spotlight cone
      const spotGrad = ctx.createRadialGradient(cx, cy - 10, tinR * 0.25, cx, cy, tinR * 2.1);
      spotGrad.addColorStop(0, 'rgba(255, 232, 168, 0.28)');
      spotGrad.addColorStop(0.55, 'rgba(255, 198, 92, 0.08)');
      spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Scratched 16-bit Silver Tin Box (vibrates when cracks grow)
      ctx.save();
      ctx.translate(cx + sx, cy + sy);

      // Ground drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      drawPixelCircle(ctx, 8, 12, tinR + 8);

      // Outer rim bevel
      ctx.fillStyle = '#07090F';
      drawPixelCircle(ctx, 0, 0, tinR + 6);
      ctx.fillStyle = '#6C7A8C';
      drawPixelCircle(ctx, 0, 0, tinR + 2);
      ctx.fillStyle = '#C8D4E3';
      drawPixelCircle(ctx, -3, -3, tinR - 2);
      ctx.fillStyle = '#92A1B5';
      drawPixelCircle(ctx, 2, 2, tinR - 5);

      // Tin inner dark well
      ctx.fillStyle = '#2B323D';
      drawPixelCircle(ctx, 0, 0, tinR - 10);
      ctx.fillStyle = '#191E26';
      drawPixelCircle(ctx, 0, 0, tinR - 14);

      // Brushed scratches on silver rim
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(-tinR + 10, -18, 12, 2);
      ctx.fillRect(tinR - 26, 22, 14, 2);
      ctx.fillRect(-20, -tinR + 8, 18, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-tinR + 12, 16, 10, 2);
      ctx.fillRect(tinR - 22, -26, 12, 2);

      // 3. Honeycomb Sugar Cookie Disc
      if (phase !== 'shatter') {
        ctx.fillStyle = '#4E2908';
        drawPixelCircle(ctx, 0, 4, cookieR + 4);
        ctx.fillStyle = '#C97E28';
        drawPixelCircle(ctx, 0, 0, cookieR + 2);
        ctx.fillStyle = '#E8A846';
        drawPixelCircle(ctx, -2, -2, cookieR - 3);
        ctx.fillStyle = '#F2BD61';
        drawPixelCircle(ctx, -6, -8, Math.round(cookieR * 0.72));

        // Sugar bubble pores (pixel dots)
        ctx.fillStyle = '#B86E1D';
        const pores = [
          [-0.45, -0.35], [0.38, -0.42], [-0.52, 0.25], [0.46, 0.3],
          [-0.18, 0.56], [0.22, 0.58], [0.08, -0.58], [-0.32, 0.04],
          [0.34, -0.06], [0.58, 0.06], [-0.6, -0.1],
        ];
        for (let i = 0; i < pores.length; i++) {
          ctx.fillRect(
            Math.round(pores[i][0] * cookieR),
            Math.round(pores[i][1] * cookieR),
            4,
            4
          );
        }

        // 4. Stamped Narrow Shape Groove
        if (path.length > 1) {
          // Dark groove trench
          ctx.strokeStyle = '#6E390B';
          ctx.lineWidth = Math.max(8, Math.round(selectedShape.tolerancePx * 0.85));
          ctx.lineJoin = 'miter';
          ctx.lineCap = 'square';
          ctx.beginPath();
          ctx.moveTo(path[0].x * cookieR, path[0].y * cookieR);
          for (let i = 1; i < path.length; i++) {
            ctx.lineTo(path[i].x * cookieR, path[i].y * cookieR);
          }
          ctx.stroke();

          // Inner recessed groove highlight
          ctx.strokeStyle = '#A86219';
          ctx.lineWidth = 4;
          ctx.stroke();

          // Next target beacon pulse (so players clearly know where to begin & follow)
          if (phase === 'play' && carvedCount < path.length - 1) {
            const nxt = path[Math.min(path.length - 1, carvedCount + 1)];
            const pulse = 6 + Math.sin(elapsed * 10) * 2;
            ctx.fillStyle = '#00E5FF';
            ctx.fillRect(
              Math.round(nxt.x * cookieR - pulse / 2),
              Math.round(nxt.y * cookieR - pulse / 2),
              Math.round(pulse),
              Math.round(pulse)
            );
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(
              Math.round(nxt.x * cookieR - 2),
              Math.round(nxt.y * cookieR - 2),
              4,
              4
            );
          }

          // Carved luminous cut trail
          if (carvedCount > 0) {
            ctx.strokeStyle = '#1E0E02';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(path[0].x * cookieR, path[0].y * cookieR);
            for (let i = 1; i <= carvedCount && i < path.length; i++) {
              ctx.lineTo(path[i].x * cookieR, path[i].y * cookieR);
            }
            ctx.stroke();

            ctx.strokeStyle = '#00B86B';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }

        // 5. Spiderweb Pixel Fracture Lines (black + glowing amber)
        if (cracks.length > 0) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#160900';
          ctx.beginPath();
          for (let i = 0; i < cracks.length; i++) {
            const c = cracks[i];
            ctx.moveTo(c.x1 * cookieR, c.y1 * cookieR);
            ctx.lineTo(c.x2 * cookieR, c.y2 * cookieR);
          }
          ctx.stroke();

          ctx.lineWidth = 1;
          ctx.strokeStyle = '#FFB800';
          ctx.beginPath();
          for (let i = 0; i < cracks.length; i++) {
            const c = cracks[i];
            ctx.moveTo(c.x1 * cookieR + 1, c.y1 * cookieR);
            ctx.lineTo(c.x2 * cookieR + 1, c.y2 * cookieR);
          }
          ctx.stroke();
        }
      } else {
        // Shattered cookie chunks sitting inside tin
        const chunks = [
          [-38, -26, 36, 28, '#D48C32'],
          [12, -32, 34, 24, '#C97E28'],
          [-42, 16, 32, 28, '#E8A846'],
          [14, 14, 38, 28, '#B86E1D'],
        ];
        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          ctx.fillStyle = '#000000';
          ctx.fillRect(ch[0] - 2, ch[1] - 2, ch[2] + 4, ch[3] + 4);
          ctx.fillStyle = ch[4];
          ctx.fillRect(ch[0], ch[1], ch[2], ch[3]);
        }
      }

      // 5b. Lid-Pop Reveal Animation (silver tin lid flying off upward!)
      if (phase === 'select' || phase === 'reveal') {
        const popT = phase === 'reveal' ? 1 - revealTimeLeft / REVEAL_DUR_SEC : 0;
        const easeOut = 1 - Math.pow(1 - popT, 3);
        const liftY = -easeOut * (tinR * 1.9);
        const slideX = easeOut * (tinR * 0.65);
        const tilt = easeOut * 0.42;

        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - popT * 0.82);
        ctx.translate(slideX, liftY);
        ctx.rotate(tilt);

        // Lid base
        ctx.fillStyle = '#07090F';
        drawPixelCircle(ctx, 0, 0, tinR + 4);
        ctx.fillStyle = '#A8B8CC';
        drawPixelCircle(ctx, 0, 0, tinR);
        ctx.fillStyle = '#DAE4F0';
        drawPixelCircle(ctx, -4, -4, tinR - 6);
        ctx.fillStyle = '#8FA1B8';
        drawPixelCircle(ctx, 4, 4, tinR - 14);
        ctx.fillStyle = '#B8C7DA';
        drawPixelCircle(ctx, 0, 0, tinR - 20);
        // Embossed "?" mystery seal
        ctx.fillStyle = '#1E293B';
        ctx.font = `bold ${Math.round(tinR * 0.56)}px "Press Start 2P", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 4);
        ctx.restore();

        // Dramatic reveal stamp text
        if (phase === 'reveal') {
          ctx.fillStyle = '#000000';
          ctx.font = 'bold 14px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          const stamp = `${selectedShape.label} ${selectedShape.mult}!`;
          ctx.fillText(stamp, 2, -tinR - 14);
          ctx.fillStyle = selectedShape.id === 'umbrella' ? '#FF2D7A' : selectedShape.color;
          ctx.fillText(stamp, 0, -tinR - 16);
        }
      }

      ctx.restore();

      // 6. Flying pixel crumbs
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(c.x) - 1, Math.round(c.y) - 1, c.size + 2, c.size + 2);
        ctx.fillStyle = c.color;
        ctx.fillRect(Math.round(c.x), Math.round(c.y), c.size, c.size);
      }

      // 7. Guard Shadow Sabotage (silhouette sweeps across tin, dimming spotlight 1.5s)
      if (guardShadowActive > 0) {
        ctx.fillStyle = 'rgba(5, 6, 12, 0.84)';
        ctx.fillRect(0, 0, w, h);

        // Pink Guard shoulder & hooded head silhouette
        const gx = Math.round(w * guardShadowPos);
        ctx.fillStyle = '#07090F';
        ctx.fillRect(gx - 70, Math.round(h * 0.22), 140, Math.round(h * 0.65));
        ctx.fillStyle = 'rgba(255, 45, 122, 0.22)';
        ctx.fillRect(gx - 42, Math.round(h * 0.26), 84, 56);
        // Subtle mask triangle outline in the shadow
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gx, Math.round(h * 0.28));
        ctx.lineTo(gx - 18, Math.round(h * 0.34));
        ctx.lineTo(gx + 18, Math.round(h * 0.34));
        ctx.closePath();
        ctx.stroke();

        // Warning label
        ctx.fillStyle = '#FF2D7A';
        ctx.font = 'bold 12px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('GUARD SHADOW!', cx, Math.round(cy - tinR - 18));
      }

      // 8. Pixel Needle Cursor with Heat Glow
      if (phase === 'play') {
        const nx = Math.round(activeNeedle.x);
        const ny = Math.round(activeNeedle.y);
        const tipColor =
          needleHeat > 0.72
            ? '#FF3D2E'
            : needleHeat > 0.42
            ? '#FFB800'
            : '#E2E8F0';

        // Heat aura around needle tip
        if (needleHeat > 0.35) {
          ctx.fillStyle = `rgba(255, 82, 34, ${Math.min(0.65, needleHeat * 0.65)})`;
          ctx.fillRect(nx - 10, ny - 10, 20, 20);
        }

        // Angled 16-bit sewing needle sprite
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + 36, ny - 44);
        ctx.stroke();

        ctx.strokeStyle = '#B8C4D4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + 36, ny - 44);
        ctx.stroke();

        // Glowing needle tip
        ctx.fillStyle = '#000000';
        ctx.fillRect(nx - 5, ny - 5, 10, 10);
        ctx.fillStyle = tipColor;
        ctx.fillRect(nx - 3, ny - 3, 6, 6);
        // Eye of needle
        ctx.fillStyle = '#0B0E14';
        ctx.fillRect(nx + 30, ny - 40, 4, 4);
      }

      // 9. Dynamic Pixel Sweat Drops dripping on screen edges
      for (let i = 0; i < sweatDrops.length; i++) {
        const d = sweatDrops[i];
        const dx = Math.round(d.x);
        const dy = Math.round(d.y);
        ctx.fillStyle = '#000000';
        ctx.fillRect(dx - 1, dy - 1, d.size + 2, d.size + 4);
        ctx.fillStyle = '#7CE8FF';
        ctx.fillRect(dx, dy, d.size, d.size + 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(dx + 1, dy + 1, 2, 2);
      }

      ctx.restore();
    },

    validateMove() {
      return { valid: true };
    },

    getPlayerStatus(player) {
      if (!player.alive) return 'eliminated';
      if (phase === 'win') return 'finished';
      return 'carving';
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      cracks = [];
      crumbs = [];
      sweatDrops = [];
      rivalFeed = [];
    },
  };
}

function drawPixelCircle(ctx, cx, cy, r) {
  const step = 4;
  for (let y = -r; y <= r; y += step) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)) / step) * step;
    if (half > 0) {
      ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, step);
    }
  }
}
