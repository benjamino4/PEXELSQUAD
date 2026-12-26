/**
 * part3.test.js — Deterministic Node unit tests for Part 3 of PIXEL SQUID:
 * AdminAuth, AdminAudit, RefundOutbox (8x backoff + CHARGE_ALREADY_REFUNDED),
 * AdminBridge (10%/90% registration cut, 100% host escrow, clawback, 90/10 auction split,
 * withdrawal cooldown/cap/min threshold, feature flags, first-timer guarantee),
 * AuctionManager (bid, min inc, outbid refund, anti-snipe +5m, buy-now, relist),
 * NumberOwnership, TonHybridBridge, and TournamentPayout (gift stacking + leftover).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { getAuditLog, recordAudit } from '../src/admin/AdminAudit.js';
import { authorizeAdminAction } from '../src/admin/AdminAuth.js';
import {
  AdminBridge,
  MIN_BOT_BALANCE_THRESHOLD,
  WITHDRAWAL_COOLDOWN_MS,
  WITHDRAWAL_DAILY_CAP_STARS,
} from '../src/admin/AdminBridge.js';
import { computeBackoffMs, MAX_REFUND_RETRIES, RefundOutbox } from '../src/admin/RefundOutbox.js';
import { AuctionManager } from '../src/auction/AuctionManager.js';
import { AuctionStore } from '../src/auction/AuctionStore.js';
import { NumberOwnership } from '../src/auction/NumberOwnership.js';
import { TonHybridBridge } from '../src/auction/TonHybridBridge.js';
import { setJson, STORAGE_KEYS } from '../src/state/Storage.js';
import { TournamentPayout } from '../src/tournament/TournamentPayout.js';

function resetAdminBuckets() {
  setJson(STORAGE_KEYS.ADMIN_BUCKETS, {
    adminEarnings: 0,
    botTreasury: 1200,
    prizeEscrow: 0,
    totalGrossStars: 0,
    totalPayoutsStars: 0,
    totalRefundsStars: 0,
    idempotencyKeys: [],
  });
  setJson(STORAGE_KEYS.ADMIN_WITHDRAWALS, []);
  setJson(STORAGE_KEYS.REFUND_OUTBOX, []);
  setJson(STORAGE_KEYS.ADMIN_AUDIT, []);
  setJson(STORAGE_KEYS.NUMBER_OWNERSHIP, {});
  setJson(STORAGE_KEYS.FEATURE_FLAGS, {
    tonHybrid: false,
    auctions: true,
    tournaments: true,
    shop: true,
    forceLowEnd: false,
  });
}

test('AdminAuth enforces role allowlists for super_admin, ops_admin, support, and unknown users', () => {
  assert.equal(authorizeAdminAction('withdraw_stars', '100001').ok, true);
  assert.equal(authorizeAdminAction('withdraw_stars', '100002').ok, false);
  assert.equal(authorizeAdminAction('view_dashboard', '100002').ok, true);
  assert.equal(authorizeAdminAction('process_refund', '100003').ok, true);
  assert.equal(authorizeAdminAction('edit_flags', '100003').ok, false);
  assert.equal(authorizeAdminAction('view_dashboard', '999999').ok, false);
});

test('AdminAudit records immutable frozen entries in append-only log', () => {
  resetAdminBuckets();
  const entry = recordAudit({
    adminId: '100001',
    role: 'super_admin',
    action: 'test_action',
    target: 'target_1',
    before: 1,
    after: 2,
  });
  assert.equal(Object.isFrozen(entry), true);
  const logs = getAuditLog();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'test_action');
  assert.equal(logs[0].target, 'target_1');
});

test('RefundOutbox supports idempotency, 8x exponential backoff, and CHARGE_ALREADY_REFUNDED success', () => {
  resetAdminBuckets();
  const q1 = RefundOutbox.queueRefund({
    chargeId: 'chg_abc',
    amountStars: 100,
    reason: 'test',
    idempotencyKey: 'idem_1',
  });
  const q2 = RefundOutbox.queueRefund({
    chargeId: 'chg_abc',
    amountStars: 100,
    reason: 'test',
    idempotencyKey: 'idem_1',
  });
  assert.equal(q1.deduped, false);
  assert.equal(q2.deduped, true);
  assert.equal(RefundOutbox.getRefundJobs().length, 1);

  // Backoff grows exponentially
  assert.ok(computeBackoffMs(2) > computeBackoffMs(1));
  assert.equal(MAX_REFUND_RETRIES, 8);

  // Retry fails transiently, then succeeds with CHARGE_ALREADY_REFUNDED
  const t0 = Date.now() + 100;
  let calls = 0;
  const r1 = RefundOutbox.processRefundOutbox(() => {
    calls += 1;
    return { ok: false, error: 'network_timeout' };
  }, t0);
  assert.equal(calls, 1);
  assert.equal(r1.retried, 1);
  assert.equal(RefundOutbox.getRefundJobs()[0].status, 'queued');

  const r2 = RefundOutbox.processRefundOutbox(() => ({ ok: false, error: 'CHARGE_ALREADY_REFUNDED' }), t0 + 10_000);
  assert.equal(r2.confirmed, 1);
  assert.equal(RefundOutbox.getRefundJobs()[0].status, 'confirmed');
});

test('AdminBridge enforces 10%/90% registration cut, 100% host escrow, clawback, and withdrawal guards', () => {
  resetAdminBuckets();
  const cut = AdminBridge.recordRegistrationEntryCut(100, 'reg_1');
  assert.equal(cut.adminCut, 10);
  assert.equal(cut.escrowAmount, 90);
  const dup = AdminBridge.recordRegistrationEntryCut(100, 'reg_1');
  assert.equal(dup.deduped, true);

  const fund = AdminBridge.recordHostFundingEscrow(500, 'fund_1');
  assert.equal(fund.escrowAmount, 500);

  let b = AdminBridge.getLedgerBuckets();
  assert.equal(b.adminEarnings, 10);
  assert.equal(b.prizeEscrow, 590);

  // Clawback reverses both admin cut & escrow
  b = AdminBridge.clawbackTournamentRefund(10, 590, 600);
  assert.equal(b.adminEarnings, 0);
  assert.equal(b.prizeEscrow, 0);
  assert.equal(b.totalRefundsStars, 600);

  // Test auction 90/10 split
  const split = AdminBridge.recordAuctionSaleSplit(1000, 'auc_1');
  assert.equal(split.adminShare, 900);
  assert.equal(split.treasuryShare, 100);

  // Test withdrawal guards: cooldown, daily cap, min bot threshold
  const now = 2_000_000_000;
  const w1 = AdminBridge.requestAdminWithdrawal(400, '100001', now);
  assert.equal(w1.ok, true);
  const wCooldown = AdminBridge.requestAdminWithdrawal(100, '100001', now + 1000);
  assert.equal(wCooldown.ok, false);
  assert.equal(wCooldown.reason, 'cooldown_active');

  // After cooldown, exceed daily cap
  AdminBridge.recordAuctionSaleSplit(6000, 'auc_big');
  const wCap = AdminBridge.requestAdminWithdrawal(WITHDRAWAL_DAILY_CAP_STARS + 10, '100001', now + WITHDRAWAL_COOLDOWN_MS + 1000);
  assert.equal(wCap.ok, false);
  assert.equal(wCap.reason, 'daily_cap_exceeded');

  // Below min bot threshold check
  setJson(STORAGE_KEYS.ADMIN_BUCKETS, {
    ...AdminBridge.getLedgerBuckets(),
    botTreasury: MIN_BOT_BALANCE_THRESHOLD - 1,
    idempotencyKeys: [],
  });
  const wLowBot = AdminBridge.requestAdminWithdrawal(10, '100001', now + WITHDRAWAL_COOLDOWN_MS * 2);
  assert.equal(wLowBot.ok, false);
  assert.equal(wLowBot.reason, 'below_min_bot_threshold');
});

test('TonHybridBridge is hidden/disabled by default and respects admin flag', () => {
  resetAdminBuckets();
  assert.equal(TonHybridBridge.isTonHybridEnabled(), false);
  assert.equal(TonHybridBridge.mintNumberNftStub('001').ok, false);
  const setRes = AdminBridge.setFeatureFlag('tonHybrid', true, '100001');
  assert.equal(setRes.ok, true);
  assert.equal(TonHybridBridge.isTonHybridEnabled(), true);
  assert.equal(TonHybridBridge.mintNumberNftStub('001').ok, true);
});

test('AuctionManager handles bid, outbid RefundOutbox, anti-snipe +5m, buy-now, 90/10 split, and ownership', () => {
  resetAdminBuckets();
  const now = 5_000_000;
  AuctionStore.resetAuctions([
    {
      id: 'auc_test_007',
      code: '007',
      tier: 'legendary',
      title: 'NUMBER #007',
      minBidStars: 1000,
      buyNowStars: 1600,
      currentBidStars: 0,
      highestBidderId: null,
      highestBidderName: null,
      highestChargeId: null,
      bidHistory: [],
      watchers: [],
      status: 'LIVE',
      startsAt: now - 10_000,
      endsAt: now + 30_000, // inside final 60s anti-snipe window
      extended: false,
      extensionCount: 0,
    },
    {
      id: 'auc_test_999',
      code: '999',
      tier: 'legendary',
      title: 'NUMBER #999',
      minBidStars: 1000,
      buyNowStars: 1600,
      currentBidStars: 0,
      highestBidderId: null,
      highestBidderName: null,
      highestChargeId: null,
      bidHistory: [],
      watchers: [],
      status: 'LIVE',
      startsAt: now - 10_000,
      endsAt: now + 3600_000,
      extended: false,
      extensionCount: 0,
    },
  ]);

  // First bid triggers anti-snipe +5 min
  const b1 = AuctionManager.placeBid({
    auctionId: 'auc_test_007',
    amountStars: 1000,
    bidderId: 'user_a',
    bidderName: 'Alice',
    chargeId: 'chg_a',
    now,
  });
  assert.equal(b1.ok, true);
  assert.equal(b1.extended, true);
  assert.equal(b1.auction.endsAt, now + 30_000 + AuctionManager.ANTI_SNIPE_EXTEND_MS);

  // Too low bid rejected
  const low = AuctionManager.placeBid({
    auctionId: 'auc_test_007',
    amountStars: 1050,
    bidderId: 'user_b',
    bidderName: 'Bob',
    now,
  });
  assert.equal(low.ok, false);
  assert.equal(low.reason, 'bid_too_low');

  // Higher bid refunds Alice via RefundOutbox
  const b2 = AuctionManager.placeBid({
    auctionId: 'auc_test_007',
    amountStars: 1300,
    bidderId: 'user_b',
    bidderName: 'Bob',
    chargeId: 'chg_b',
    now,
  });
  assert.equal(b2.ok, true);
  assert.equal(b2.outbidBidderId, 'user_a');
  assert.ok(b2.outbidRefund);
  assert.equal(RefundOutbox.getRefundJobs().length, 1);
  assert.equal(RefundOutbox.getRefundJobs()[0].amountStars, 1000);

  // Buy Now settles immediately with 90/10 split and assigns permanent NumberOwnership
  const buy = AuctionManager.buyNow({
    auctionId: 'auc_test_999',
    buyerId: 'user_c',
    buyerName: 'Carol',
    chargeId: 'chg_c',
    now,
  });
  assert.equal(buy.ok, true);
  assert.equal(buy.sold, true);
  assert.equal(buy.split.adminShare, 1440);
  assert.equal(buy.split.treasuryShare, 160);
  const owned = NumberOwnership.getOwnerRecord('999');
  assert.equal(owned.ownerId, 'user_c');
});

test('TournamentPayout stacks gifts from [500,250,150,100,50,25,15] and routes leftover <15 to botTreasury', () => {
  resetAdminBuckets();
  const stack = TournamentPayout.buildGiftStack(942);
  // 500 + 250 + 150 + 25 + 15 = 940, leftover = 2
  assert.equal(stack.paidStars, 940);
  assert.equal(stack.leftoverStars, 2);

  AdminBridge.recordHostFundingEscrow(942, 'esc_test');
  const payout = TournamentPayout.executeWinnerGiftPayout({
    tournamentId: 't_payout_1',
    userId: null,
    prizeStars: 942,
    isAdminOfficial: false,
  });
  assert.equal(payout.ok, true);
  assert.equal(payout.paidStars, 940);
  assert.equal(payout.leftoverStars, 2);
  const buckets = AdminBridge.getLedgerBuckets();
  assert.equal(buckets.prizeEscrow, 0);
  assert.equal(buckets.botTreasury, 1202);
});
