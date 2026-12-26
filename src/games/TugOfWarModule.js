/**
 * TugOfWarModule.js — MEDIUM-tier (100–300 players) Tug of War minigame module
 * implementing the GameRegistry interface.
 *
 * Match Structure (all values read from AdminRules / AdminTunables):
 *   - Equal teams: random shuffle or auto_balanced; odd player gets a balanced mock bot
 *   - 5 Pull Cycles (default):
 *       1) PULL   (15s): synchronized countdown, personal rotating-needle gauge,
 *                        team scores HIDDEN until window closes
 *       2) CALC   (1.5s): reveal RAW SUM scores, show "DRAG!" banner, compute pullDistance
 *       3) DRAG   (2.0s): chunky pixel rope shift, winners lean back pulling,
 *                        losers lean forward flailing + foot dust
 *       4) RESET  (1.0s): snap back to formation for next cycle
 *   - Early win if rope crosses opponent win line at earlyWinTravelPct (default 90%)
 *   - Finale: dramatic slow drag past win line, losing team eliminated + confetti
 */

import { PLAYER_SIZE } from '../config/constants.js';
import { DEFAULT_CHARACTER } from '../config/palette.js';
import { getTugOfWarRules } from '../admin/AdminRules.js';
import {
  getScaledCharacterSprite,
  getScaledFallSprite,
  getScaledIdleSprite,
  randomizeCharacter,
  validateCharacterConfig,
} from '../engine/CharacterEngine.js';
import { createTugOfWarGauge } from './TugOfWarGauge.js';

const ROPE_HALF_TRAVEL = 320; // world px from center to either win line
const TEAM_SPACING_X = 28; // crisp single-line spacing along the straight rope
const LINE_STAGGER_Y = 2; // subtle 1-2px vertical stagger to avoid full overlap

// Pre-baked on-body poses for Tug of War actions (reuses CharacterEngine sprite cache)
const TOW_PULL_POSES = [
  { torsoDx: -1, headDx: -1, leftArm: 'fwd', rightArm: 'fwd', legs: 'walk_l' },
  { torsoDx: -1, headDx: -1, torsoDy: 1, headDy: 1, leftArm: 'out', rightArm: 'fwd', legs: 'wide' },
];
const TOW_DRAG_POSES = [
  { torsoDx: 1, headDx: 1, leftArm: 'up', rightArm: 'fwd', legs: 'walk_r' },
  { torsoDx: 1, headDx: 1, torsoDy: 1, headDy: 1, leftArm: 'out', rightArm: 'up', legs: 'wide' },
];
const TOW_VICTORY_POSES = [
  { leftArm: 'up', rightArm: 'up', legs: 'stand', torsoDy: -1, headDy: -1, prop: 'spark_hands', propPhase: 0 },
  { leftArm: 'up', rightArm: 'up', legs: 'wide', torsoDy: 0, headDy: 0, prop: 'spark_hands', propPhase: 1 },
];

export function splitPlayersIntoTeams(players, mode = 'random', rng = Math.random) {
  const arr = players.slice();
  if (mode === 'random') {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  } else {
    // auto_balanced: deterministic alternating by number/id so skill/size balances
    arr.sort((a, b) => (a.isLocal ? -1 : b.isLocal ? 1 : (a.config?.number || 0) - (b.config?.number || 0)));
  }

  const teamA = [];
  const teamB = [];
  for (let i = 0; i < arr.length; i++) {
    if (i % 2 === 0) teamA.push(arr[i]);
    else teamB.push(arr[i]);
  }

  // Ensure odd player count gets 1 mock bot added to the smaller team so teams are EQUAL
  let addedBot = null;
  if (teamA.length !== teamB.length) {
    const smaller = teamA.length < teamB.length ? teamA : teamB;
    const targetTeam = teamA.length < teamB.length ? 'A' : 'B';
    addedBot = {
      id: `tow_balance_bot_${targetTeam}`,
      name: 'Balance Bot',
      isLocal: false,
      isMockBalanceBot: true,
      alive: true,
      x: 1200,
      y: 1200,
      facing: targetTeam === 'A' ? 'right' : 'left',
      velSpeed: 0,
      walkFrame: 0,
      bobOffset: 0,
      deathTime: 0,
      animSeed: Math.floor(rng() * 5000),
      config: validateCharacterConfig(randomizeCharacter(rng)),
    };
    smaller.push(addedBot);
  }

  return { teamA, teamB, addedBot };
}

