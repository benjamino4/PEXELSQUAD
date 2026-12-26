/**
 * TournamentTiers.js — Pure helpers for exact 8-tier Stars hosting rules,
 * projected pool accounting (10% treasury / 90% winners / 0% host commission),
 * Top 1/3/5/10/Custom distributions, [BEST RATIO] gift-aligned optimizer,
 * and automatic Telegram Gift tier stacking (15/25/50/100/150/250/500 Stars).
 */

import {
  GIFT_TIERS,
  PRIZE_SPLITS,
  TOURNAMENT_GAMES,
  TOURNAMENT_TIERS,
  TREASURY_RATE,
} from '../config/tournamentConstants.js';

export function getTierConfig(tierId) {
  return TOURNAMENT_TIERS[tierId] || TOURNAMENT_TIERS.T2_10;
}

export function clampTierMaxPlayers(tierId, requestedMax) {
  const tier = getTierConfig(tierId);
  const num = Number(requestedMax);
  if (!Number.isFinite(num)) return tier.defaultMaxPlayers;
  return Math.max(tier.minCap, Math.min(tier.maxCap, Math.round(num)));
}

export function getAllowedGamesForTier(tierId) {
  const tier = getTierConfig(tierId);
  return tier.allowedGameIds
    .map((id) => TOURNAMENT_GAMES[id])
    .filter(Boolean);
}

/**
 * Total projected or actual prize pool in Stars:
 * projectedPool = entryFeeStars * expectedPlayers + hostFundedStars
 */
export function computeTournamentPool(entryFeeStars, expectedPlayers, hostFundedStars = 0) {
  const safeFee = Math.max(0, Math.floor(Number(entryFeeStars) || 0));
  const safeCount = Math.max(0, Math.floor(Number(expectedPlayers) || 0));
  const safeFunding = Math.max(0, Math.floor(Number(hostFundedStars) || 0));
  return safeFee * safeCount + safeFunding;
}

/**
 * Pool accounting:
 *   Total Pool = entryFeesStars + hostFundedStars
 *   Treasury   = 10% (kept in bot balance)
 *   Winners    = 90% via Telegram Gifts
 *   Host Comm  = 0
 */
export function computePoolAccounting(totalPool) {
  const safeTotal = Math.max(0, Math.floor(Number(totalPool) || 0));
  const treasury = Math.floor(safeTotal * TREASURY_RATE);
  const winnersTotal = safeTotal - treasury;
  return {
    totalPool: safeTotal,
    treasury,
    winnersTotal,
    hostCommission: 0,
  };
}

/**
 * Greedy Telegram Gift stacker using exact gift tiers:
 * [500, 250, 150, 100, 50, 25, 15]
 */
export function computeGiftStack(winnerShareStars) {
  let remaining = Math.max(0, Math.floor(Number(winnerShareStars) || 0));
  const gifts = [];
  const sortedTiers = [...GIFT_TIERS].sort((a, b) => b - a);
  const smallestGift = sortedTiers[sortedTiers.length - 1] || 15;

  while (remaining >= smallestGift) {
    const pick = sortedTiers.find((price) => price <= remaining);
    if (!pick) break;
    gifts.push(pick);
    remaining -= pick;
  }

  // Group counts for UI rendering
  const countMap = new Map();
  for (const p of gifts) {
    countMap.set(p, (countMap.get(p) || 0) + 1);
  }
  const grouped = Array.from(countMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([price, count]) => ({ price, count }));

  return {
    gifts,
    grouped,
    giftTotal: gifts.reduce((a, b) => a + b, 0),
    leftover: remaining,
    summaryText: gifts.length ? `${gifts.join('+')} gifts` : '0 gifts',
  };
}

export function ordinalRank(rank) {
  const r = Math.floor(Number(rank) || 1);
  if (r % 100 >= 11 && r % 100 <= 13) return `${r}th`;
  if (r % 10 === 1) return `${r}st`;
  if (r % 10 === 2) return `${r}nd`;
  if (r % 10 === 3) return `${r}rd`;
  return `${r}th`;
}

export function formatGiftPreview(rank, shareStars) {
  const stack = computeGiftStack(shareStars);
  return `${ordinalRank(rank)}: ${shareStars} Stars -> ${stack.summaryText} (${stack.leftover} leftover)`;
}

export function normalizeCustomPcts(customPcts) {
  if (!Array.isArray(customPcts) || customPcts.length === 0) {
    return [50, 30, 20];
  }
  return customPcts.map((v) => Math.max(0, Math.round(Number(v) || 0)));
}

export function validateCustomPcts(customPcts) {
  const clean = normalizeCustomPcts(customPcts);
  const sum = clean.reduce((a, b) => a + b, 0);
  return {
    valid: clean.length >= 1 && clean.length <= 10 && sum === 100,
    sum,
    pcts: clean,
  };
}

