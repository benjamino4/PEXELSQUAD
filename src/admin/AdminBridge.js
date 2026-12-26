/**
 * AdminBridge.js — Central admin ledger buckets, feature flags, withdrawal guards,
 * daily summary generator, support ticket queue, and first-timer guarantee tracking.
 *
 * Ledger Buckets:
 *   - adminEarnings:  10% registration-time cut on custom tournament entries + 90% auction share
 *   - botTreasury:    10% auction share + leftover gift Stars (<15)
 *   - prizeEscrow:    90% of custom tournament entries + 100% host-funded Stars
 *   - pendingPayouts: queued gift payouts when bot Stars low
 *   - refundQueue:    full-only queued refunds
 */

import { Economy } from '../state/Economy.js';
import { getItem, getJson, setItem, setJson, STORAGE_KEYS } from '../state/Storage.js';
import { recordAudit } from './AdminAudit.js';
import { authorizeAdminAction } from './AdminAuth.js';
import { RefundOutbox } from './RefundOutbox.js';

export const WITHDRAWAL_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const WITHDRAWAL_DAILY_CAP_STARS = 5000;
export const MIN_BOT_BALANCE_THRESHOLD = 200;

export const DEFAULT_FEATURE_FLAGS = {
  tonHybrid: false, // hidden behind admin toggle
  auctions: true,
  tournaments: true,
  shop: true,
  forceLowEnd: false,
};

const DEFAULT_BUCKETS = {
  adminEarnings: 0,
  botTreasury: 1200,
  prizeEscrow: 0,
  totalGrossStars: 0,
  totalPayoutsStars: 0,
  totalRefundsStars: 0,
  idempotencyKeys: [],
};

function loadBuckets() {
  const raw = getJson(STORAGE_KEYS.ADMIN_BUCKETS, null);
  if (!raw || typeof raw !== 'object') {
    setJson(STORAGE_KEYS.ADMIN_BUCKETS, DEFAULT_BUCKETS);
    return { ...DEFAULT_BUCKETS, idempotencyKeys: [] };
  }
  return {
    ...DEFAULT_BUCKETS,
    ...raw,
    idempotencyKeys: Array.isArray(raw.idempotencyKeys) ? raw.idempotencyKeys : [],
  };
}

function saveBuckets(b) {
  b.idempotencyKeys = b.idempotencyKeys.slice(-200);
  setJson(STORAGE_KEYS.ADMIN_BUCKETS, b);
  return b;
}

export function getLedgerBuckets() {
  const b = loadBuckets();
  const refundJobs = RefundOutbox.getRefundJobs();
  const pendingPayouts = getJson(STORAGE_KEYS.PENDING_PAYOUTS, []);
  return {
    adminEarnings: b.adminEarnings,
    botTreasury: b.botTreasury,
    prizeEscrow: b.prizeEscrow,
    totalGrossStars: b.totalGrossStars,
    totalPayoutsStars: b.totalPayoutsStars,
    totalRefundsStars: b.totalRefundsStars,
    pendingPayoutsCount: Array.isArray(pendingPayouts) ? pendingPayouts.length : 0,
    pendingPayoutsStars: Array.isArray(pendingPayouts)
      ? pendingPayouts.reduce((s, p) => s + (Number(p.totalStars) || 0), 0)
      : 0,
    refundQueueCount: refundJobs.filter((j) => j.status === 'queued' || j.status === 'sent').length,
    refundQueueStars: refundJobs
      .filter((j) => j.status === 'queued' || j.status === 'sent')
      .reduce((s, j) => s + (Number(j.amountStars) || 0), 0),
  };
}

/**
 * Atomic registration-time cut for custom host tournament entry fees:
 *   - 10% immediately -> adminEarnings
 *   - 90% immediately -> prizeEscrow
 */
export function recordRegistrationEntryCut(entryFeeStars, idempotencyKey = null) {
  const fee = Math.max(0, Math.floor(Number(entryFeeStars) || 0));
  if (fee === 0) return { ok: true, adminCut: 0, escrowAmount: 0 };

  const b = loadBuckets();
  if (idempotencyKey && b.idempotencyKeys.includes(idempotencyKey)) {
    return { ok: true, deduped: true, adminCut: 0, escrowAmount: 0 };
  }

  const adminCut = Math.floor(fee * 0.1);
  const escrowAmount = fee - adminCut;
  b.totalGrossStars += fee;
  b.adminEarnings += adminCut;
  b.prizeEscrow += escrowAmount;
  if (idempotencyKey) b.idempotencyKeys.push(idempotencyKey);
  saveBuckets(b);

  return { ok: true, adminCut, escrowAmount, buckets: getLedgerBuckets() };
}

/**
 * Host-funded Stars go 100% into prizeEscrow (zero admin cut).
 */
