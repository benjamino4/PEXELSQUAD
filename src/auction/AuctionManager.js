/**
 * AuctionManager.js — Coordinates permanent number auctions:
 *   - Bid increment: max(250, floor(currentBid * 0.10))
 *   - Buy-Now: optional 1.6× minBid instant settle
 *   - Anti-snipe: bid in final 60s extends endsAt by +5 min (extended: true)
 *   - Outbid refund: full refund of previous bidder via RefundOutbox (skip house seed)
 *   - Settlement: 90% adminEarnings / 10% botTreasury + NumberOwnership assignment
 *   - Unsold re-auction after 7d at lower reserve (80%)
 *   - Admin create/edit/cancel with AdminAuth + AdminAudit
 */

import { recordAudit } from '../admin/AdminAudit.js';
import { authorizeAdminAction } from '../admin/AdminAuth.js';
import { AdminBridge } from '../admin/AdminBridge.js';
import { RefundOutbox } from '../admin/RefundOutbox.js';
import { Economy } from '../state/Economy.js';
import {
  AUCTION_DURATION_MS,
  AuctionStore,
  REAUCTION_DELAY_MS,
} from './AuctionStore.js';
import { normalizeNumberCode, NumberOwnership } from './NumberOwnership.js';

export const MIN_BID_INCREMENT_STARS = 250;
export const ANTI_SNIPE_WINDOW_MS = 60 * 1000;
export const ANTI_SNIPE_EXTEND_MS = 5 * 60 * 1000;

export function getMinNextBid(auction) {
  if (!auction) return MIN_BID_INCREMENT_STARS;
  if (!auction.currentBidStars || auction.currentBidStars <= 0) {
    return Math.max(MIN_BID_INCREMENT_STARS, Math.floor(auction.minBidStars || 0));
  }
  const inc = Math.max(MIN_BID_INCREMENT_STARS, Math.floor(auction.currentBidStars * 0.1));
  return auction.currentBidStars + inc;
}

export function getAuctions(now = Date.now()) {
  const list = AuctionStore.loadAuctions();
  let changed = false;
  for (const a of list) {
    if (a.status === 'UPCOMING' && a.startsAt <= now) {
      a.status = 'LIVE';
      changed = true;
    }
    if (a.status === 'LIVE' && a.endsAt <= now) {
      // Auto-mark ready to settle if time elapsed
      const res = settleAuction(a.id, now);
      if (res.ok && res.auction) {
        Object.assign(a, res.auction);
        changed = false; // settleAuction already persisted
      }
    }
  }
  if (changed) AuctionStore.saveAuctions(list);
  return AuctionStore.loadAuctions();
}

export function toggleWatchAuction(auctionId, watcherId = 'browser_player') {
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  const id = String(watcherId || 'browser_player');
  const set = new Set(Array.isArray(a.watchers) ? a.watchers : []);
  let watching = false;
  if (set.has(id)) {
    set.delete(id);
    watching = false;
  } else {
    set.add(id);
    watching = true;
  }
  a.watchers = Array.from(set);
  AuctionStore.upsertAuction(a);
  return { ok: true, watching, auction: a };
}

export function placeBid({
  auctionId,
  amountStars,
  bidderId = 'browser_player',
  bidderName = 'Player',
  chargeId = null,
  now = Date.now(),
}) {
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  if (a.status !== 'LIVE') return { ok: false, reason: 'not_live' };
  if (a.endsAt <= now) return { ok: false, reason: 'ended' };

  const amount = Math.floor(Number(amountStars) || 0);
  const minRequired = getMinNextBid(a);
  if (amount < minRequired) {
    return { ok: false, reason: 'bid_too_low', minRequired };
  }

  // Refund previous non-house bidder via RefundOutbox (full-only)
  let outbidRefund = null;
  if (
    a.highestBidderId &&
    a.highestBidderId !== 'house_seed' &&
    a.currentBidStars > 0
  ) {
    const refundCharge = a.highestChargeId || `auc_${a.id}_${a.currentBidStars}`;
    const r = RefundOutbox.queueRefund({
      chargeId: refundCharge,
      amountStars: a.currentBidStars,
      reason: `outbid:${a.code}`,
      idempotencyKey: `outbid:${a.id}:${refundCharge}`,
      meta: { auctionId: a.id, outbidBidderId: a.highestBidderId },
    });
    outbidRefund = r.job;
    Economy.recordTransaction({
      type: 'auction_outbid_refund',
      currency: 'XTR',
      amount: 0,
      desc: `Outbid refund queued for #${a.code} (${a.currentBidStars}⭐)`,
    });
  }

  const prevBidderId = a.highestBidderId;
  const bidCharge = chargeId || `bid_${a.code}_${now.toString(36)}`;

  a.currentBidStars = amount;
  a.highestBidderId = String(bidderId || 'browser_player');
  a.highestBidderName = String(bidderName || 'Player');
  a.highestChargeId = bidCharge;
  a.bidHistory = Array.isArray(a.bidHistory) ? a.bidHistory : [];
  a.bidHistory.unshift({
    bidderId: a.highestBidderId,
    bidderName: a.highestBidderName,
    amountStars: amount,
    chargeId: bidCharge,
    isHouseSeed: false,
    ts: now,
  });

  // Anti-snipe: bid in final 60s extends endsAt by +5 minutes
  let extended = false;
  if (a.endsAt - now <= ANTI_SNIPE_WINDOW_MS) {
    a.endsAt = a.endsAt + ANTI_SNIPE_EXTEND_MS;
    a.extended = true;
    a.extensionCount = (a.extensionCount || 0) + 1;
    extended = true;
  }

  AuctionStore.upsertAuction(a);
  return {
    ok: true,
    auction: a,
    extended,
    outbidBidderId: prevBidderId && prevBidderId !== 'house_seed' ? prevBidderId : null,
    outbidRefund,
  };
}

