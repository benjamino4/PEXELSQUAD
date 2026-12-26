/**
 * TugOfWarGauge.js — Lightweight personal circular rotating-needle gauge
 * for Tug of War. Zero allocations inside update/render for low-end mobile.
 *
 * Zones centered around top (normalized angle 0.0 / 1.0):
 *   - GOLD   (critical, default 1.5%)  -> +4 pull pts
 *   - GREEN  (good, default 5%)        -> +3 pull pts
 *   - YELLOW (weak, default 20%)       -> +1 pull pt
 *   - RED    (miss, remainder)         ->  0 pull pts + FALL animation
 *
 * Needle speed is VERY RANDOM — changes every full rotation according to
 * needleSpeedChangeChance (default 80%) between needleSpeedMin..needleSpeedMax.
 */

export function createTugOfWarGauge(initialRules = {}, rng = Math.random) {
  let rules = {
    needleSpeedMin: Math.max(0.6, Math.min(3.0, Number(initialRules.needleSpeedMin) || 1.0)),
    needleSpeedMax: Math.max(0.6, Math.min(3.0, Number(initialRules.needleSpeedMax) || 2.5)),
    needleSpeedChangeChance: Math.max(0, Math.min(100, Number(initialRules.needleSpeedChangeChance ?? 80))),
    greenZonePct: Math.max(2, Math.min(10, Number(initialRules.greenZonePct ?? 5))),
    goldZonePct: Math.max(0.5, Math.min(3, Number(initialRules.goldZonePct ?? 1.5))),
    yellowZonePct: Math.max(10, Math.min(30, Number(initialRules.yellowZonePct ?? 20))),
  };
  if (rules.needleSpeedMax < rules.needleSpeedMin) {
    const tmp = rules.needleSpeedMin;
    rules.needleSpeedMin = rules.needleSpeedMax;
    rules.needleSpeedMax = tmp;
  }

  let angle = 0.5; // start at bottom opposite target zone (0.0 = 12 o'clock)
  let dir = 1; // +1 CW, -1 CCW
  let spikeActive = false;
  let speed = rollSpeed();
  let flashType = null; // 'gold' | 'green' | 'yellow' | 'red' | null
  let flashMs = 0;
  let lastResult = null;
  let rotations = 0;

  function rollSpeed() {
    const base = rules.needleSpeedMin + rng() * Math.max(0.05, rules.needleSpeedMax - rules.needleSpeedMin);
    // Optional 10% speed spike burst so patterns are impossible to memorize
    spikeActive = rng() < 0.1;
    return spikeActive ? Math.min(3.5, base * 1.35) : base;
  }

  // Distance from top (0.0 / 1.0) in [0, 0.5]
  function distFromTop(normAngle) {
    const a = ((normAngle % 1) + 1) % 1;
    return Math.min(a, 1 - a);
  }

  function classifyZone(normAngle) {
    const dPct = distFromTop(normAngle) * 100; // 0..50% half-circle distance
    const goldHalf = rules.goldZonePct / 2;
    const greenHalf = (rules.goldZonePct + rules.greenZonePct) / 2;
    const yellowHalf = (rules.goldZonePct + rules.greenZonePct + rules.yellowZonePct) / 2;

    if (dPct <= goldHalf) return { zone: 'gold', points: 4, isMiss: false };
    if (dPct <= greenHalf) return { zone: 'green', points: 3, isMiss: false };
    if (dPct <= yellowHalf) return { zone: 'yellow', points: 1, isMiss: false };
    return { zone: 'red', points: 0, isMiss: true };
  }

  function update(dtSec) {
    if (flashMs > 0) {
      flashMs = Math.max(0, flashMs - dtSec * 1000);
      if (flashMs === 0) flashType = null;
    }

    const prevAngle = angle;
    // Base 0.62 rev/s scaled by speed multiplier -> lively, readable, challenging
    angle += dir * speed * 0.62 * dtSec;

    if (angle >= 1 || angle < 0) {
      angle = ((angle % 1) + 1) % 1;
      rotations += 1;
      // Very random speed change every full rotation (default 80% chance)
      if (rng() * 100 < rules.needleSpeedChangeChance) {
        speed = rollSpeed();
        if (rng() < 0.35) {
          dir = -dir;
        }
      }
    } else if ((prevAngle < 0.5 && angle >= 0.5) || (prevAngle > 0.5 && angle <= 0.5)) {
      // High-chance mid-sweep speed/direction shuffle per needleSpeedChangeChance (default 80%)
      if (rng() * 100 < rules.needleSpeedChangeChance) {
        speed = rollSpeed();
        if (rng() < 0.3) {
          dir = -dir;
        }
      }
    }
  }

  function evaluateTap() {
    const res = classifyZone(angle);
    lastResult = res;
    flashType = res.zone;
    flashMs = res.isMiss ? 260 : 150;
    return res;
  }

  function render(ctx, width, height, { disabled = false, fallProgress = 0 } = {}) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;

    const cx = (width >> 1);
    const cy = (height >> 1);
    const outerR = Math.min(cx, cy) - 8;
    const thickness = Math.max(10, Math.round(outerR * 0.24));
    const midR = outerR - (thickness >> 1);

    // Background disk with hard black border (pixel arcade feel)
    ctx.fillStyle = '#000000';
    ctx.fillRect(cx - outerR - 4, cy - outerR - 4, (outerR + 4) * 2, (outerR + 4) * 2);
    ctx.fillStyle = '#12161E';
    ctx.fillRect(cx - outerR - 2, cy - outerR - 2, (outerR + 2) * 2, (outerR + 2) * 2);

    // Outer pixel ring segments (36 chunky steps for crisp retro ring)
    const segs = 48;
    const segAngle = (Math.PI * 2) / segs;
    for (let i = 0; i < segs; i++) {
      const norm = i / segs;
      const cls = classifyZone(norm).zone;
      let color = '#E63946'; // RED
      if (cls === 'yellow') color = '#D99B00';
      else if (cls === 'green') color = '#00B86B';
      else if (cls === 'gold') color = '#FFD700';

      if (disabled) color = cls === 'gold' ? '#7F6A10' : cls === 'green' ? '#0D5536' : '#3A2128';

      const rad = norm * Math.PI * 2 - Math.PI / 2;
      const px = Math.round(cx + Math.cos(rad) * midR);
      const py = Math.round(cy + Math.sin(rad) * midR);
      const halfT = thickness >> 1;
      ctx.fillStyle = color;
      ctx.fillRect(px - halfT + 1, py - halfT + 1, thickness - 2, thickness - 2);
    }

    // Highlight top target chevron (12 o'clock)
    ctx.fillStyle = '#FFD700';
    ctx.fillRect(cx - 4, cy - outerR - 2, 8, 4);
    ctx.fillRect(cx - 2, cy - outerR + 2, 4, 3);

    // Flash border feedback
    if (flashType) {
      ctx.strokeStyle =
        flashType === 'gold'
          ? '#FFD700'
          : flashType === 'green'
          ? '#00B86B'
          : flashType === 'yellow'
          ? '#FFB800'
          : '#FF2D7A';
      ctx.lineWidth = 4;
      ctx.strokeRect(cx - outerR - 2, cy - outerR - 2, (outerR + 2) * 2, (outerR + 2) * 2);
    }

    // Bright pixel rotating needle
    const nRad = angle * Math.PI * 2 - Math.PI / 2;
    const nLen = outerR - 4;
    const steps = 14;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const nx = Math.round(cx + Math.cos(nRad) * (nLen * t));
      const ny = Math.round(cy + Math.sin(nRad) * (nLen * t));
      // 1px black shadow + bright white/cyan tip
      ctx.fillStyle = '#000000';
      ctx.fillRect(nx - 3, ny - 3, 6, 6);
      ctx.fillStyle = s >= steps - 2 ? '#FFFFFF' : '#00E5FF';
      ctx.fillRect(nx - 2, ny - 2, 4, 4);
    }

    // Center hub badge
    ctx.fillStyle = '#000000';
    ctx.fillRect(cx - 14, cy - 10, 28, 20);
    ctx.fillStyle = disabled ? '#FF2D7A' : flashType === 'gold' ? '#FFD700' : flashType === 'green' ? '#00B86B' : '#1A1F2C';
    ctx.fillRect(cx - 12, cy - 8, 24, 16);

    ctx.fillStyle = disabled ? '#FFFFFF' : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 8px "Press Start 2P", monospace';
    if (disabled && fallProgress > 0) {
      ctx.fillText('OUT', cx, cy + 1);
    } else if (lastResult && flashMs > 0) {
      ctx.fillText(lastResult.isMiss ? 'X' : `+${lastResult.points}`, cx, cy + 1);
    } else {
      ctx.fillText(`${speed.toFixed(1)}`, cx, cy + 1);
    }
  }

  return {
    update,
    evaluateTap,
    classifyZone,
    render,
    setRules(nextRules) {
      if (!nextRules) return;
      rules = {
        ...rules,
        needleSpeedMin: Math.max(0.6, Math.min(3.0, Number(nextRules.needleSpeedMin ?? rules.needleSpeedMin))),
        needleSpeedMax: Math.max(0.6, Math.min(3.0, Number(nextRules.needleSpeedMax ?? rules.needleSpeedMax))),
        needleSpeedChangeChance: Math.max(0, Math.min(100, Number(nextRules.needleSpeedChangeChance ?? rules.needleSpeedChangeChance))),
        greenZonePct: Math.max(2, Math.min(10, Number(nextRules.greenZonePct ?? rules.greenZonePct))),
        goldZonePct: Math.max(0.5, Math.min(3, Number(nextRules.goldZonePct ?? rules.goldZonePct))),
        yellowZonePct: Math.max(10, Math.min(30, Number(nextRules.yellowZonePct ?? rules.yellowZonePct))),
      };
      if (rules.needleSpeedMax < rules.needleSpeedMin) {
        const tmp = rules.needleSpeedMin;
        rules.needleSpeedMin = rules.needleSpeedMax;
        rules.needleSpeedMax = tmp;
      }
    },
    setAngleForTest(a) {
      angle = ((a % 1) + 1) % 1;
    },
    getState() {
      return {
        angle,
        dir,
        speed,
        rotations,
        flashType,
        lastResult,
        rules: { ...rules },
      };
    },
  };
}