export function recordHostFundingEscrow(extraStars, idempotencyKey = null) {
  const amount = Math.max(0, Math.floor(Number(extraStars) || 0));
  if (amount === 0) return { ok: true, escrowAmount: 0 };

  const b = loadBuckets();
  if (idempotencyKey && b.idempotencyKeys.includes(idempotencyKey)) {
    return { ok: true, deduped: true, escrowAmount: 0 };
  }

  b.totalGrossStars += amount;
  b.prizeEscrow += amount;
  if (idempotencyKey) b.idempotencyKeys.push(idempotencyKey);
  saveBuckets(b);

  return { ok: true, escrowAmount: amount, buckets: getLedgerBuckets() };
}

/**
 * Clawback on cancelled tournament before start:
 * full refund from escrow + admin bucket cut back to player via RefundOutbox.
 */
export function clawbackTournamentRefund(adminCutStars, escrowStars, totalRefundStars) {
  const b = loadBuckets();
  b.adminEarnings = Math.max(0, b.adminEarnings - Math.max(0, Math.floor(adminCutStars)));
  b.prizeEscrow = Math.max(0, b.prizeEscrow - Math.max(0, Math.floor(escrowStars)));
  b.totalRefundsStars += Math.max(0, Math.floor(totalRefundStars));
  saveBuckets(b);
  return getLedgerBuckets();
}

/**
 * Releases escrow on tournament completion, crediting leftover gift Stars (<15) to botTreasury.
 */
export function settleTournamentEscrow(paidGiftsStars, leftoverStars = 0) {
  const b = loadBuckets();
  const paid = Math.max(0, Math.floor(paidGiftsStars));
  const leftover = Math.max(0, Math.floor(leftoverStars));
  b.prizeEscrow = Math.max(0, b.prizeEscrow - (paid + leftover));
  b.totalPayoutsStars += paid;
  b.botTreasury += leftover;
  saveBuckets(b);
  return getLedgerBuckets();
}

/**
 * Auction sale split: 90% admin earnings / 10% bot treasury.
 */
export function recordAuctionSaleSplit(saleStars, idempotencyKey = null) {
  const total = Math.max(0, Math.floor(Number(saleStars) || 0));
  const b = loadBuckets();
  if (idempotencyKey && b.idempotencyKeys.includes(idempotencyKey)) {
    return { ok: true, deduped: true, adminShare: 0, treasuryShare: 0 };
  }
  const treasuryShare = Math.floor(total * 0.1);
  const adminShare = total - treasuryShare;
  b.totalGrossStars += total;
  b.adminEarnings += adminShare;
  b.botTreasury += treasuryShare;
  if (idempotencyKey) b.idempotencyKeys.push(idempotencyKey);
  saveBuckets(b);
  return { ok: true, adminShare, treasuryShare, buckets: getLedgerBuckets() };
}

// ===== FEATURE FLAGS =====
export function getFeatureFlags() {
  const raw = getJson(STORAGE_KEYS.FEATURE_FLAGS, null);
  return { ...DEFAULT_FEATURE_FLAGS, ...(raw && typeof raw === 'object' ? raw : {}) };
}

export function setFeatureFlag(flag, value, userId = null) {
  const auth = authorizeAdminAction('edit_flags', userId);
  if (!auth.ok) return auth;
  const current = getFeatureFlags();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_FEATURE_FLAGS, flag)) {
    return { ok: false, reason: 'unknown_flag' };
  }
  const before = current[flag];
  current[flag] = Boolean(value);
  setJson(STORAGE_KEYS.FEATURE_FLAGS, current);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'edit_flag',
    target: flag,
    before,
    after: current[flag],
  });
  return { ok: true, flags: current };
}