export function buyNow({
  auctionId,
  buyerId = 'browser_player',
  buyerName = 'Player',
  chargeId = null,
  now = Date.now(),
}) {
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  if (a.status !== 'LIVE') return { ok: false, reason: 'not_live' };
  if (!a.buyNowStars || a.buyNowStars <= 0) {
    return { ok: false, reason: 'buy_now_unavailable' };
  }

  // Refund existing highest non-house bidder if any
  let outbidRefund = null;
  if (
    a.highestBidderId &&
    a.highestBidderId !== 'house_seed' &&
    a.currentBidStars > 0
  ) {
    const refundCharge = a.highestChargeId || `auc_${a.id}_${a.currentBidStars}`;
    const r = RefundOutbox.queueRefund({
      chargeId: refundCharge,
      amountStars: a.currentBidStars,
      reason: `buy_now_outbid:${a.code}`,
      idempotencyKey: `outbid_buynow:${a.id}:${refundCharge}`,
      meta: { auctionId: a.id, outbidBidderId: a.highestBidderId },
    });
    outbidRefund = r.job;
  }

  const price = Math.max(a.buyNowStars, a.currentBidStars || 0);
  const buyCharge = chargeId || `buynow_${a.code}_${now.toString(36)}`;
  a.currentBidStars = price;
  a.highestBidderId = String(buyerId || 'browser_player');
  a.highestBidderName = String(buyerName || 'Player');
  a.highestChargeId = buyCharge;
  a.bidHistory = Array.isArray(a.bidHistory) ? a.bidHistory : [];
  a.bidHistory.unshift({
    bidderId: a.highestBidderId,
    bidderName: a.highestBidderName,
    amountStars: price,
    chargeId: buyCharge,
    isBuyNow: true,
    ts: now,
  });
  AuctionStore.upsertAuction(a);

  const settled = settleAuction(a.id, now);
  return { ...settled, outbidRefund, priceStars: price };
}

export function settleAuction(auctionId, now = Date.now()) {
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  if (a.status === 'ENDED' || a.status === 'CANCELLED') {
    return { ok: true, alreadySettled: true, auction: a };
  }

  const hasRealWinner =
    a.highestBidderId && a.highestBidderId !== 'house_seed' && a.currentBidStars > 0;

  if (hasRealWinner) {
    const split = AdminBridge.recordAuctionSaleSplit(
      a.currentBidStars,
      `auc_settle:${a.id}:${a.highestChargeId || a.currentBidStars}`
    );
    const own = NumberOwnership.assignOwner({
      numberCode: a.code,
      ownerId: a.highestBidderId,
      ownerName: a.highestBidderName,
      tier: a.tier,
      paidStars: a.currentBidStars,
      auctionId: a.id,
      source: 'auction',
    });
    a.status = 'ENDED';
    a.winnerId = a.highestBidderId;
    a.winnerName = a.highestBidderName;
    a.settledAt = now;
    a.split = { adminShare: split.adminShare, treasuryShare: split.treasuryShare };
    AuctionStore.upsertAuction(a);
    return { ok: true, sold: true, auction: a, split, ownership: own.record };
  }

  // Unsold: schedule re-auction after 7d at lower reserve (80%)
  a.status = 'ENDED';
  a.winnerId = null;
  a.winnerName = null;
  a.settledAt = now;
  a.reauctionAt = now + REAUCTION_DELAY_MS;
  a.nextReserveStars = Math.max(250, Math.floor((a.minBidStars || 500) * 0.8));
  AuctionStore.upsertAuction(a);
  return { ok: true, sold: false, auction: a };
}

