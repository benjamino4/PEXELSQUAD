/**
 * GlassBridgeModule.js — Round 3: "GLASS STEPPING STONES — CARNIVAL OF SHADOWS"
 *
 * Brutal 12-step twin-row glass bridge suspended inside a dark circus-tent chamber
 * ringed with golden carnival bulbs, billowing fog below, and a massive digital
 * kill-clock looming at the far platform.
 *
 * High-difficulty mechanics:
 *   - Lights-Out Twist: every 8s the Front Man silhouette cuts the carnival bulbs
 *     for 3s, forcing pure memory of held vs. shattered glass panels
 *   - Deceptive Micro-Cues: tempered vs. fragile look nearly identical; brief
 *     refractive glint flashes show a faint 1px difference for eagle-eyed players
 *   - Hesitation Pressure: standing on one tile >4s causes glass to groan & vibrate
 *   - High-Consequence Elimination: 0.25s spiderweb crack -> falling 16-bit shards ->
 *     immediate elimination (or -8s penalty + reset to step 0 in Practice mode)
 *   - Visible rival bots leaping ahead, hesitating, and shattering tiles in real time
 */

import { getScaledFallSprite, getScaledIdleSprite, randomizeCharacter } from '../engine/CharacterEngine.js';

const TOTAL_STEPS = 12;
const LIGHTS_CYCLE_SEC = 8.0;
const LIGHTS_OUT_DUR_SEC = 3.0;
const HESITATION_WARN_SEC = 4.0;
const HESITATION_FORCE_SEC = 6.8;

const BOT_COLORS = ['#00B86B', '#009E5B', '#3F8EFF', '#FF8C42', '#9B4DFF', '#E63946', '#FFB800'];