// ===== WITHDRAWAL COOLDOWN (24H), DAILY CAP & MIN BOT BALANCE =====
export function requestAdminWithdrawal(amountStars, userId = null, now = Date.now()) {
  const auth = authorizeAdminAction('withdraw_stars', userId);
  if (!auth.ok) return auth;

  const amount = Math.max(0, Math.floor(Number(amountStars) || 0));
  if (amount <= 0) return { ok: false, reason: 'invalid_amount' };

  const b = loadBuckets();
  if (amount > b.adminEarnings) {
    return { ok: false, reason: 'insufficient_admin_earnings', available: b.adminEarnings };
  }
  if (b.botTreasury < MIN_BOT_BALANCE_THRESHOLD) {
    return { ok: false, reason: 'below_min_bot_threshold', minThreshold: MIN_BOT_BALANCE_THRESHOLD };
  }

  const history = getJson(STORAGE_KEYS.ADMIN_WITHDRAWALS, []);
  const list = Array.isArray(history) ? history : [];
  const last = list[0];
  if (last && now - last.ts < WITHDRAWAL_COOLDOWN_MS) {
    return {
      ok: false,
      reason: 'cooldown_active',
      retryAfterMs: WITHDRAWAL_COOLDOWN_MS - (now - last.ts),
    };
  }

  const dayKey = new Date(now).toISOString().slice(0, 10);
  const withdrawnToday = list
    .filter((w) => w.dayKey === dayKey)
    .reduce((s, w) => s + (Number(w.amountStars) || 0), 0);
  if (withdrawnToday + amount > WITHDRAWAL_DAILY_CAP_STARS) {
    return {
      ok: false,
      reason: 'daily_cap_exceeded',
      remainingCap: Math.max(0, WITHDRAWAL_DAILY_CAP_STARS - withdrawnToday),
    };
  }

  const before = b.adminEarnings;
  b.adminEarnings -= amount;
  saveBuckets(b);

  const rec = {
    id: `wd_${now.toString(36)}`,
    amountStars: amount,
    adminId: auth.adminId,
    dayKey,
    ts: now,
  };
  list.unshift(rec);
  setJson(STORAGE_KEYS.ADMIN_WITHDRAWALS, list.slice(0, 60));

  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'withdraw_stars',
    target: 'adminEarnings',
    before,
    after: b.adminEarnings,
  });

  return { ok: true, withdrawal: rec, buckets: getLedgerBuckets() };
}

// ===== DAILY SUMMARY DM STUB =====
export function buildDailySummaryDm() {
  const buckets = getLedgerBuckets();
  return {
    dateUtc: new Date().toISOString().slice(0, 10),
    grossStars: buckets.totalGrossStars,
    adminCutStars: buckets.adminEarnings,
    botTreasuryStars: buckets.botTreasury,
    prizeEscrowStars: buckets.prizeEscrow,
    payoutsStars: buckets.totalPayoutsStars,
    refundsStars: buckets.totalRefundsStars,
    lowBotBalanceAlert: buckets.botTreasury < MIN_BOT_BALANCE_THRESHOLD,
    message: `Daily Summary: Gross ${buckets.totalGrossStars}⭐ | Admin ${buckets.adminEarnings}⭐ | Treasury ${buckets.botTreasury}⭐ | Escrow ${buckets.prizeEscrow}⭐ | Payouts ${buckets.totalPayoutsStars}⭐ | Refunds ${buckets.totalRefundsStars}⭐`,
  };
}

// ===== SUPPORT TICKETS =====
export function createSupportTicket({ subject, detail = '', userId = null }) {
  const list = getJson(STORAGE_KEYS.SUPPORT_TICKETS, []);
  const tickets = Array.isArray(list) ? list : [];
  const ticket = {
    id: `tkt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    subject: String(subject || 'Issue Report'),
    detail: String(detail || ''),
    userId: userId || 'browser_player',
    status: 'open_24h',
    createdAt: Date.now(),
  };
  tickets.unshift(ticket);
  setJson(STORAGE_KEYS.SUPPORT_TICKETS, tickets.slice(0, 60));
  Economy.recordTransaction({
    type: 'support_ticket',
    currency: 'INFO',
    amount: 0,
    desc: `Ticket ${ticket.id}: ${ticket.subject}`,
  });
  return ticket;
}

export function getSupportTickets() {
  const list = getJson(STORAGE_KEYS.SUPPORT_TICKETS, []);
  return Array.isArray(list) ? list : [];
}

// ===== FIRST-TIMER GUARANTEE (FIRST 3 TOURNAMENTS) =====
export function getCompletedTournamentsCount() {
  return Math.max(0, Math.floor(Number(getItem(STORAGE_KEYS.FIRST_TIMER_COUNT, '0')) || 0));
}

export function incrementCompletedTournamentsCount() {
  const next = getCompletedTournamentsCount() + 1;
  setItem(STORAGE_KEYS.FIRST_TIMER_COUNT, String(next));
  return next;
}

export function isEligibleForFirstTimerGuarantee() {
  return getCompletedTournamentsCount() < 3;
}

export const AdminBridge = {
  WITHDRAWAL_COOLDOWN_MS,
  WITHDRAWAL_DAILY_CAP_STARS,
  MIN_BOT_BALANCE_THRESHOLD,
  getLedgerBuckets,
  recordRegistrationEntryCut,
  recordHostFundingEscrow,
  clawbackTournamentRefund,
  settleTournamentEscrow,
  recordAuctionSaleSplit,
  getFeatureFlags,
  setFeatureFlag,
  requestAdminWithdrawal,
  buildDailySummaryDm,
  createSupportTicket,
  getSupportTickets,
  getCompletedTournamentsCount,
  incrementCompletedTournamentsCount,
  isEligibleForFirstTimerGuarantee,
};
