/**
 * TournamentPayout.js — Telegram Gift payout stacking algorithm & escrow settlement.
 * Gift denominations: [500, 250, 150, 100, 50, 25, 15].
 * Leftover Stars (<15) route to AdminBridge.botTreasury.
 * Never rewards $CLICK for custom host tournaments.
 */

import { recordAudit } from '../admin/AdminAudit.js';
import { AdminBridge } from '../admin/AdminBridge.js';
import { sendWinnerGifts } from './TelegramStars.js';

export const GIFT_DENOMINATIONS = [500, 250, 150, 100, 50, 25, 15];

/**
 * Greedily decomposes a prize amount in Stars into standard Telegram Gift denominations.
 * Leftover (<15 Stars) goes to botTreasury.
 */
export function buildGiftStack(prizeStars) {
  let remaining = Math.max(0, Math.floor(Number(prizeStars) || 0));
  const counts = new Map();

  for (const denom of GIFT_DENOMINATIONS) {
    while (remaining >= denom) {
      counts.set(denom, (counts.get(denom) || 0) + 1);
      remaining -= denom;
    }
  }

  const gifts = [];
  for (const denom of GIFT_DENOMINATIONS) {
    const count = counts.get(denom) || 0;
    if (count > 0) {
      gifts.push({ price: denom, count });
    }
  }

  const paidStars = gifts.reduce((sum, g) => sum + g.price * g.count, 0);
  return {
    gifts,
    paidStars,
    leftoverStars: remaining,
  };
}

/**
 * Settles a winner payout via Telegram Gifts, releases escrow, and credits
 * any leftover (<15 Stars) to botTreasury.
 */
export function executeWinnerGiftPayout({
  tournamentId,
  userId = null,
  prizeStars = 0,
  isAdminOfficial = false,
}) {
  if (isAdminOfficial) {
    return {
      ok: true,
      skipped: true,
      reason: 'official_click_tournament',
      gifts: [],
      paidStars: 0,
      leftoverStars: 0,
    };
  }

  const { gifts, paidStars, leftoverStars } = buildGiftStack(prizeStars);
  const sendRes = sendWinnerGifts(userId, gifts, {
    tournamentId,
    leftoverStars,
  });

  const buckets = AdminBridge.settleTournamentEscrow(paidStars, leftoverStars);

  recordAudit({
    adminId: 'system_payout',
    role: 'super_admin',
    action: 'tournament_gift_payout',
    target: tournamentId || 'unknown',
    before: null,
    after: {
      paidStars,
      leftoverStars,
      giftCount: gifts.reduce((s, g) => s + g.count, 0),
      status: sendRes.status,
    },
  });

  return {
    ...sendRes,
    paidStars,
    leftoverStars,
    buckets,
  };
}

export const TournamentPayout = {
  GIFT_DENOMINATIONS,
  buildGiftStack,
  executeWinnerGiftPayout,
};