export function createGlassBridgeModule() {
  let arena = null;
  let crowd = null;
  let rng = Math.random;

  let roundDuration = 55.0;
  let timeLeft = 55.0;
  let elapsed = 0;
  let roundResult = null;
  let flashEvent = null;
  let isPractice = false;

  // Bridge state: steps[i] = { safeSide: 'left'|'right', left: 'intact'|'shattered'|'proven', right: ... }
  let steps = [];
  let localStep = -1; // -1 = start platform, 0..11 = on step, 12 = victory platform
  let localSide = 'center'; // 'left' | 'right' | 'center'
  let localStandSec = 0;
  let localJumpAnim = 0;
  let jumpFrom = { step: -1, side: 'center' };

  // Crack freeze / elimination sequence
  let shatterFreeze = 0; // 0.25s dramatic spiderweb crack before drop
  let shatterTarget = null; // { step, side, isLocal }
  let localFallProgress = 0; // >0 while falling into abyss

  // Carnival Lights & Front Man blackout twist
  let lightsTimer = LIGHTS_CYCLE_SEC;
  let lightsOutTimer = 0;
  let glintTimer = 3.6;
  let glintActive = 0;
  let frontManAlpha = 0;

  // FX pools
  let shards = [];
  let fogPuffs = [];
  let bots = [];
  let shakeAmp = 0;
  let feed = [];
  let aliveCount = 120;
  let totalStartPlayers = 120;

  // Perspective layout cache for direct tap-on-panel support
  let geom = { w: 360, h: 640, stepQuads: [] };

  const initSteps = () => {
    steps = [];
    for (let i = 0; i < TOTAL_STEPS; i++) {
      steps.push({
        safeSide: rng() < 0.5 ? 'left' : 'right',
        left: 'intact',
        right: 'intact',
        crackAnim: 0,
      });
    }
  };

  const initBots = () => {
    bots = [];
    const count = Math.min(12, Math.max(6, Math.floor((crowd?.players?.length || 60) / 15)));
    for (let i = 0; i < count; i++) {
      const startStep = Math.min(TOTAL_STEPS - 2, Math.floor(i / 2));
      const side = rng() < 0.5 ? 'left' : 'right';
      const cfg = randomizeCharacter(rng);
      cfg.bodyColor = BOT_COLORS[i % BOT_COLORS.length];
      bots.push({
        id: `b_${i}`,
        number: String(1 + Math.floor(rng() * 456)).padStart(3, '0'),
        color: BOT_COLORS[i % BOT_COLORS.length],
        config: cfg,
        step: startStep,
        side,
        alive: true,
        finished: false,
        thinkTimer: 0.9 + rng() * 2.2,
        hesitating: rng() < 0.45,
      });
    }
  };

  const initFog = () => {
    fogPuffs = [];
    for (let i = 0; i < 18; i++) {
      fogPuffs.push({
        x: rng() * 1.2 - 0.1,
        y: 0.62 + rng() * 0.36,
        w: 0.18 + rng() * 0.22,
        h: 0.05 + rng() * 0.06,
        speed: 0.015 + rng() * 0.025,
        alpha: 0.18 + rng() * 0.22,
      });
    }
  };

  const projectStep = (stepIdx, w, h) => {
    // 2x dramatic full-scale perspective projection filling the center arena
    const camStep = Math.max(-1, Math.min(TOTAL_STEPS - 2.6, localStep - 0.15));
    const rel = stepIdx - camStep; // 0 = near foreground, ~6-8 = far archway
    const horizonY = h * 0.24;
    const baseY = h * 0.78;
    const depth = Math.max(0.22, 1 + rel * 0.23);
    const t = 1 / depth;
    const y = horizonY + (baseY - horizonY) * t;
    const maxHalfW = w >= 720 ? Math.min(w * 0.36, 310) : Math.min(w * 0.46, 220);
    const halfBridgeW = maxHalfW * t;
    const panelH = Math.max(12, h * 0.11 * t);
    return { rel, t, y, halfBridgeW, panelH, cx: w / 2 };
  };

  const spawnGlassShards = (cx, y, halfW, h) => {
    for (let i = 0; i < 24; i++) {
      shards.push({
        x: cx + (rng() - 0.5) * halfW * 1.8,
        y: y + (rng() - 0.5) * h,
        vx: (rng() - 0.5) * 140,
        vy: -30 + rng() * 90,
        w: 4 + Math.floor(rng() * 8),
        h: 4 + Math.floor(rng() * 8),
        color: rng() < 0.35 ? '#FFFFFF' : rng() < 0.7 ? '#A5F3FC' : '#38BDF8',
        life: 0.9 + rng() * 0.7,
        age: 0,
      });
    }
    if (shards.length > 140) shards.splice(0, shards.length - 140);
  };

  const pushFeed = (text, kind = 'bad') => {
    feed.unshift({ text, kind, age: 0 });
    if (feed.length > 3) feed.pop();
  };

  const attemptJump = (side) => {
    if (roundResult || shatterFreeze > 0 || localFallProgress > 0) return false;
    if (side !== 'left' && side !== 'right') return false;
    const nextIdx = localStep + 1;
    if (nextIdx >= TOTAL_STEPS) return false;

    jumpFrom = { step: localStep, side: localSide };
    localStep = nextIdx;
    localSide = side;
    localStandSec = 0;
    localJumpAnim = 0.22;

    const panel = steps[nextIdx];
    const currentStatus = panel[side];
    if (currentStatus === 'shattered') {
      // Jumped straight into a missing shattered void!
      triggerLocalElim('FELL THROUGH VOID');
      return true;
    }

    if (panel.safeSide === side) {
      panel[side] = 'proven';
      flashEvent = 'green';
      if (nextIdx === TOTAL_STEPS - 1) {
        // One more hop off final safe stone to reach platform!
        pushFeed('FINAL STONE! JUMP TO FINISH!', 'good');
      }
      if (nextIdx >= TOTAL_STEPS - 1) {
        // Reached far victory platform
        localStep = TOTAL_STEPS;
        localSide = 'center';
        if (crowd?.localPlayer) {
          crowd.localPlayer.alive = true;
          crowd.localPlayer.finished = true;
        }
        roundResult = {
          survived: true,
          rank: Math.max(1, Math.min(aliveCount, Math.ceil(aliveCount * 0.2))),
          totalPlayers: totalStartPlayers,
          survivorsCount: Math.max(2, Math.floor(aliveCount * 0.55)),
          survivedSeconds: elapsed,
          killedBy: null,
        };
      }
    } else {
      // Fragile glass! Dramatic 0.25s spiderweb crack freeze before shatter
      shatterFreeze = 0.26;
      shatterTarget = { step: nextIdx, side, isLocal: true };
      shakeAmp = 10;
      flashEvent = 'red';
    }
    return true;
  };

  const triggerLocalElim = (reason = 'FRAGILE GLASS') => {
    if (isPractice) {
      // Practice mode: heavy time penalty + reset to step 0 so player remembers shattered panels!
      timeLeft = Math.max(1, timeLeft - 8);
      localStep = -1;
      localSide = 'center';
      localStandSec = 0;
      localFallProgress = 0;
      flashEvent = 'red';
      shakeAmp = 12;
      pushFeed('SHATTERED! -8S · RESET TO START', 'bad');
      return;
    }
    localFallProgress = 0.01;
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

  const stepBots = (dt) => {
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b.alive || b.finished) continue;
      b.thinkTimer -= dt;
      if (b.thinkTimer > 0) continue;

      const nextIdx = b.step + 1;
      if (nextIdx >= TOTAL_STEPS) {
        b.finished = true;
        pushFeed(`#${b.number} CROSSED BRIDGE!`, 'good');
        continue;
      }

      const panel = steps[nextIdx];
      let chosen;
      if (panel.left === 'proven') chosen = 'left';
      else if (panel.right === 'proven') chosen = 'right';
      else if (panel.left === 'shattered') chosen = 'right';
      else if (panel.right === 'shattered') chosen = 'left';
      else chosen = rng() < 0.5 ? 'left' : 'right';

      b.step = nextIdx;
      b.side = chosen;
      b.hesitating = rng() < 0.35;
      b.thinkTimer = b.hesitating ? 2.6 + rng() * 2.4 : 1.2 + rng() * 1.6;

      if (panel.safeSide === chosen) {
        panel[chosen] = 'proven';
      } else {
        // Rival shattered a fragile panel right ahead!
        panel[chosen] = 'shattered';
        b.alive = false;
        aliveCount = Math.max(2, aliveCount - 1);
        const p = projectStep(nextIdx, geom.w, geom.h);
        if (p.rel >= -0.5 && p.rel <= 9) {
          const sx = chosen === 'left' ? p.cx - p.halfBridgeW * 0.52 : p.cx + p.halfBridgeW * 0.52;
          spawnGlassShards(sx, p.y, p.halfBridgeW * 0.44, p.panelH);
        }
        shakeAmp = Math.max(shakeAmp, 6);
        pushFeed(`#${b.number} SHATTERED STEP ${nextIdx + 1}!`, 'bad');
      }
    }
  };

  return {
    isScreenSpace: true,
    controlMode: 'glass_bridge',

    jump(side) {
      return attemptJump(side);
    },

    getState() {
      return {
        step: localStep + 1,
        totalSteps: TOTAL_STEPS,
        timeLeft,
        lightsOut: lightsOutTimer > 0,
        hesitationSec: localStandSec,
        aliveCount,
        feed,
        isPractice,
      };
    },

    consumeFeedbackFlash() {
      const f = flashEvent;
      flashEvent = null;
      return f;
    },

    getMetrics() {
      return {
        aliveCount,
        totalPlayers: totalStartPlayers,
        elapsedSimTime: elapsed,
        roundTimeRemaining: timeLeft,
      };
    },

    getBannerState() {
      if (roundResult?.survived) {
        return { phase: 'green', text: 'BRIDGE CROSSED!' };
      }
      if (roundResult && !roundResult.survived) {
        return { phase: 'red', text: roundResult.killedBy || 'GLASS SHATTERED!' };
      }
      if (shatterFreeze > 0) {
        return { phase: 'red', text: 'CRACKING!!' };
      }
      if (lightsOutTimer > 0) {
        return { phase: 'red', text: `LIGHTS OUT · ${lightsOutTimer.toFixed(1)}S` };
      }
      if (localStep >= 0 && localStep < TOTAL_STEPS && localStandSec > HESITATION_WARN_SEC) {
        return { phase: 'transition', text: 'GLASS GROANING! JUMP!' };
      }
      return {
        phase: 'green',
        text: localStep < 0 ? 'PICK FIRST GLASS PANEL' : `STEP ${localStep + 1}/${TOTAL_STEPS} · JUMP!`,
      };
    },

    init(arenaCtx, crowdRef) {
      arena = arenaCtx;
      crowd = crowdRef;
      rng = arenaCtx?.rng || Math.random;
      const spec = arenaCtx?.roundSpec || {};
      isPractice = Boolean(spec.practice);
      roundDuration = Math.max(35, Number(spec.durationSec) || 55);
      timeLeft = roundDuration;
      elapsed = 0;
      roundResult = null;
      flashEvent = null;
      localStep = -1;
      localSide = 'center';
      localStandSec = 0;
      localJumpAnim = 0;
      shatterFreeze = 0;
      shatterTarget = null;
      localFallProgress = 0;
      lightsTimer = LIGHTS_CYCLE_SEC;
      lightsOutTimer = 0;
      glintTimer = 3.2;
      glintActive = 0;
      frontManAlpha = 0;
      shards = [];
      feed = [];
      shakeAmp = 0;
      totalStartPlayers = crowd?.players?.length || 120;
      aliveCount = totalStartPlayers;
      initSteps();
      initBots();
      initFog();
      if (crowd?.localPlayer) {
        crowd.localPlayer.alive = true;
        crowd.localPlayer.finished = false;
      }
    },

    update(dt, input = {}) {
      elapsed += dt;
      shakeAmp = Math.max(0, shakeAmp - dt * 20);
      localJumpAnim = Math.max(0, localJumpAnim - dt);

      // Drift fog
      for (let i = 0; i < fogPuffs.length; i++) {
        const f = fogPuffs[i];
        f.x += f.speed * dt;
        if (f.x > 1.2) f.x = -0.25;
      }

      // Falling glass shards
      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i];
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 380 * dt;
        if (s.age >= s.life) shards.splice(i, 1);
      }

      // Age feed
      for (let i = feed.length - 1; i >= 0; i--) {
        feed[i].age += dt;
        if (feed[i].age > 4.5) feed.splice(i, 1);
      }

      // Dramatic 0.25s spiderweb crack freeze before shatter
      if (shatterFreeze > 0) {
        shatterFreeze -= dt;
        if (shatterFreeze <= 0 && shatterTarget) {
          const { step, side, isLocal } = shatterTarget;
          steps[step][side] = 'shattered';
          const p = projectStep(step, geom.w, geom.h);
          const sx = side === 'left' ? p.cx - p.halfBridgeW * 0.52 : p.cx + p.halfBridgeW * 0.52;
          spawnGlassShards(sx, p.y, p.halfBridgeW * 0.44, p.panelH);
          shatterTarget = null;
          if (isLocal) triggerLocalElim('FRAGILE GLASS');
        }
        return;
      }

      if (localFallProgress > 0) {
        localFallProgress = Math.min(1, localFallProgress + dt * 2.2);
      }

      if (roundResult) return;

      timeLeft = Math.max(0, timeLeft - dt);
      if (timeLeft <= 0) {
        triggerLocalElim('OUT OF TIME');
        return;
      }

      // Lights-Out Twist (every 8s -> 3s blackout triggered by Front Man)
      if (lightsOutTimer > 0) {
        lightsOutTimer = Math.max(0, lightsOutTimer - dt);
        frontManAlpha = Math.max(0, frontManAlpha - dt * 0.45);
      } else {
        lightsTimer -= dt;
        if (lightsTimer <= 1.1 && lightsTimer > 0) {
          frontManAlpha = Math.min(1, (1.1 - lightsTimer) / 1.1);
        }
        if (lightsTimer <= 0) {
          lightsOutTimer = LIGHTS_OUT_DUR_SEC;
          lightsTimer = LIGHTS_CYCLE_SEC;
          frontManAlpha = 1;
          flashEvent = 'red';
          pushFeed('LIGHTS OUT! TRUST YOUR MEMORY!', 'bad');
        }
      }

      // Brief refractive glint flash (subtle 1px micro-cue reward for eagle-eyed players)
      if (lightsOutTimer <= 0) {
        if (glintActive > 0) {
          glintActive = Math.max(0, glintActive - dt);
        } else {
          glintTimer -= dt;
          if (glintTimer <= 0) {
            glintActive = 0.72;
            glintTimer = 4.2 + rng() * 1.8;
          }
        }
      }

      // Hesitation pressure (standing on a glass tile >4s causes groaning & trembling!)
      if (localStep >= 0 && localStep < TOTAL_STEPS) {
        localStandSec += dt;
        if (localStandSec > HESITATION_WARN_SEC) {
          shakeAmp = Math.max(shakeAmp, 2.5 + (localStandSec - HESITATION_WARN_SEC) * 1.8);
          if (localStandSec > HESITATION_FORCE_SEC) {
            // Forced stress crack under player's feet!
            const autoSide = rng() < 0.5 ? 'left' : 'right';
            pushFeed('GLASS GROANED — JUMPED!', 'bad');
            attemptJump(autoSide);
          }
        }
      }

      // Input handling (Left / Right tap or direct tap-on-tile hit testing)
      if (input.leftTap) attemptJump('left');
      else if (input.rightTap) attemptJump('right');
      else if (input.pointerJustDown && Number.isFinite(input.pointerX)) {
        const px = input.pointerX;
        const py = input.pointerY;
        const nextIdx = localStep + 1;
        const q = geom.stepQuads?.[nextIdx];
        if (q && py >= q.yTop - 28 && py <= q.yBot + 36) {
          attemptJump(px < q.cx ? 'left' : 'right');
        } else {
          const half = (arena?.screenW || geom.w) / 2;
          if (py > geom.h * 0.18 && py < geom.h * 0.84) {
            attemptJump(px < half ? 'left' : 'right');
          }
        }
      }

      stepBots(dt);
    },

    render(ctx) {
      const w = arena?.screenW || ctx.canvas.width || 360;
      const h = arena?.screenH || ctx.canvas.height || 640;
      geom.w = w;
      geom.h = h;

      const isDark = lightsOutTimer > 0;
      const sx = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;
      const sy = shakeAmp > 0.2 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.imageSmoothingEnabled = false;

      // 1. Dark circus-tent chamber backdrop + abyss gradient
      ctx.fillStyle = isDark ? '#030407' : '#0B0714';
      ctx.fillRect(-16, -16, w + 32, h + 32);

      if (!isDark) {
        // Crimson / indigo abyss depth glow at bottom
        const abyssGrad = ctx.createLinearGradient(0, h * 0.35, 0, h);
        abyssGrad.addColorStop(0, '#0E091A');
        abyssGrad.addColorStop(0.55, '#260E29');
        abyssGrad.addColorStop(1, '#3D1022');
        ctx.fillStyle = abyssGrad;
        ctx.fillRect(-16, Math.round(h * 0.32), w + 32, Math.round(h * 0.72));

        // Striped crimson/indigo circus tent canopy ribs
        const stripeCount = 14;
        const stripeW = w / stripeCount;
        for (let i = 0; i < stripeCount; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#2C112B' : '#130D21';
          ctx.beginPath();
          ctx.moveTo(w / 2, -14);
          ctx.lineTo(i * stripeW, h * 0.44);
          ctx.lineTo((i + 1) * stripeW, h * 0.44);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 1b. Industrial Steel Lattice Trusses & Catwalks framing left & right sides
      const trussW = Math.max(26, Math.round(w * 0.085));
      drawSteelTrussColumn(ctx, 0, 0, trussW, h, isDark);
      drawSteelTrussColumn(ctx, w - trussW, 0, trussW, h, isDark);

      // Upper side catwalks with Pink Masked Guards watching the bridge!
      const catY = Math.round(h * 0.36);
      if (!isDark) {
        ctx.fillStyle = '#07090F';
        ctx.fillRect(0, catY, trussW + 34, 14);
        ctx.fillRect(w - trussW - 34, catY, trussW + 34, 14);
        ctx.fillStyle = '#384661';
        ctx.fillRect(0, catY + 2, trussW + 32, 4);
        ctx.fillRect(w - trussW - 32, catY + 2, trussW + 32, 4);
        ctx.fillStyle = '#FFB800';
        ctx.fillRect(0, catY + 11, trussW + 32, 2);
        ctx.fillRect(w - trussW - 32, catY + 11, trussW + 32, 2);

        // Left & right Pink Masked Guards standing watch
        drawCatwalkGuard(ctx, trussW + 14, catY, 'triangle', 1.15);
        drawCatwalkGuard(ctx, w - trussW - 14, catY, 'circle', 1.15);
        if (w >= 640) {
          drawCatwalkGuard(ctx, trussW + 16, Math.round(h * 0.56), 'square', 1.25);
          drawCatwalkGuard(ctx, w - trussW - 16, Math.round(h * 0.56), 'triangle', 1.25);
        }
      }

      // 2. Massive Curved Carnival Tent Archway & Digital Kill-Clock at far platform
      const archRx = Math.min(w * 0.42, 260);
      const archCy = Math.round(h * 0.245);
      const archRy = Math.round(h * 0.115);

      ctx.strokeStyle = isDark ? '#181422' : '#4D1A2E';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.ellipse(w / 2, archCy, archRx, archRy, 0, Math.PI, 0);
      ctx.stroke();

      ctx.strokeStyle = isDark ? '#0B0912' : '#FFB800';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(w / 2, archCy, archRx + 6, archRy + 6, 0, Math.PI, 0);
      ctx.stroke();

      const clockW = Math.min(220, Math.round(w * 0.52));
      const clockH = 48;
      const clockX = Math.round(w / 2 - clockW / 2);
      const clockY = Math.round(h * 0.13);
      ctx.fillStyle = '#000000';
      ctx.fillRect(clockX - 5, clockY - 5, clockW + 10, clockH + 10);
      ctx.fillStyle = '#140F1C';
      ctx.fillRect(clockX, clockY, clockW, clockH);
      ctx.strokeStyle = isDark ? '#5C1120' : '#FFB800';
      ctx.lineWidth = 3;
      ctx.strokeRect(clockX, clockY, clockW, clockH);

      const mins = Math.floor(timeLeft / 60);
      const secs = Math.floor(timeLeft % 60);
      const tenths = Math.floor((timeLeft % 1) * 10);
      ctx.fillStyle = timeLeft < 12 || isDark ? '#FF2D7A' : '#FF5A36';
      ctx.font = `bold ${Math.max(17, Math.round(clockW * 0.14))}px "Press Start 2P", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`,
        w / 2,
        clockY + clockH / 2 + 1
      );

      // 3. Glowing Golden Carnival Marquee Bulbs framing archway
      const bulbCount = 15;
      const bulbFlicker = lightsTimer < 1.2 && Math.sin(elapsed * 28) > 0;
      for (let i = 0; i < bulbCount; i++) {
        const a = Math.PI + (i / (bulbCount - 1)) * Math.PI;
        const bx = Math.round(w / 2 + Math.cos(a) * archRx);
        const by = Math.round(archCy + Math.sin(a) * archRy);
        if (!isDark && !bulbFlicker) {
          ctx.fillStyle = 'rgba(255, 204, 64, 0.28)';
          ctx.fillRect(bx - 10, by - 10, 20, 20);
          ctx.fillStyle = '#FFB800';
          ctx.fillRect(bx - 5, by - 5, 10, 10);
          ctx.fillStyle = '#FFF5B8';
          ctx.fillRect(bx - 2, by - 2, 4, 4);
        } else {
          ctx.fillStyle = '#2B2336';
          ctx.fillRect(bx - 4, by - 4, 8, 8);
        }
      }

      // 4. Front Man silhouette when triggering Lights Out
      if (frontManAlpha > 0.05) {
        ctx.save();
        ctx.globalAlpha = frontManAlpha * 0.9;
        const fx = Math.round(w / 2);
        const fy = Math.round(h * 0.24);
        ctx.fillStyle = '#07090F';
        ctx.fillRect(fx - 30, fy - 4, 60, 74);
        ctx.fillStyle = '#1E2433';
        ctx.fillRect(fx - 14, fy - 14, 28, 28);
        ctx.fillStyle = '#FF2D7A';
        ctx.fillRect(fx - 9, fy - 3, 6, 3);
        ctx.fillRect(fx + 3, fy - 3, 6, 3);
        ctx.restore();
      }

      // 5. Swirling Crimson & Indigo Abyss Fog far below the bridge
      for (let i = 0; i < fogPuffs.length; i++) {
        const f = fogPuffs[i];
        ctx.fillStyle = isDark
          ? `rgba(18, 22, 36, ${f.alpha * 0.45})`
          : i % 2 === 0
          ? `rgba(130, 32, 66, ${f.alpha * 0.65})`
          : `rgba(54, 42, 98, ${f.alpha * 0.8})`;
        ctx.fillRect(
          Math.round(f.x * w),
          Math.round(f.y * h),
          Math.round(f.w * w),
          Math.round(f.h * h)
        );
      }

      // 6. Far Victory Platform
      const farP = projectStep(TOTAL_STEPS + 0.1, w, h);
      ctx.fillStyle = '#07090F';
      ctx.fillRect(
        Math.round(farP.cx - farP.halfBridgeW * 1.25) - 3,
        Math.round(farP.y - 10),
        Math.round(farP.halfBridgeW * 2.5) + 6,
        24
      );
      ctx.fillStyle = isDark ? '#0B0F1A' : '#2C344A';
      ctx.fillRect(
        Math.round(farP.cx - farP.halfBridgeW * 1.25),
        Math.round(farP.y - 7),
        Math.round(farP.halfBridgeW * 2.5),
        18
      );
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(
        Math.round(farP.cx - farP.halfBridgeW * 1.25),
        Math.round(farP.y - 7),
        Math.round(farP.halfBridgeW * 2.5),
        4
      );

      // 7. Draw Full-Scale 12-Step Twin-Row Glass Bridge (painter's order: far -> near)
      geom.stepQuads = [];
      for (let i = TOTAL_STEPS - 1; i >= 0; i--) {
        const p = projectStep(i, w, h);
        const pNext = projectStep(i + 1, w, h);
        geom.stepQuads[i] = { cx: p.cx, yTop: pNext.y, yBot: p.y, halfW: p.halfBridgeW };
        if (p.rel < -0.7 || p.rel > 11.5) continue;

        const step = steps[i];
        const gap = Math.max(6, Math.round(18 * p.t));
        const nextGap = Math.max(4, Math.round(18 * pNext.t));
        const panelW = Math.round(p.halfBridgeW - gap);
        const panelDepth = Math.max(5, Math.round(14 * p.t));

        // Heavy steel support beams & cross-bars
        ctx.strokeStyle = '#07090F';
        ctx.lineWidth = Math.max(4, Math.round(10 * p.t));
        ctx.beginPath();
        ctx.moveTo(p.cx - p.halfBridgeW, p.y);
        ctx.lineTo(pNext.cx - pNext.halfBridgeW, pNext.y);
        ctx.moveTo(p.cx + p.halfBridgeW, p.y);
        ctx.lineTo(pNext.cx + pNext.halfBridgeW, pNext.y);
        ctx.moveTo(p.cx, p.y);
        ctx.lineTo(pNext.cx, pNext.y);
        ctx.stroke();

        ctx.strokeStyle = isDark ? '#141926' : '#64748B';
        ctx.lineWidth = Math.max(2, Math.round(5 * p.t));
        ctx.stroke();

        // Draw LEFT and RIGHT thick beveled 16-bit glass panels
        for (const side of ['left', 'right']) {
          const status = step[side];
          const isCrackTarget =
            shatterFreeze > 0 && shatterTarget && shatterTarget.step === i && shatterTarget.side === side;

          const dir = side === 'left' ? -1 : 1;
          const xNearOuter = p.cx + dir * (p.halfBridgeW - 3);
          const xNearInner = p.cx + dir * (gap * 0.5);
          const xFarOuter = pNext.cx + dir * (pNext.halfBridgeW - 3);
          const xFarInner = pNext.cx + dir * (nextGap * 0.5);

          if (status === 'shattered') {
            if (!isDark) {
              ctx.strokeStyle = 'rgba(255, 45, 122, 0.36)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(xNearOuter, p.y);
              ctx.lineTo(xNearInner, p.y);
              ctx.lineTo(xFarInner, pNext.y);
              ctx.lineTo(xFarOuter, pNext.y);
              ctx.closePath();
              ctx.stroke();
            }
            continue;
          }

          const isNextRow = i === localStep + 1;
          const isLocalTile = i === localStep && side === localSide;
          const groanShake =
            isLocalTile && localStandSec > HESITATION_WARN_SEC
              ? Math.sin(elapsed * 46) * 4
              : 0;

          ctx.save();
          ctx.translate(groanShake, 0);

          // 3D beveled front glass edge thickness
          const xLeft = Math.min(xNearOuter, xNearInner);
          const xRight = Math.max(xNearOuter, xNearInner);
          ctx.fillStyle = isDark
            ? 'rgba(15, 23, 42, 0.45)'
            : status === 'proven'
            ? '#0B7A54'
            : isCrackTarget
            ? '#991B2C'
            : '#2C6A8C';
          ctx.fillRect(Math.round(xLeft), Math.round(p.y), Math.round(xRight - xLeft), panelDepth);
          ctx.fillStyle = '#07090F';
          ctx.fillRect(Math.round(xLeft), Math.round(p.y + panelDepth - 2), Math.round(xRight - xLeft), 2);

          // Main beveled top glass surface
          let fill = isDark
            ? 'rgba(24, 34, 52, 0.38)'
            : status === 'proven'
            ? 'rgba(56, 224, 168, 0.50)'
            : isNextRow
            ? 'rgba(148, 232, 255, 0.44)'
            : 'rgba(116, 206, 238, 0.32)';

          if (isCrackTarget) fill = 'rgba(255, 82, 114, 0.68)';
          if (isLocalTile && localStandSec > HESITATION_WARN_SEC) {
            fill = 'rgba(255, 184, 0, 0.52)';
          }

          ctx.beginPath();
          ctx.moveTo(xNearOuter, p.y);
          ctx.lineTo(xNearInner, p.y);
          ctx.lineTo(xFarInner, pNext.y);
          ctx.lineTo(xFarOuter, pNext.y);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();

          // Crisp 16-bit iron glass-pane frame border
          ctx.strokeStyle = isDark
            ? 'rgba(80, 108, 148, 0.35)'
            : status === 'proven'
            ? '#5AF0AE'
            : isNextRow
            ? '#FFFFFF'
            : 'rgba(210, 245, 255, 0.72)';
          ctx.lineWidth = isNextRow ? 3 : 2;
          ctx.stroke();

          // Diagonal glass specular reflection strips & subtle grid lines
          if (!isDark) {
            const mx = (xNearOuter + xFarInner) * 0.5;
            const my = (p.y + pNext.y) * 0.5;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
            ctx.lineWidth = Math.max(1, Math.round(3 * p.t));
            ctx.beginPath();
            ctx.moveTo(xNearOuter * 0.72 + xNearInner * 0.28, p.y - 3);
            ctx.lineTo(xFarOuter * 0.32 + xFarInner * 0.68, pNext.y + 3);
            ctx.stroke();

            // Subtle cross-pane bevel sheen
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo((xNearOuter + xFarOuter) * 0.5, my);
            ctx.lineTo((xNearInner + xFarInner) * 0.5, my);
            ctx.stroke();

            // Next-row glowing target arrow chevron for unmistakable readability
            if (isNextRow && status !== 'shattered') {
              ctx.fillStyle = side === 'left' ? '#5AF0AE' : '#FFE066';
              const tagW = Math.max(16, Math.round(28 * p.t));
              ctx.fillRect(Math.round(mx - tagW / 2), Math.round(my - 3), tagW, 6);
              ctx.fillStyle = '#07090F';
              ctx.font = `bold ${Math.max(8, Math.round(11 * p.t))}px monospace`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(side === 'left' ? 'L' : 'R', mx, my + 0.5);
            }
          }

          // Subtle 1px deceptive refractive glint cue during brief light flashes
          if (!isDark && glintActive > 0 && status === 'intact') {
            const isTemp = step.safeSide === side;
            ctx.strokeStyle = isTemp
              ? 'rgba(224, 255, 255, 0.85)'
              : 'rgba(255, 214, 168, 0.62)';
            ctx.lineWidth = 1;
            const mx = (xNearOuter + xFarInner) * 0.5;
            const my = (p.y + pNext.y) * 0.5;
            ctx.beginPath();
            ctx.moveTo(mx - 10 * p.t, my + 3 * p.t);
            ctx.lineTo(mx + 10 * p.t, my - 3 * p.t);
            if (isTemp) {
              ctx.moveTo(mx - 4 * p.t, my + 6 * p.t);
              ctx.lineTo(mx + 14 * p.t, my);
            }
            ctx.stroke();
          }

          // Dramatic multi-branch spiderweb fracture overlay during 0.26s crack freeze
          if (isCrackTarget) {
            const cxTile = (xNearOuter + xNearInner + xFarOuter + xFarInner) * 0.25;
            const cyTile = (p.y + pNext.y) * 0.5;
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 4;
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2 + (k % 2) * 0.14;
              ctx.moveTo(cxTile, cyTile);
              ctx.lineTo(cxTile + Math.cos(a) * panelW * 0.52, cyTile + Math.sin(a) * p.panelH * 0.52);
            }
            ctx.stroke();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Step number plaque on left girder
          if (side === 'left' && !isDark && p.t > 0.34) {
            const nx = Math.round(p.cx - p.halfBridgeW - 10);
            const ny = Math.round((p.y + pNext.y) * 0.5);
            ctx.fillStyle = isNextRow ? '#FFB800' : 'rgba(15, 23, 42, 0.85)';
            ctx.fillRect(nx - 16, ny - 9, 20, 18);
            ctx.fillStyle = isNextRow ? '#07090F' : '#CBD5E1';
            ctx.font = `bold ${Math.max(9, Math.round(11 * p.t))}px monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(i + 1), nx - 6, ny + 0.5);
          }

          ctx.restore();
        }

        // Draw rival players standing on this step using real PlayerSprite art!
        for (let bi = 0; bi < bots.length; bi++) {
          const b = bots[bi];
          if (!b.alive || b.finished || b.step !== i) continue;
          const bx = Math.round(p.cx + (b.side === 'left' ? -p.halfBridgeW * 0.5 : p.halfBridgeW * 0.5));
          const by = Math.round((p.y + pNext.y) * 0.5);
          const sc = Math.max(0.62, p.t * 1.45);
          drawBridgePlayer(ctx, bx, by, sc, b.config, b.color, isDark, false, false, elapsed);
        }
      }

      // 8. Start Platform (behind local player when step === -1)
      if (localStep < 2) {
        const sp = projectStep(-0.85, w, h);
        ctx.fillStyle = '#07090F';
        ctx.fillRect(
          Math.round(sp.cx - sp.halfBridgeW * 1.18) - 4,
          Math.round(sp.y - 2),
          Math.round(sp.halfBridgeW * 2.36) + 8,
          30
        );
        ctx.fillStyle = isDark ? '#0B0F1A' : '#262F45';
        ctx.fillRect(
          Math.round(sp.cx - sp.halfBridgeW * 1.18),
          Math.round(sp.y),
          Math.round(sp.halfBridgeW * 2.36),
          24
        );
        ctx.fillStyle = '#00B86B';
        ctx.fillRect(
          Math.round(sp.cx - sp.halfBridgeW * 1.18),
          Math.round(sp.y),
          Math.round(sp.halfBridgeW * 2.36),
          4
        );
      }

      // 9. Local Player Sprite (<PlayerSprite />) leaping large & clear in center
      const pLoc = projectStep(Math.max(-0.45, localStep + 0.14), w, h);
      const lxBase =
        localSide === 'left'
          ? pLoc.cx - pLoc.halfBridgeW * 0.5
          : localSide === 'right'
          ? pLoc.cx + pLoc.halfBridgeW * 0.5
          : pLoc.cx;
      const jumpArc = localJumpAnim > 0 ? Math.sin((localJumpAnim / 0.22) * Math.PI) * 34 : 0;
      const fallDrop = localFallProgress > 0 ? localFallProgress * localFallProgress * h * 0.58 : 0;
      drawBridgePlayer(
        ctx,
        Math.round(lxBase),
        Math.round(pLoc.y - 8 - jumpArc + fallDrop),
        Math.max(1.15, pLoc.t * 1.85),
        crowd?.localPlayer?.config || null,
        crowd?.localPlayer?.config?.bodyColor || '#00B86B',
        false,
        true,
        localFallProgress > 0,
        elapsed
      );

      // 10. Falling 16-bit glass shards
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        ctx.fillStyle = '#000000';
        ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 1, s.w + 2, s.h + 2);
        ctx.fillStyle = s.color;
        ctx.fillRect(Math.round(s.x), Math.round(s.y), s.w, s.h);
      }

      // 11. Lights-Out overlay vignette
      if (isDark) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FF2D7A';
        ctx.font = 'bold 12px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`LIGHTS OUT · ${lightsOutTimer.toFixed(1)}S`, w / 2, Math.round(h * 0.36));
      } else if (localStep >= 0 && localStep < TOTAL_STEPS && localStandSec > HESITATION_WARN_SEC) {
        ctx.fillStyle = '#FFB800';
        ctx.font = 'bold 11px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('GLASS GROANING! JUMP!', w / 2, Math.round(h * 0.36));
      }

      ctx.restore();
    },

    validateMove() {
      return { valid: true };
    },

    getPlayerStatus(player) {
      if (!player.alive) return 'eliminated';
      if (localStep >= TOTAL_STEPS) return 'finished';
      return 'crossing';
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      shards = [];
      bots = [];
      feed = [];
      fogPuffs = [];
    },
  };
}

function drawSteelTrussColumn(ctx, x, y, w, h, isDark) {
  ctx.save();
  ctx.fillStyle = isDark ? '#05070B' : '#121826';
  ctx.fillRect(x, y, w, h);

  const railW = Math.max(4, Math.round(w * 0.22));
  ctx.fillStyle = isDark ? '#0B0E16' : '#2E3A54';
  ctx.fillRect(x, y, railW, h);
  ctx.fillRect(x + w - railW, y, railW, h);

  // Subtle steel bevel highlight on inner edges
  if (!isDark) {
    ctx.fillStyle = '#4B5B7D';
    ctx.fillRect(x + railW - 1, y, 1, h);
    ctx.fillRect(x + w - railW, y, 1, h);
  }

  // Cross-bracing X-struts
  const bayH = Math.max(36, Math.round(w * 1.45));
  ctx.strokeStyle = isDark ? '#0B0E16' : '#253047';
  ctx.lineWidth = Math.max(2, Math.round(w * 0.14));
  for (let by = y; by < y + h; by += bayH) {
    ctx.beginPath();
    ctx.moveTo(x + railW * 0.5, by);
    ctx.lineTo(x + w - railW * 0.5, by + bayH);
    ctx.moveTo(x + w - railW * 0.5, by);
    ctx.lineTo(x + railW * 0.5, by + bayH);
    ctx.stroke();

    // Horizontal cross-beam + rivets
    ctx.fillStyle = isDark ? '#080B12' : '#384661';
    ctx.fillRect(x, by, w, 4);
    if (!isDark) {
      ctx.fillStyle = '#64748B';
      ctx.fillRect(x + 2, by + 1, 2, 2);
      ctx.fillRect(x + w - 4, by + 1, 2, 2);
    }
  }
  ctx.restore();
}

function drawCatwalkGuard(ctx, cx, footY, shape = 'triangle', sc = 1) {
  const bw = Math.round(16 * sc);
  const bh = Math.round(22 * sc);
  const headR = Math.round(12 * sc);

  ctx.save();
  // Drop shadow on catwalk
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(cx - Math.round(bw * 0.65), footY - 2, Math.round(bw * 1.3), 4);

  // Legs
  ctx.fillStyle = '#07090F';
  ctx.fillRect(cx - Math.round(bw * 0.35), footY - Math.round(bh * 0.35), Math.round(bw * 0.28), Math.round(bh * 0.35));
  ctx.fillRect(cx + Math.round(bw * 0.08), footY - Math.round(bh * 0.35), Math.round(bw * 0.28), Math.round(bh * 0.35));
  ctx.fillStyle = '#E11D74';
  ctx.fillRect(cx - Math.round(bw * 0.32), footY - Math.round(bh * 0.32), Math.round(bw * 0.22), Math.round(bh * 0.28));
  ctx.fillRect(cx + Math.round(bw * 0.11), footY - Math.round(bh * 0.32), Math.round(bw * 0.22), Math.round(bh * 0.28));

  // Torso (iconic pink jumpsuit)
  ctx.fillStyle = '#07090F';
  ctx.fillRect(cx - Math.round(bw / 2) - 2, footY - bh - 2, bw + 4, Math.round(bh * 0.72) + 4);
  ctx.fillStyle = '#E11D74';
  ctx.fillRect(cx - Math.round(bw / 2), footY - bh, bw, Math.round(bh * 0.72));
  // Belt + zipper
  ctx.fillStyle = '#07090F';
  ctx.fillRect(cx - Math.round(bw / 2), footY - Math.round(bh * 0.45), bw, 3);
  ctx.fillRect(cx - 1, footY - bh, 2, Math.round(bh * 0.65));

  // Hooded head + black mask
  const hy = footY - bh - headR;
  ctx.fillStyle = '#07090F';
  ctx.fillRect(cx - Math.round(headR / 2) - 2, hy - 2, headR + 4, headR + 4);
  ctx.fillStyle = '#E11D74';
  ctx.fillRect(cx - Math.round(headR / 2), hy, headR, headR);
  ctx.fillStyle = '#111319';
  ctx.fillRect(cx - Math.round(headR * 0.38), hy + Math.round(headR * 0.18), Math.round(headR * 0.76), Math.round(headR * 0.7));

  // White mask emblem (triangle / circle / square)
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1, Math.round(1.5 * sc));
  const emY = hy + Math.round(headR * 0.53);
  const er = Math.max(2, Math.round(headR * 0.2));
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(cx, emY, er, 0, Math.PI * 2);
    ctx.stroke();
  } else if (shape === 'square') {
    ctx.strokeRect(cx - er, emY - er, er * 2, er * 2);
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, emY - er);
    ctx.lineTo(cx - er, emY + er);
    ctx.lineTo(cx + er, emY + er);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawBridgePlayer(ctx, x, y, sc, config, color, isDark = false, isLocal = false, isFalling = false, elapsed = 0) {
  if (typeof document !== 'undefined' && config) {
    const drawSize = Math.max(20, Math.round(32 * sc));
    const idleFrame = Math.floor(elapsed * 2.2) % 2;
    const spr = isFalling
      ? getScaledFallSprite(config, 'back', 1, drawSize)
      : getScaledIdleSprite(config, 'back', idleFrame, false, drawSize);
    if (spr) {
      ctx.save();
      if (isDark && !isLocal) ctx.globalAlpha = 0.22;
      // Ground shadow
      if (!isFalling) {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.fillRect(
          x - Math.round(drawSize * 0.32),
          y - 2,
          Math.round(drawSize * 0.64),
          5
        );
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spr, Math.round(x - drawSize / 2), Math.round(y - drawSize + 4), drawSize, drawSize);

      if (isLocal) {
        const my = Math.round(y - drawSize - 10 + Math.sin(elapsed * 7) * 2);
        ctx.fillStyle = '#000000';
        ctx.fillRect(x - 7, my - 2, 14, 7);
        ctx.fillStyle = '#FFE066';
        ctx.fillRect(x - 5, my, 10, 4);
        ctx.fillRect(x - 2, my + 4, 4, 3);
      }
      ctx.restore();
      return;
    }
  }
  drawMiniPlayer(ctx, x, y, sc, color, isDark, isLocal);
}

function drawMiniPlayer(ctx, x, y, sc, color, isDark = false, isLocal = false) {
  const w = Math.round(16 * sc);
  const h = Math.round(24 * sc);
  const head = Math.round(10 * sc);

  ctx.save();
  if (isDark && !isLocal) ctx.globalAlpha = 0.25;

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x - Math.round(w * 0.6), y - 2, Math.round(w * 1.2), 5);

  // Body outline
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - Math.round(w / 2) - 2, y - h - 2, w + 4, h + 4);
  // Tracksuit body
  ctx.fillStyle = color;
  ctx.fillRect(x - Math.round(w / 2), y - Math.round(h * 0.6), w, Math.round(h * 0.55));
  // Head
  ctx.fillStyle = '#F5C6A0';
  ctx.fillRect(x - Math.round(head / 2), y - h, head, head);
  // Hair
  ctx.fillStyle = '#1F2937';
  ctx.fillRect(x - Math.round(head / 2), y - h, head, Math.round(head * 0.42));

  // Local player crisp gold arrow indicator above head
  if (isLocal) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x - 6, y - h - 18, 12, 6);
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(x - 4, y - h - 16, 8, 4);
    ctx.fillRect(x - 2, y - h - 12, 4, 3);
  }
  ctx.restore();
}