export function createTugOfWarModule() {
  let ctxArena = null;
  let players = [];
  let teamA = []; // Left side (Green by default)
  let teamB = []; // Right side (Pink by default)
  let localPlayer = null;
  let localTeam = 'A';
  let rules = null;
  let gauge = null;
  let rng = Math.random;

  let centerX = 1200;
  let centerY = 1200;
  let teamAColor = '#00B86B';
  let teamBColor = '#FF2D7A';
  let teamAName = 'TEAM GREEN';
  let teamBName = 'TEAM PINK';

  // Phase machine: 'PULL' | 'CALC' | 'DRAG' | 'RESET' | 'FINALE' | 'DONE'
  let phase = 'PULL';
  let cycle = 1;
  let phaseTimerSec = 15;
  let phaseDurationSec = 15;
  let elapsedSimTime = 0;
  let totalMatchSec = 0;
  let aiAccum = 0;

  // Rope physics
  let ropeOffset = 0; // negative = Team A winning (left), positive = Team B winning (right)
  let dragStartOffset = 0;
  let dragTargetOffset = 0;
  let lastPullDelta = 0;
  let winningTeam = null; // 'A' | 'B' | 'DRAW'
  let earlyWinTriggered = false;

  // Scores (RAW SUMS)
  let teamAScore = 0;
  let teamBScore = 0;
  let lastRevealA = 0;
  let lastRevealB = 0;
  let localCycleScore = 0;
  let localTotalScore = 0;
  let localLastTap = null;

  // Personal fall / rate limiting
  let fallRemainingMs = 0;
  let tapTimestamps = [];
  let feedbackFlash = null;
  let tapEvent = null;
  let tapSeq = 0;
  let roundResult = null;
  let aliveCount = 0;
  let lastBannerPhase = '';

  // Single-line formation: Team Green LEFT of knot, Team Pink RIGHT of knot
  const assignFormation = (offsetPx = 0) => {
    const placeSide = (list, sideSign) => {
      // Keep local player near the front/visible stretch of their line
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const staggerY = (i % 2 === 0 ? -1 : 1) * LINE_STAGGER_Y;
        const targetX = Math.round(centerX + offsetPx + sideSign * (52 + i * TEAM_SPACING_X));
        const targetY = Math.round(centerY + staggerY);
        p.x = targetX;
        p.y = targetY;
        p.facing = sideSign < 0 ? 'right' : 'left';
        p.towTeam = sideSign < 0 ? 'A' : 'B';
      }
    };
    placeSide(teamA, -1);
    placeSide(teamB, 1);
  };

  const resolveColors = (r) => {
    if (r.teamColors === 'custom') {
      teamAColor = r.customTeamAColor || '#00E5FF';
      teamBColor = r.customTeamBColor || '#FFB800';
      teamAName = 'TEAM ALPHA';
      teamBName = 'TEAM OMEGA';
    } else {
      teamAColor = '#00B86B';
      teamBColor = '#FF2D7A';
      teamAName = 'TEAM GREEN';
      teamBName = 'TEAM PINK';
    }
  };

  const checkEarlyWin = () => {
    const thresholdPx = ROPE_HALF_TRAVEL * (rules.earlyWinTravelPct / 100);
    if (ropeOffset <= -thresholdPx) {
      winningTeam = 'A';
      earlyWinTriggered = true;
      return true;
    }
    if (ropeOffset >= thresholdPx) {
      winningTeam = 'B';
      earlyWinTriggered = true;
      return true;
    }
    return false;
  };

  const finalizeLosers = () => {
    if (!winningTeam || winningTeam === 'DRAW') {
      winningTeam = ropeOffset <= 0 ? 'A' : 'B';
    }
    const winners = winningTeam === 'A' ? teamA : teamB;
    const losers = winningTeam === 'A' ? teamB : teamA;

    let elimCount = losers.length;
    if (rules.eliminateRule === 'bottom_x_pct') {
      elimCount = Math.max(1, Math.round(losers.length * ((rules.eliminateBottomPct || 50) / 100)));
    }

    for (let i = 0; i < losers.length; i++) {
      const p = losers[i];
      if (i < elimCount) {
        p.alive = false;
        p.deathTime = elapsedSimTime;
        if (ctxArena?.particles && (!ctxArena.qualityMode || ctxArena.qualityMode !== 'LOW' || p.isLocal)) {
          ctxArena.particles.spawnConfettiBurst(
            p.x + PLAYER_SIZE / 2,
            p.y + PLAYER_SIZE / 2,
            winningTeam === 'A' ? teamBColor : teamAColor,
            rng,
            p.isLocal ? 18 : 6
          );
        }
      }
    }

    for (let i = 0; i < winners.length; i++) {
      const p = winners[i];
      p.survived = true;
      if (p.isLocal && ctxArena?.particles) {
        ctxArena.particles.spawnConfettiBurst(
          p.x + PLAYER_SIZE / 2,
          p.y + PLAYER_SIZE / 2,
          winningTeam === 'A' ? teamAColor : teamBColor,
          rng,
          20
        );
      }
    }

    aliveCount = players.filter((p) => p.alive).length;
    const localSurvived = Boolean(localPlayer?.alive);
    const localRank = localSurvived ? Math.max(1, Math.ceil(winners.length / 2)) : aliveCount + 1;

    roundResult = {
      ended: true,
      survived: localSurvived,
      outcome: localSurvived ? 'survived' : 'dead',
      rank: localRank,
      totalPlayers: players.length,
      survivorsCount: aliveCount,
      survivedSeconds: totalMatchSec,
      killedBy: localSurvived ? null : `${winningTeam === 'A' ? teamAName : teamBName} (Tug of War)`,
      winningTeam,
      winningTeamName: winningTeam === 'A' ? teamAName : teamBName,
      earlyWin: earlyWinTriggered,
      localTeam,
      localTotalScore,
    };
  };

  const enterPhase = (nextPhase) => {
    phase = nextPhase;
    if (nextPhase === 'PULL') {
      phaseDurationSec = rules.pullWindowSec;
      phaseTimerSec = rules.pullWindowSec;
      teamAScore = 0;
      teamBScore = 0;
      localCycleScore = 0;
      fallRemainingMs = 0;
      tapTimestamps = [];
    } else if (nextPhase === 'CALC') {
      phaseDurationSec = rules.calcSec;
      phaseTimerSec = rules.calcSec;
      lastRevealA = teamAScore;
      lastRevealB = teamBScore;
      // RAW SUM difference * pullScale (positive moves right toward B, negative left toward A)
      const diff = teamBScore - teamAScore;
      lastPullDelta = Math.max(-180, Math.min(180, Math.round(diff * rules.pullScale * 0.25)));
      dragStartOffset = ropeOffset;
      dragTargetOffset = Math.max(-ROPE_HALF_TRAVEL, Math.min(ROPE_HALF_TRAVEL, ropeOffset + lastPullDelta));
    } else if (nextPhase === 'DRAG') {
      phaseDurationSec = rules.dragAnimSec;
      phaseTimerSec = rules.dragAnimSec;
    } else if (nextPhase === 'RESET') {
      phaseDurationSec = rules.resetSec;
      phaseTimerSec = rules.resetSec;
    } else if (nextPhase === 'FINALE') {
      phaseDurationSec = 2.6;
      phaseTimerSec = 2.6;
      dragStartOffset = ropeOffset;
      if (!winningTeam) winningTeam = ropeOffset <= 0 ? 'A' : 'B';
      dragTargetOffset = winningTeam === 'A' ? -ROPE_HALF_TRAVEL : ROPE_HALF_TRAVEL;
    } else if (nextPhase === 'DONE') {
      phaseDurationSec = 0;
      phaseTimerSec = 0;
      finalizeLosers();
    }
  };

  const handleLocalPullTap = () => {
    if (phase !== 'PULL' || !localPlayer?.alive) return { ok: false, reason: 'inactive' };
    if (fallRemainingMs > 0) return { ok: false, reason: 'fallen' };

    const nowMs = Date.now();
    // Enforce maxTapsPerSec rate limit (default 6/s) using wall clock for instant multi-touch accuracy
    tapTimestamps = tapTimestamps.filter((ts) => nowMs - ts < 1000);
    if (tapTimestamps.length >= rules.maxTapsPerSec) {
      return { ok: false, reason: 'rate_limited' };
    }
    tapTimestamps.push(nowMs);

    const res = gauge.evaluateTap();
    localLastTap = res;
    tapSeq += 1;
    tapEvent = { seq: tapSeq, zone: res.zone, points: res.points, isMiss: res.isMiss };

    if (res.isMiss) {
      // RED miss -> 0 points + FALL animation stun (NO mid-match elimination!)
      fallRemainingMs = rules.fallDownMs;
      feedbackFlash = 'red';
    } else {
      feedbackFlash = res.zone === 'yellow' ? 'yellow' : 'green';
      localCycleScore += res.points;
      localTotalScore += res.points;
      if (localTeam === 'A') teamAScore += res.points;
      else teamBScore += res.points;

      if (ctxArena?.particles) {
        ctxArena.particles.spawnTrailSpark(
          localPlayer.x + PLAYER_SIZE / 2,
          localPlayer.y + PLAYER_SIZE - 4,
          res.zone === 'gold' ? '#FFD700' : res.zone === 'green' ? '#00B86B' : '#FFB800',
          rng
        );
      }
    }
    return { ok: true, ...res, seq: tapSeq };
  };

  return {
    init(arena, crowd) {
      ctxArena = arena;
      rng = arena?.rng || Math.random;
      rules = getTugOfWarRules();
      resolveColors(rules);

      centerX = Math.round((arena?.tunables?.worldSize || 2400) / 2);
      centerY = Math.round((arena?.tunables?.worldSize || 2400) / 2);

      // Copy crowd & ensure balanced equal teams (insert mock bot if odd)
      const split = splitPlayersIntoTeams(crowd.players, rules.teamSplit, rng);
      teamA = split.teamA;
      teamB = split.teamB;
      players = split.addedBot ? [...crowd.players, split.addedBot] : crowd.players;
      localPlayer = crowd.localPlayer;
      localTeam = teamA.includes(localPlayer) ? 'A' : 'B';
      aliveCount = players.length;

      for (const p of players) {
        p.alive = true;
        p.survived = false;
        p.velSpeed = 0;
        p.bobOffset = 0;
        p.deathTime = 0;
      }

      ropeOffset = 0;
      dragStartOffset = 0;
      dragTargetOffset = 0;
      lastPullDelta = 0;
      winningTeam = null;
      earlyWinTriggered = false;
      cycle = 1;
      teamAScore = 0;
      teamBScore = 0;
      lastRevealA = 0;
      lastRevealB = 0;
      localCycleScore = 0;
      localTotalScore = 0;
      localLastTap = null;
      fallRemainingMs = 0;
      tapTimestamps = [];
      feedbackFlash = null;
      tapEvent = null;
      roundResult = null;
      elapsedSimTime = 0;
      totalMatchSec = 0;
      aiAccum = 0;

      gauge = createTugOfWarGauge(rules, rng);
      // Place local player in slot 0..4 near the knot for crisp framing
      const myTeam = localTeam === 'A' ? teamA : teamB;
      const myIdx = myTeam.indexOf(localPlayer);
      if (myIdx > 2) {
        myTeam.splice(myIdx, 1);
        myTeam.splice(2, 0, localPlayer);
      }
      assignFormation(0);
      enterPhase('PULL');

      if (arena?.camera && localPlayer) {
        arena.camera.x = localPlayer.x + PLAYER_SIZE / 2;
        arena.camera.y = centerY;
      }
    },

    update(dt, input = {}) {
      elapsedSimTime += dt;
      totalMatchSec += dt;

      if (phase === 'DONE') return;

      // Update personal gauge during PULL window
      if (phase === 'PULL') {
        gauge.update(dt);
        if (fallRemainingMs > 0) {
          fallRemainingMs = Math.max(0, fallRemainingMs - dt * 1000);
        }
        if (input.pullTap) {
          handleLocalPullTap();
        }

        // 10Hz AI team pulling tick (adds realistic RAW SUM points for teammates & rivals)
        aiAccum += dt;
        if (aiAccum >= 0.1) {
          const tick = aiAccum;
          aiAccum = 0;
          const aiCountA = Math.max(1, teamA.length - (localTeam === 'A' ? 1 : 0));
          const aiCountB = Math.max(1, teamB.length - (localTeam === 'B' ? 1 : 0));
          // Sample expected taps per 100ms across teams (small variance keeps every match tense)
          const simRoll = (count) => {
            let sum = 0;
            // Average 1.5 taps/sec * ~1.35 expected pts per tap = ~0.20 pts per player per 0.1s
            const mean = count * 0.2 * (tick / 0.1);
            const variance = Math.max(1, mean * 0.45);
            sum = Math.max(0, Math.round(mean + (rng() - 0.5) * 2 * variance));
            return sum;
          };
          teamAScore += simRoll(aiCountA);
          teamBScore += simRoll(aiCountB);
        }
      } else if (phase === 'DRAG' || phase === 'FINALE') {
        const progress = phaseDurationSec > 0 ? Math.min(1, 1 - phaseTimerSec / phaseDurationSec) : 1;
        // Chunky pixel-stepped interpolation
        const stepped = Math.floor(progress * 12) / 12;
        ropeOffset = Math.round(dragStartOffset + (dragTargetOffset - dragStartOffset) * stepped);
        assignFormation(ropeOffset);

        // Occasional foot slide dust particles during drag
        if (ctxArena?.particles && rng() < 0.35) {
          const losingTeamList = (phase === 'FINALE' ? (winningTeam === 'A' ? teamB : teamA) : (dragTargetOffset < dragStartOffset ? teamB : teamA));
          const pick = losingTeamList[Math.floor(rng() * Math.min(8, losingTeamList.length))];
          if (pick) {
            ctxArena.particles.spawnTrailSpark(pick.x + PLAYER_SIZE / 2, pick.y + PLAYER_SIZE - 2, '#94A3B8', rng);
          }
        }
      }

      // Advance synchronized phase countdown
      phaseTimerSec -= dt;
      if (phaseTimerSec <= 0) {
        if (phase === 'PULL') {
          enterPhase('CALC');
        } else if (phase === 'CALC') {
          enterPhase('DRAG');
        } else if (phase === 'DRAG') {
          ropeOffset = dragTargetOffset;
          assignFormation(ropeOffset);
          if (checkEarlyWin()) {
            enterPhase('FINALE');
          } else if (cycle >= rules.pullCycles) {
            winningTeam = ropeOffset <= 0 ? 'A' : 'B';
            enterPhase('FINALE');
          } else {
            enterPhase('RESET');
          }
        } else if (phase === 'RESET') {
          cycle += 1;
          enterPhase('PULL');
        } else if (phase === 'FINALE') {
          enterPhase('DONE');
        }
      }
    },

    render(ctx, camera) {
      if (!ctx || !camera) return;
      const { camLeft, camTop, zoom } = camera;

      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(-camLeft, -camTop);

      // Center chasm / pit line
      ctx.fillStyle = '#07090F';
      ctx.fillRect(centerX - 10, centerY - 120, 20, 240);
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(centerX - 2, centerY - 120, 4, 240);

      // Team A (Green) & Team B (Pink) win lines at earlyWinTravelPct
      const winDist = Math.round(ROPE_HALF_TRAVEL * (rules.earlyWinTravelPct / 100));
      ctx.fillStyle = teamAColor;
      ctx.fillRect(centerX - winDist - 4, centerY - 120, 8, 240);
      ctx.fillStyle = teamBColor;
      ctx.fillRect(centerX + winDist - 4, centerY - 120, 8, 240);

      // Subtle tinted single-lane ground strips (NO boxes around characters)
      const laneHalfW = Math.max(ROPE_HALF_TRAVEL + 600, teamA.length * TEAM_SPACING_X + 120);
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = teamAColor;
      ctx.fillRect(centerX - laneHalfW, centerY - 40, laneHalfW - 10, 96);
      ctx.fillStyle = teamBColor;
      ctx.fillRect(centerX + 10, centerY - 40, laneHalfW - 10, 96);
      ctx.globalAlpha = 1;

      // Single continuous STRAIGHT horizontal pixel rope across the entire single-line formation
      const ropeY = centerY + 14;
      const ropeLeft = Math.round(centerX + ropeOffset - laneHalfW);
      const ropeRight = Math.round(centerX + ropeOffset + laneHalfW);
      ctx.fillStyle = '#000000';
      ctx.fillRect(ropeLeft - 2, ropeY - 4, ropeRight - ropeLeft + 4, 10);
      ctx.fillStyle = '#C8A165';
      ctx.fillRect(ropeLeft, ropeY - 2, ropeRight - ropeLeft, 6);
      // Rope braid ticks
      ctx.fillStyle = '#8F6A34';
      for (let rx = ropeLeft; rx < ropeRight; rx += 16) {
        ctx.fillRect(rx, ropeY - 2, 4, 6);
      }

      // Bright gold/white center knot (4px core with dark outline)
      const knotX = Math.round(centerX + ropeOffset);
      ctx.fillStyle = '#000000';
      ctx.fillRect(knotX - 6, ropeY - 10, 12, 20);
      ctx.fillStyle = '#FFD700';
      ctx.fillRect(knotX - 4, ropeY - 8, 8, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(knotX - 2, ropeY - 4, 4, 8);

      // Subtle team win-line flag pips
      ctx.fillStyle = teamAColor;
      ctx.fillRect(centerX - winDist - 8, centerY - 124, 16, 8);
      ctx.fillStyle = teamBColor;
      ctx.fillRect(centerX + winDist - 8, centerY - 124, 16, 8);

      ctx.restore();
    },

    /**
     * Draw a Tug-of-War-specific pose for a player directly in ArenaScreen Pass B.
     * Pre-baked 16x16 sprites via CharacterEngine — zero per-frame fillRect for bodies.
     */
    getPlayerSprite(p, nowMs, drawSize) {
      const team = p.towTeam || 'A';
      const isDragging = phase === 'DRAG' || phase === 'FINALE';
      const sideWinning = phase === 'FINALE'
        ? winningTeam === team
        : (dragTargetOffset < dragStartOffset && team === 'A') ||
          (dragTargetOffset > dragStartOffset && team === 'B');

      if (!p.alive) {
        const age = Math.max(0, elapsedSimTime - (p.deathTime || 0));
        const stage = age < 0.14 ? 1 : age < 0.28 ? 2 : 3;
        return getScaledFallSprite(p.config, p.facing, stage, drawSize);
      }

      // Local player fall stun animation on miss tap
      if (p.isLocal && fallRemainingMs > 0) {
        const total = Math.max(1, rules.fallDownMs);
        const pct = 1 - fallRemainingMs / total;
        const stage = pct < 0.18 ? 1 : pct < 0.78 ? 2 : 1;
        return getScaledFallSprite(p.config, p.facing, stage, drawSize);
      }

      if (phase === 'FINALE' && winningTeam === team) {
        const vPose = TOW_VICTORY_POSES[Math.floor(nowMs / 240) % 2];
        return getScaledCharacterSprite(p.config, 'down', drawSize, vPose, false);
      }

      if (isDragging) {
        const frameIdx = Math.floor(nowMs / 180) % 2;
        const pose = sideWinning ? TOW_PULL_POSES[frameIdx] : TOW_DRAG_POSES[frameIdx];
        return getScaledCharacterSprite(p.config, p.facing, drawSize, pose, false);
      }

      if (phase === 'PULL') {
        const strain = Math.floor((nowMs + (p.animSeed || 0)) / 360) % 2;
        return getScaledCharacterSprite(p.config, p.facing, drawSize, TOW_PULL_POSES[strain], false);
      }

      const idleFrame = Math.floor((nowMs + (p.animSeed || 0)) / 520) % 2;
      return getScaledIdleSprite(p.config, p.facing, idleFrame, false, drawSize);
    },

    validateMove(prev, next) {
      return { valid: true, x: prev.x, y: prev.y };
    },

    getPlayerStatus(player) {
      if (!player.alive) return 'eliminated';
      if (player.isLocal && fallRemainingMs > 0) return 'fallen';
      if (phase === 'FINALE' && winningTeam === player.towTeam) return 'victory';
      return phase === 'DRAG' ? 'dragging' : 'pulling';
    },

    getBannerState() {
      if (phase === 'CALC') return { phase: 'transition', text: 'DRAG!' };
      if (phase === 'DRAG') {
        const who = dragTargetOffset < dragStartOffset ? teamAName : dragTargetOffset > dragStartOffset ? teamBName : 'TIE';
        return { phase: dragTargetOffset < dragStartOffset ? 'green' : 'red', text: `DRAG! ${who} PULLS!` };
      }
      if (phase === 'RESET') return { phase: 'transition', text: 'RESET FORMATION' };
      if (phase === 'FINALE') {
        const winName = winningTeam === 'A' ? teamAName : teamBName;
        return { phase: winningTeam === 'A' ? 'green' : 'red', text: `${winName} WINS!` };
      }
      if (localPlayer?.isLocal && fallRemainingMs > 0) {
        return { phase: 'red', text: 'SLIPPED! RECOVERING' };
      }
      return { phase: localTeam === 'A' ? 'green' : 'red', text: `TAP PULL ON GREEN/GOLD!` };
    },

    getMetrics() {
      return {
        aliveCount,
        elapsedSimTime,
        roundTimeRemaining: Math.max(0, phaseTimerSec),
      };
    },

    getTugOfWarState() {
      const winDist = ROPE_HALF_TRAVEL * (rules.earlyWinTravelPct / 100);
      const ropeNormPct = Math.max(-100, Math.min(100, Math.round((ropeOffset / Math.max(1, winDist)) * 100)));
      const hideScores = phase === 'PULL';
      return {
        phase,
        cycle,
        totalCycles: rules.pullCycles,
        phaseTimerSec: Math.max(0, phaseTimerSec),
        phaseDurationSec,
        localTeam,
        teamAName,
        teamBName,
        teamAColor,
        teamBColor,
        teamACount: teamA.length,
        teamBCount: teamB.length,
        ropeOffset,
        ropeNormPct,
        scoresHidden: hideScores,
        teamAScore: hideScores ? null : lastRevealA,
        teamBScore: hideScores ? null : lastRevealB,
        localCycleScore,
        localTotalScore,
        localFallen: fallRemainingMs > 0,
        fallProgress: fallRemainingMs > 0 ? Math.min(1, fallRemainingMs / Math.max(1, rules.fallDownMs)) : 0,
        lastTap: localLastTap,
        spectatorsCheer: rules.spectatorsCheer,
        earlyWin: earlyWinTriggered,
        winningTeam,
      };
    },

    renderGauge(ctx, width, height) {
      if (!gauge) return;
      gauge.render(ctx, width, height, {
        disabled: phase !== 'PULL' || fallRemainingMs > 0 || !localPlayer?.alive,
        fallProgress: fallRemainingMs > 0 ? fallRemainingMs / Math.max(1, rules.fallDownMs) : 0,
      });
    },

    consumeFeedbackFlash() {
      const f = feedbackFlash;
      feedbackFlash = null;
      return f;
    },

    consumeTapEvent() {
      const ev = tapEvent;
      tapEvent = null;
      return ev;
    },

    triggerPullTap() {
      return handleLocalPullTap();
    },

    getRoundResult() {
      return roundResult;
    },

    cleanup() {
      ctxArena = null;
      players = [];
      teamA = [];
      teamB = [];
      localPlayer = null;
      gauge = null;
      roundResult = null;
      tapTimestamps = [];
    },
  };
}