export function relistUnsoldAuction(auctionId, now = Date.now()) {
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  if (a.status !== 'ENDED' || a.winnerId) return { ok: false, reason: 'not_unsold' };
  if (a.reauctionAt && now < a.reauctionAt) return { ok: false, reason: 'too_early', reauctionAt: a.reauctionAt };

  const newReserve = Math.max(250, a.nextReserveStars || Math.floor(a.minBidStars * 0.8));
  a.minBidStars = newReserve;
  a.buyNowStars = Math.round(newReserve * 1.6);
  a.currentBidStars = 0;
  a.highestBidderId = null;
  a.highestBidderName = null;
  a.highestChargeId = null;
  a.status = 'LIVE';
  a.startsAt = now;
  a.endsAt = now + AUCTION_DURATION_MS;
  a.extended = false;
  a.extensionCount = 0;
  a.reauctionAt = null;
  a.settledAt = null;
  AuctionStore.upsertAuction(a);
  return { ok: true, auction: a };
}

// ===== ADMIN AUCTION CONTROLS =====
export function adminCreateAuction({ code, tier = 'mid', minBidStars = 500, durationHours = 72, note = '' }, userId = null) {
  const auth = authorizeAdminAction('manage_auctions', userId);
  if (!auth.ok) return auth;
  const cleanCode = normalizeNumberCode(code);
  if (!cleanCode) return { ok: false, reason: 'invalid_code' };
  const minBid = Math.max(250, Math.floor(Number(minBidStars) || 500));
  const now = Date.now();
  const auction = {
    id: `auc_${cleanCode}_${now.toString(36)}`,
    code: cleanCode,
    tier,
    title: `NUMBER #${cleanCode}`,
    note: String(note || 'Admin listed permanent number.'),
    minBidStars: minBid,
    buyNowStars: Math.round(minBid * 1.6),
    currentBidStars: 0,
    highestBidderId: null,
    highestBidderName: null,
    highestChargeId: null,
    bidHistory: [],
    watchers: [],
    status: 'LIVE',
    startsAt: now,
    endsAt: now + Math.max(1, Number(durationHours) || 72) * 3600_000,
    extended: false,
    extensionCount: 0,
    settledAt: null,
    winnerId: null,
    winnerName: null,
    reauctionAt: null,
    createdAt: now,
  };
  AuctionStore.upsertAuction(auction);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'create_auction',
    target: auction.id,
    before: null,
    after: { code: cleanCode, minBidStars: minBid },
  });
  return { ok: true, auction };
}

export function adminEditAuction(auctionId, updates = {}, userId = null) {
  const auth = authorizeAdminAction('manage_auctions', userId);
  if (!auth.ok) return auth;
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  const before = { minBidStars: a.minBidStars, buyNowStars: a.buyNowStars, note: a.note };
  if (updates.minBidStars != null) {
    a.minBidStars = Math.max(250, Math.floor(Number(updates.minBidStars) || a.minBidStars));
    a.buyNowStars = Math.round(a.minBidStars * 1.6);
  }
  if (updates.note != null) a.note = String(updates.note);
  if (updates.extendHours != null) {
    a.endsAt += Math.max(1, Number(updates.extendHours)) * 3600_000;
  }
  AuctionStore.upsertAuction(a);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'edit_auction',
    target: auctionId,
    before,
    after: { minBidStars: a.minBidStars, buyNowStars: a.buyNowStars, note: a.note },
  });
  return { ok: true, auction: a };
}

export function adminCancelAuction(auctionId, reason = 'Cancelled by admin', userId = null) {
  const auth = authorizeAdminAction('manage_auctions', userId);
  if (!auth.ok) return auth;
  const a = AuctionStore.getAuctionById(auctionId);
  if (!a) return { ok: false, reason: 'not_found' };
  if (a.status === 'CANCELLED') return { ok: true, auction: a };

  let refundedJob = null;
  if (a.highestBidderId && a.highestBidderId !== 'house_seed' && a.currentBidStars > 0) {
    const r = RefundOutbox.queueRefund({
      chargeId: a.highestChargeId || `auc_cancel_${a.id}`,
      amountStars: a.currentBidStars,
      reason: `auction_cancelled:${a.code}:${reason}`,
      idempotencyKey: `auc_cancel:${a.id}`,
      meta: { auctionId: a.id },
    });
    refundedJob = r.job;
  }

  const before = { status: a.status, currentBidStars: a.currentBidStars };
  a.status = 'CANCELLED';
  a.cancelReason = reason;
  a.settledAt = Date.now();
  AuctionStore.upsertAuction(a);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'cancel_auction',
    target: auctionId,
    before,
    after: { status: 'CANCELLED', reason },
  });
  return { ok: true, auction: a, refundedJob };
}

export const AuctionManager = {
  MIN_BID_INCREMENT_STARS,
  ANTI_SNIPE_WINDOW_MS,
  ANTI_SNIPE_EXTEND_MS,
  getMinNextBid,
  getAuctions,
  toggleWatchAuction,
  placeBid,
  buyNow,
  settleAuction,
  relistUnsoldAuction,
  adminCreateAuction,
  adminEditAuction,
  adminCancelAuction,
};
