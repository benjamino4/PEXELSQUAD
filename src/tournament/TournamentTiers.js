/**
 * TournamentTiers.js — Pure helpers for tier constraints, player caps,
 * prize pool estimates, and payout breakdown calculations.
 */

import { PRIZE_SPLITS, TOURNAMENT_GAMES, TOURNAMENT_TIERS } from '../config/tournamentConstants.js';

export function getTierConfig(tierId) {
  return TOURNAMENT_TIERS[tierId] || TOURNAMENT_TIERS.MICRO;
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

export function computeTournamentPool(entryFee, playerCount, hostFee = 0) {
  const safeFee = Math.max(0, Number(entryFee) || 0);
  const safeCount = Math.max(0, Math.floor(Number(playerCount) || 0));
  const safeHostBonus = Math.max(0, Math.floor(Number(hostFee) || 0));
  const gross = safeFee * safeCount + Math.floor(safeHostBonus * 0.5);
  // 90% distributed to winners (10% arena burn/platform sink)
  return Math.max(safeFee, Math.floor(gross * 0.9));
}

export function computePrizeBreakdown(totalPool, splitId = 'top3') {
  const split = PRIZE_SPLITS[splitId] || PRIZE_SPLITS.top3;
  const safePool = Math.max(10, Math.floor(Number(totalPool) || 0));
  return split.weights.map((weight, idx) => ({
    rank: idx + 1,
    sharePct: Math.round(weight * 100),
    prize: Math.max(1, Math.floor(safePool * weight)),
  }));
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