/**
 * Compute prize breakdown across the winnersTotal (90% of totalPool).
 */
export function computePrizeBreakdown(winnersPool, splitId = 'top3', customPcts = null) {
  const safePool = Math.max(0, Math.floor(Number(winnersPool) || 0));
  let weights;

  if (splitId === 'custom' && Array.isArray(customPcts) && customPcts.length > 0) {
    const clean = normalizeCustomPcts(customPcts);
    const sum = clean.reduce((a, b) => a + b, 0) || 100;
    weights = clean.map((p) => p / sum);
  } else {
    const split = PRIZE_SPLITS[splitId] || PRIZE_SPLITS.top3;
    weights = split.weights;
  }

  let allocated = 0;
  return weights.map((weight, idx) => {
    const isLast = idx === weights.length - 1;
    const rawShare = isLast ? Math.max(0, safePool - allocated) : Math.floor(safePool * weight);
    allocated += rawShare;
    const stack = computeGiftStack(rawShare);
    return {
      rank: idx + 1,
      sharePct: Math.round(weight * 100),
      prize: rawShare,
      gifts: stack.gifts,
      groupedGifts: stack.grouped,
      giftTotal: stack.giftTotal,
      leftover: stack.leftover,
      previewText: formatGiftPreview(idx + 1, rawShare),
    };
  });
}

/**
 * [BEST RATIO] optimizer:
 * Adjusts winner % shares for the given rankCount so each winner's Stars share
 * aligns as closely as possible to Telegram Gift tiers (15/25/50/100/150/250/500),
 * minimizing total leftover Stars while preserving descending order.
 */
export function computeBestRatioSplit(winnersPool, rankCount = 3) {
  const pool = Math.max(0, Math.floor(Number(winnersPool) || 0));
  const count = Math.max(1, Math.min(10, Math.floor(Number(rankCount) || 3)));

  if (count === 1 || pool < 15) {
    const pcts = count === 1 ? [100] : Array.from({ length: count }, (_, i) => (i === 0 ? 100 : 0));
    return { pcts, totalLeftover: computeGiftStack(pool).leftover };
  }

  // Build baseline descending weights
  let baseWeights;
  if (count === 3) baseWeights = [0.5, 0.3, 0.2];
  else if (count === 5) baseWeights = [0.35, 0.25, 0.15, 0.15, 0.1];
  else {
    const totalW = (count * (count + 1)) / 2;
    baseWeights = Array.from({ length: count }, (_, i) => (count - i) / totalW);
  }

  // Snap each winner's target to nearest multiple of 5 or 15 gift value below target
  const targets = baseWeights.map((w) => Math.floor(pool * w));
  const snapped = targets.map((t) => {
    if (t >= 50) return Math.floor(t / 25) * 25;
    if (t >= 15) return Math.floor(t / 15) * 15;
    return 0;
  });

  // Redistribute remainder to highest ranks in +25 / +15 gift chunks
  let used = snapped.reduce((a, b) => a + b, 0);
  let rem = pool - used;
  const steps = [50, 25, 15];
  for (const step of steps) {
    let idx = 0;
    while (rem >= step && idx < count * 4) {
      snapped[idx % count] += step;
      rem -= step;
      idx += 1;
    }
  }
  if (rem > 0) snapped[0] += rem;

  // Keep descending order
  snapped.sort((a, b) => b - a);

  // Convert snapped amounts to integer percentages summing to exactly 100
  const rawPcts = snapped.map((v) => Math.floor((v / pool) * 100));
  let pctSum = rawPcts.reduce((a, b) => a + b, 0);
  let i = 0;
  while (pctSum < 100) {
    rawPcts[i % count] += 1;
    pctSum += 1;
    i += 1;
  }

  const breakdown = computePrizeBreakdown(pool, 'custom', rawPcts);
  const totalLeftover = breakdown.reduce((sum, b) => sum + b.leftover, 0);
  return { pcts: rawPcts, totalLeftover, breakdown };
}

export function buildArenaRoundSpec(gameVariantId, roundIndex, totalRounds) {
  const game = TOURNAMENT_GAMES[gameVariantId] || TOURNAMENT_GAMES.red_light_classic;
  return {
    round: roundIndex + 1,
    totalRounds,
    gameId: game.moduleId,
    variantId: game.id,
    name: game.name,
    subtitle: `Match ${roundIndex + 1}/${totalRounds} · ${game.shortName}`,
    durationSec: game.durationSec,
    speedMultiplier: game.speedMultiplier || 1.0,
    doubleDoll: Boolean(game.doubleDoll),
    rhythmCueMinMs: game.rhythmCueMinMs || 300,
    rhythmCueMaxMs: game.rhythmCueMaxMs || 700,
    rhythmWindowMs: game.rhythmWindowMs || 600,
    rhythmQualifyCap: game.rhythmQualifyCap || 50,
  };
}
