/**
 * ResultScreen.js — Full-scale 16-bit Elimination Hall & Giant Golden Piggy Bank
 * round report screen with animated falling gold $CLICK coins filling the suspended
 * translucent pixel piggy bank proportional to eliminated players, live survivor
 * tick-down (startTotal -> survivorsLeft), and cohesive stepped 16-bit Player Card.
 */

import { SEASON_ROUNDS } from '../config/constants.js';
import { getEmoteById } from '../data/emotes.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { startEmotePreviewLoop } from '../ui/EmotePreview.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { renderBannerBar } from '../ui/RarityFrame.js';
import { openShareCardModal } from '../ui/ShareCard.js';

function startPiggyBankAnimation(canvas, { startTotal, survivorsLeft, totalPrizePool, isChampion = false, onTick }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const w = canvas.width;
  const h = canvas.height;
  const elimCount = Math.max(0, startTotal - survivorsLeft);
  const targetFill = isChampion ? 1.0 : Math.max(0.08, Math.min(0.95, startTotal > 0 ? elimCount / startTotal : 0.2));
  const shards = [];
  let shattered = false;

  let rafId = 0;
  let elapsed = 0;
  let lastTs = 0;
  let coins = [];
  let spawnAccum = 0;

  // Seed initial subtle shimmer coins inside
  const rng = (n) => {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };

  const drawFrame = (now) => {
    const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0.016;
    lastTs = now;
    elapsed += dt;

    // Animated fill & survivor tick-down over first 1.8s
    const animT = Math.min(1, elapsed / 1.8);
    const easedT = 1 - Math.pow(1 - animT, 3);
    const currentFill = 0.06 + (targetFill - 0.06) * easedT;
    const displaySurvivors = Math.round(startTotal - elimCount * easedT);
    if (onTick) onTick(displaySurvivors);

    // Champion Ceremony: Shatter the glass Piggy Bank overhead after 0.65s!
    if (isChampion && elapsed >= 0.65 && !shattered) {
      shattered = true;
      for (let s = 0; s < 36; s++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 190;
        shards.push({
          x: w * 0.5 + (Math.random() - 0.5) * 90,
          y: h * 0.48 + (Math.random() - 0.5) * 55,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 60,
          sz: 5 + Math.floor(Math.random() * 9),
          color: Math.random() < 0.45 ? '#FFFFFF' : '#7CE8FF',
        });
      }
    }
    for (let i = shards.length - 1; i >= 0; i--) {
      const sh = shards[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vy += 320 * dt;
      if (sh.y > h + 20) shards.splice(i, 1);
    }

    // Spawn falling gold $CLICK pixel coins from ceiling slot (torrent during Champion shatter!)
    const rate = shattered ? 48 : animT < 1 ? 26 : elimCount > 0 ? 5 : 2;
    spawnAccum += dt * rate;
    while (spawnAccum >= 1) {
      spawnAccum -= 1;
      coins.push({
        x: w * 0.5 + (Math.random() - 0.5) * (shattered ? 180 : 26),
        y: shattered ? h * 0.42 + (Math.random() - 0.5) * 32 : 20,
        vx: (Math.random() - 0.5) * (shattered ? 140 : 22),
        vy: shattered ? -30 + Math.random() * 110 : 85 + Math.random() * 55,
        size: Math.random() < 0.35 ? 10 : 8,
        spin: Math.random() * Math.PI * 2,
      });
    }
    if (coins.length > (shattered ? 95 : 60)) coins.splice(0, coins.length - (shattered ? 95 : 60));

    const pigCx = Math.round(w / 2);
    const pigCy = Math.round(h * 0.58);
    const pigRx = 104;
    const pigRy = 76;
    const coinFloorY = pigCy + pigRy - 8;
    const coinSurfaceY = Math.round(coinFloorY - currentFill * (pigRy * 1.62));

    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 220 * dt;
      c.spin += dt * 10;
      if (c.y >= coinSurfaceY + 6) {
        coins.splice(i, 1);
      }
    }

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);

    // 1. Subtle recessed ceiling beams & suspension slot
    ctx.fillStyle = '#07090F';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillStyle = '#1E273B';
    ctx.fillRect(0, 12, w, 6);
    // Gold coin chute slot
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx - 24, 10, 48, 12);
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(pigCx - 20, 14, 40, 4);

    // 2. Overhead warm gold spotlight cone
    const coneGrad = ctx.createLinearGradient(pigCx, 18, pigCx, h);
    coneGrad.addColorStop(0, 'rgba(255, 224, 102, 0.24)');
    coneGrad.addColorStop(0.55, 'rgba(255, 184, 0, 0.12)');
    coneGrad.addColorStop(1, 'rgba(255, 184, 0, 0.0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(pigCx - 30, 18);
    ctx.lineTo(pigCx + 30, 18);
    ctx.lineTo(w - 6, h);
    ctx.lineTo(6, h);
    ctx.closePath();
    ctx.fill();

    // 3. Heavy pixel steel chains suspending the Piggy Bank
    const chainBob = Math.round(Math.sin(elapsed * 2.1) * 2.5);
    const drawChain = (cx) => {
      for (let cy = 18; cy < pigCy - pigRy + 12 + chainBob; cy += 12) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(cx - 5, cy, 10, 10);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(cx - 3, cy + 2, 6, 6);
        ctx.fillStyle = '#07090F';
        ctx.fillRect(cx - 1, cy + 4, 2, 2);
      }
    };
    drawChain(pigCx - 54);
    drawChain(pigCx + 54);

    ctx.save();
    ctx.translate(0, chainBob);

    // 4. Falling coins behind/into the top slot
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      const cw = Math.max(4, Math.round(Math.abs(Math.cos(c.spin)) * c.size));
      ctx.fillStyle = '#000000';
      ctx.fillRect(Math.round(c.x - cw / 2) - 2, Math.round(c.y - c.size / 2) - 2, cw + 4, c.size + 4);
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(Math.round(c.x - cw / 2), Math.round(c.y - c.size / 2), cw, c.size);
      ctx.fillStyle = '#FFF5B8';
      ctx.fillRect(Math.round(c.x - cw / 2) + 1, Math.round(c.y - c.size / 2) + 1, Math.max(1, cw - 3), 2);
    }

    // 5. Pixel Piggy Bank back silhouettes (ears, feet, curly tail)
    // Ears
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx - 66, pigCy - pigRy - 18, 28, 32);
    ctx.fillRect(pigCx + 38, pigCy - pigRy - 18, 28, 32);
    ctx.fillStyle = 'rgba(120, 226, 255, 0.25)';
    ctx.fillRect(pigCx - 62, pigCy - pigRy - 14, 20, 24);
    ctx.fillRect(pigCx + 42, pigCy - pigRy - 14, 20, 24);

    // Glass feet
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx - 64, pigCy + pigRy - 10, 26, 24);
    ctx.fillRect(pigCx + 38, pigCy + pigRy - 10, 26, 24);
    ctx.fillStyle = 'rgba(120, 226, 255, 0.22)';
    ctx.fillRect(pigCx - 60, pigCy + pigRy - 6, 18, 16);
    ctx.fillRect(pigCx + 42, pigCy + pigRy - 6, 18, 16);

    // Curly tail
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx + pigRx - 2, pigCy - 12, 16, 8);
    ctx.fillRect(pigCx + pigRx + 10, pigCy - 22, 8, 16);
    ctx.fillStyle = '#7CE8FF';
    ctx.fillRect(pigCx + pigRx, pigCy - 10, 12, 4);
    ctx.fillRect(pigCx + pigRx + 12, pigCy - 20, 4, 12);

    // 6. Clipped translucent Piggy Bank glass body + piled gold $CLICK coins inside
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pigCx, pigCy, pigRx, pigRy, 0, 0, Math.PI * 2);
    ctx.clip();

    // Tinted translucent dark glass interior
    ctx.fillStyle = 'rgba(16, 38, 62, 0.72)';
    ctx.fillRect(pigCx - pigRx, pigCy - pigRy, pigRx * 2, pigRy * 2);

    // Warm gold inner bounce behind coins
    const goldGlow = ctx.createRadialGradient(pigCx, coinFloorY, 10, pigCx, coinSurfaceY, pigRx);
    goldGlow.addColorStop(0, 'rgba(255, 224, 102, 0.55)');
    goldGlow.addColorStop(1, 'rgba(255, 184, 0, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(pigCx - pigRx, pigCy - pigRy, pigRx * 2, pigRy * 2);

    // Pile of 16-bit gold coins filling from bottom up
    ctx.fillStyle = '#C98400';
    ctx.fillRect(pigCx - pigRx, coinSurfaceY, pigRx * 2, pigCy + pigRy - coinSurfaceY + 8);

    // Individual pixel coins texture inside the pile
    const tileSz = 12;
    for (let gy = coinSurfaceY; gy < pigCy + pigRy + 4; gy += tileSz - 2) {
      for (let gx = pigCx - pigRx; gx < pigCx + pigRx; gx += tileSz) {
        const seed = gx * 0.13 + gy * 0.29;
        const n = rng(seed);
        const cxOff = Math.round((n - 0.5) * 4);
        const cyOff = Math.round((rng(seed + 1) - 0.5) * 2);
        const drawY = gy + cyOff;
        if (drawY < coinSurfaceY - 2) continue;
        ctx.fillStyle = '#7A4C00';
        ctx.fillRect(gx + cxOff, drawY, 10, 8);
        ctx.fillStyle = n > 0.65 ? '#FFE87A' : '#FFB800';
        ctx.fillRect(gx + cxOff + 1, drawY + 1, 8, 6);
        ctx.fillStyle = '#FFF9C4';
        ctx.fillRect(gx + cxOff + 2, drawY + 1, 4, 2);
      }
    }

    // Crisp sparkling top coin wave highlight
    ctx.fillStyle = '#FFF5B8';
    for (let wx = pigCx - pigRx + 4; wx < pigCx + pigRx - 4; wx += 14) {
      const bump = Math.round(Math.sin(elapsed * 4 + wx * 0.2) * 1.5);
      ctx.fillRect(wx, coinSurfaceY + bump - 2, 10, 3);
    }

    // Glass specular curved reflections
    ctx.fillStyle = 'rgba(220, 250, 255, 0.26)';
    ctx.fillRect(pigCx - 66, pigCy - 52, 54, 8);
    ctx.fillRect(pigCx - 74, pigCy - 40, 24, 6);
    ctx.fillStyle = 'rgba(220, 250, 255, 0.14)';
    ctx.fillRect(pigCx - 80, pigCy - 20, 12, 42);
    ctx.restore();

    // 7. Chunky pixel-outlined glass rim around the Piggy Bank
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(pigCx, pigCy, pigRx, pigRy, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#7CE8FF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(pigCx, pigCy, pigRx, pigRy, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Top coin slot lip on piggy's back
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx - 22, pigCy - pigRy - 4, 44, 10);
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(pigCx - 18, pigCy - pigRy - 1, 36, 4);

    // Cute pixel snout (left-facing)
    const sx = pigCx - pigRx - 12;
    const sy = pigCy - 14;
    ctx.fillStyle = '#000000';
    ctx.fillRect(sx - 4, sy - 4, 24, 34);
    ctx.fillStyle = 'rgba(124, 232, 255, 0.32)';
    ctx.fillRect(sx, sy, 16, 26);
    ctx.fillStyle = '#0B1726';
    ctx.fillRect(sx + 3, sy + 7, 4, 10);
    ctx.fillRect(sx + 10, sy + 7, 4, 10);

    // Pixel eye glint
    ctx.fillStyle = '#000000';
    ctx.fillRect(pigCx - 72, pigCy - 24, 10, 10);
    ctx.fillStyle = '#E0FBFF';
    ctx.fillRect(pigCx - 70, pigCy - 22, 4, 4);

    // Pool stamp right inside the pig
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 12px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const poolLabel = `${totalPrizePool} ★`;
    ctx.fillText(poolLabel, pigCx + 2, pigCy + 2);
    ctx.fillStyle = '#FFE87A';
    ctx.fillText(poolLabel, pigCx, pigCy);

    // Champion shattered glass overlay & golden jackpot mound
    if (shattered) {
      ctx.fillStyle = '#C98400';
      ctx.fillRect(0, h - 38, w, 38);
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(0, h - 34, w, 34);
      ctx.fillStyle = '#FFE87A';
      for (let gx = 4; gx < w - 8; gx += 16) {
        ctx.fillRect(gx, h - 36 - (gx % 32 === 0 ? 4 : 0), 10, 4);
      }
      ctx.font = 'bold 13px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('JACKPOT!', pigCx + 2, 54);
      ctx.fillStyle = '#FFE87A';
      ctx.fillText('JACKPOT!', pigCx, 52);
    }

    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i];
      ctx.fillStyle = '#000000';
      ctx.fillRect(Math.round(sh.x) - 1, Math.round(sh.y) - 1, sh.sz + 2, sh.sz + 2);
      ctx.fillStyle = sh.color;
      ctx.fillRect(Math.round(sh.x), Math.round(sh.y), sh.sz, sh.sz);
    }

    ctx.restore();

    rafId = window.requestAnimationFrame(drawFrame);
  };

  rafId = window.requestAnimationFrame(drawFrame);
  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
  };
}

export function ResultScreen(container, nav, params = {}) {
  let stopEmote = null;
  let stopPiggy = null;
  return {
    mount() {
      const res = params.result || GameState.season.lastResult || {
        round: 1,
        roundName: 'Red Light / Green Light',
        survived: true,
        rank: 1,
        totalPlayers: 500,
        survivedSeconds: 18.2,
        xpEarned: 115,
        tokensEarned: 25,
        clickEarned: 0,
        bonusXp: 0,
        isChampion: false,
      };

      const variant = res.isChampion
        ? 'champion'
        : res.survived
        ? 'victory'
        : 'death';

      const cardClass =
        variant === 'champion'
          ? 'pixel-panel--gold'
          : variant === 'victory'
          ? 'pixel-panel--green'
          : 'pixel-panel--pink';

      const frameClass =
        variant === 'champion'
          ? 'pixel-avatar-frame--gold'
          : variant === 'death'
          ? 'pixel-avatar-frame--pink'
          : '';

      const headlineIcon =
        variant === 'champion'
          ? renderPixelIcon('crown', '#FFB800', 26, 'px-svg--float')
          : variant === 'victory'
          ? renderPixelIcon('trophy', '#00B86B', 26, 'px-svg--float')
          : renderPixelIcon('skull', '#FF2D7A', 26, 'px-svg--pulse');

      const headline = res.isChampion
        ? 'SEASON CHAMPION!'
        : res.survived
        ? `SURVIVED R${res.round}`
        : 'ELIMINATED';

      const hasNextRound =
        res.survived && !res.isChampion && GameState.season.roundIndex < SEASON_ROUNDS.length - 1;
      const survivorsLeft = Math.max(1, res.survivorsCount || GameState.season.playersRemaining || 50);
      const startTotal = Math.max(survivorsLeft, res.totalPlayers || 500);
      const eliminatedThisRound = Math.max(0, startTotal - survivorsLeft);
      const survivorPct = Math.max(2, Math.min(100, Math.round((survivorsLeft / startTotal) * 100)));
      const totalPrizePool = Number(GameState.season.prizePool) || 2500;
      const perSurvivor = Math.max(1, Math.round(totalPrizePool / survivorsLeft));
      const nextSpec = hasNextRound ? SEASON_ROUNDS[GameState.season.roundIndex + 1] : null;
      const bonusXp = Number(res.bonusXp || 0);
      const clickEarned = Number(res.clickEarned ?? 0);

      container.innerHTML = `
        <div class="elim-hall">
          <div class="elim-hall-spotlight" aria-hidden="true"></div>
          <div class="elim-hall-inner">
            <div class="topbar">
              <span class="mono" style="font-size:10px;font-weight:700;color:#9FB0D4;">
                R${res.round}/${SEASON_ROUNDS.length}
              </span>
              <h2 class="topbar-title">ROUND ${res.round} REPORT</h2>
              ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
            </div>

            <div class="elim-hall-grid">
              <!-- Giant Suspended Golden Piggy Bank Stage -->
              <section class="elim-piggy-stage pixel-panel pixel-panel--gold" data-testid="survivors-pool-panel">
                <div class="elim-piggy-head">
                  ${renderPixelIcon('skull', '#FF2D7A', 14)}
                  <span>ELIMINATION HALL · PRIZE BANK</span>
                  ${renderPixelIcon('coin', '#FFE066', 14)}
                </div>
                <div class="elim-piggy-canvas-wrap">
                  <canvas id="piggyBankCanvas" class="elim-piggy-canvas pixelated" width="320" height="270"></canvas>
                </div>
                <div class="elim-piggy-banner">
                  <div class="elim-piggy-count">
                    <span class="elim-count-old">${startTotal}</span>
                    <span class="elim-count-arrow">→</span>
                    <span class="elim-count-live" id="piggySurvivorCount">${survivorsLeft}</span>
                    <span class="elim-count-label">SURVIVORS</span>
                  </div>
                  <div class="elim-piggy-sub">
                    <span style="color:#FF808B;">-${eliminatedThisRound} OUT</span>
                    <span>·</span>
                    <span style="color:#FFE066;">~${perSurvivor} ★ EACH</span>
                  </div>
                  <div class="intermission-bar" style="width:100%;">
                    <div class="intermission-bar-fill" style="width:${survivorPct}%;"></div>
                  </div>
                </div>
                ${
                  nextSpec
                    ? `<div class="elim-next-banner">
                         <span>NEXT UP:</span>
                         <span style="color:#FFE066;">R${nextSpec.round} · ${nextSpec.name.toUpperCase()}</span>
                       </div>`
                    : ''
                }
              </section>

              <!-- Stepped 16-bit Player Report Card -->
              <section class="pixel-panel ${cardClass} elim-report-panel">
                <div class="elim-report-head">
                  ${headlineIcon}
                  <h1 class="result-title result-title--${
                    res.isChampion ? 'champion' : res.survived ? 'survived' : 'eliminated'
                  }" data-testid="result-headline" style="margin:0;">
                    ${headline}
                  </h1>
                </div>

                <div class="elim-avatar-row">
                  <div class="pixel-avatar-frame ${frameClass}" style="width:108px;height:108px;flex-shrink:0;">
                    <canvas id="resultAvatar" class="pixelated" width="96" height="96"></canvas>
                    <div class="pixel-pedestal" aria-hidden="true"></div>
                  </div>
                  <div class="elim-meta-col">
                    ${renderBannerBar(Inventory.getEquippedBanner(), GameState.playerName, GameState.character.number, { compact: true })}
                    <div class="mono" style="font-size:10px;font-weight:700;color:#CBD5E1;">
                      ${res.roundName.toUpperCase()}
                    </div>
                    <div class="mono" style="font-size:10px;font-weight:700;color:#FFE066;">
                      TIME: ${Number(res.survivedSeconds || 0).toFixed(1)}S
                    </div>
                  </div>
                </div>

                <div class="stat-grid-2" style="width:100%;">
                  <div class="stat-cell">
                    <span class="stat-cell-label">RANK</span>
                    <span class="stat-cell-val" style="color:var(--accent-gold);">
                      #${res.rank}/${res.totalPlayers}
                    </span>
                  </div>
                  <div class="stat-cell">
                    <span class="stat-cell-label">STATUS</span>
                    <span class="stat-cell-val" style="font-size:9px;color:${
                      res.survived ? 'var(--accent-green)' : 'var(--accent-pink)'
                    };">
                      ${res.survived ? 'QUALIFIED' : (res.killedBy || 'OUT').toUpperCase()}
                    </span>
                  </div>
                  <div class="stat-cell">
                    <span class="stat-cell-label">XP EARNED</span>
                    <span class="stat-cell-val" style="color:#5AF0AE;">
                      +${res.xpEarned}${bonusXp > 0 ? `<small style="display:block;font-size:8px;color:#FFE066;">(+${bonusXp} SHAPE)</small>` : ''}
                    </span>
                  </div>
                  <div class="stat-cell">
                    <span class="stat-cell-label">$CLICK EARNED</span>
                    <span class="stat-cell-val" style="color:var(--accent-cyan);display:inline-flex;align-items:center;justify-content:center;gap:3px;">
                      ${renderPixelIcon('coin', '#00E5FF', 12)}<span>+${clickEarned}</span>
                    </span>
                  </div>
                </div>

                <div class="elim-cta-stack">
                  <button
                    type="button"
                    class="px-btn px-btn--green px-btn--full"
                    id="btnResultContinue"
                    data-testid="result-continue-btn"
                  >
                    ${renderPixelIcon('play', '#FFFFFF', 16)}
                    <span>${hasNextRound ? `NEXT ROUND (${nextSpec.round}: ${nextSpec.name.toUpperCase()})` : 'CONTINUE'}</span>
                  </button>
                  <button
                    type="button"
                    class="px-btn px-btn--gold px-btn--full"
                    id="btnShareResult"
                    data-testid="result-share-btn"
                  >
                    ${renderPixelIcon('camera', '#0B0E14', 16)}
                    <span>SHARE ${variant === 'champion' ? 'CHAMP' : variant === 'victory' ? 'WIN' : 'DEATH'} CARD</span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      `;

      const av = container.querySelector('#resultAvatar');
      if (av) {
        const emId = res.survived
          ? Inventory.getEquippedId('emote_victory') || 'emote_vic_fist'
          : Inventory.getEquippedId('emote_elimination') || 'emote_elim_fall';
        const em = getEmoteById(emId);
        stopEmote = startEmotePreviewLoop(av, () => GameState.character, em, {
          scale: 5,
          showNumber: true,
          glowColor: () => Inventory.getPrimarySetGlowColor(),
        });
      }

      const piggyCanvas = container.querySelector('#piggyBankCanvas');
      const liveSurvEl = container.querySelector('#piggySurvivorCount');
      let lastDisp = -1;
      if (piggyCanvas) {
        stopPiggy = startPiggyBankAnimation(piggyCanvas, {
          startTotal,
          survivorsLeft,
          totalPrizePool,
          isChampion: variant === 'champion',
          onTick(val) {
            if (liveSurvEl && val !== lastDisp) {
              lastDisp = val;
              liveSurvEl.textContent = String(val);
            }
          },
        });
      }

      container.querySelector('#btnShareResult').onclick = () => {
        openShareCardModal({
          variant,
          character: GameState.character,
          playerName: GameState.playerName,
          round: res.round,
          roundName: res.roundName,
          rank: res.rank,
          totalPlayers: res.totalPlayers,
          survivedSeconds: res.survivedSeconds,
          killedBy: res.killedBy || 'Red Light',
          xpEarned: res.xpEarned,
          tokensEarned: res.tokensEarned,
        });
      };

      container.querySelector('#btnResultContinue').onclick = () => {
        if (hasNextRound) {
          GameState.advanceToNextSeasonRound();
          nav.go('lobby');
        } else {
          GameState.season.active = false;
          nav.go('home');
        }
      };
    },
    unmount() {
      if (stopEmote) {
        stopEmote();
        stopEmote = null;
      }
      if (stopPiggy) {
        stopPiggy();
        stopPiggy = null;
      }
    },
  };
}
