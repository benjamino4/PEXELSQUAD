/**
 * tournament.test.js — Deterministic Node unit tests for PIXEL SQUID Stars (XTR)
 * Tournament tiers, Gift payouts, pool accounting, private rooms, and scheduler.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { TOURNAMENT_TIERS } from '../src/config/tournamentConstants.js';
import { Economy } from '../src/state/Economy.js';
import {
  getBotStarsBalance,
  getPendingPayouts,
  getRefundOutbox,
  retryPendingPayouts,
  sendWinnerGifts,
  setBotStarsBalance,
} from '../src/tournament/TelegramStars.js';
import {
  buildDisplayInviteLink,
  generatePasswordCode,
  generateTournamentId,
  isValidPasswordFormat,
  parseTournamentDeepLink,
} from '../src/tournament/TournamentCode.js';
import { TournamentManager } from '../src/tournament/TournamentManager.js';
import {
  createTournamentScheduler,
  getCountdownPhase,
} from '../src/tournament/TournamentScheduler.js';
import { TournamentStore } from '../src/tournament/TournamentStore.js';
import {
  clampTierMaxPlayers,
  computeBestRatioSplit,
  computeGiftStack,
  computePoolAccounting,
  computePrizeBreakdown,
  computeTournamentPool,
} from '../src/tournament/TournamentTiers.js';

function makeRng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('TournamentTiers validates exact 8 Stars tiers, pool accounting, gift stack, and splits', () => {
  assert.equal(TOURNAMENT_TIERS.T2_10.hostFeeStars, 0);
  assert.equal(TOURNAMENT_TIERS.T10_50.hostFeeStars, 20);
  assert.equal(TOURNAMENT_TIERS.T50_100.hostFeeStars, 40);
  assert.equal(TOURNAMENT_TIERS.T100_200.hostFeeStars, 60);
  assert.equal(TOURNAMENT_TIERS.T200_300.hostFeeStars, 80);
  assert.equal(TOURNAMENT_TIERS.T300_400.hostFeeStars, 100);
  assert.equal(TOURNAMENT_TIERS.T400_500.hostFeeStars, 120);
  assert.equal(TOURNAMENT_TIERS.T500_1000.hostFeeStars, 200);

  assert.equal(clampTierMaxPlayers('T2_10', 999), 10);
  assert.equal(clampTierMaxPlayers('T2_10', 1), 2);
  assert.equal(clampTierMaxPlayers('T400_500', 420), 420);

  const pool = computeTournamentPool(10, 20, 50);
  assert.equal(pool, 250);

  const acct = computePoolAccounting(1000);
  assert.equal(acct.totalPool, 1000);
  assert.equal(acct.treasury, 100);
  assert.equal(acct.winnersTotal, 900);
  assert.equal(acct.hostCommission, 0);

  const stack450 = computeGiftStack(450);
  assert.deepEqual(stack450.gifts, [250, 150, 50]);
  assert.equal(stack450.leftover, 0);

  const top3 = computePrizeBreakdown(1000, 'top3');
  assert.equal(top3.length, 3);
  assert.equal(top3[0].prize, 500);
  assert.equal(top3[1].prize, 300);
  assert.equal(top3[2].prize, 200);

  const top10 = computePrizeBreakdown(550, 'top10');
  assert.equal(top10.length, 10);
  assert.equal(top10[0].prize > top10[9].prize, true);

  const best = computeBestRatioSplit(900, 3);
  assert.equal(best.pcts.reduce((a, b) => a + b, 0), 100);
  assert.equal(best.pcts.length, 3);
});

test('TournamentCode generates codes and parses deep links using &code= format', () => {
  const rng = makeRng(99);
  const tid = generateTournamentId(rng);
  const pw = generatePasswordCode(6, rng);
  assert.equal(tid.length, 6);
  assert.equal(pw.length, 6);
  assert.equal(isValidPasswordFormat(pw), true);
  assert.equal(isValidPasswordFormat('AB'), false);

  assert.equal(
    buildDisplayInviteLink('ABC123', 'K7M3P9'),
    't.me/YourBot/app?startapp=tourney_ABC123&code=K7M3P9'
  );

  const p1 = parseTournamentDeepLink('?startapp=tourney_ABC123');
  assert.deepEqual(p1, { tournamentId: 'ABC123', code: null });

  const p2 = parseTournamentDeepLink('?startapp=tourney_PRIV88&code=K7M3P9');
  assert.deepEqual(p2, { tournamentId: 'PRIV88', code: 'K7M3P9' });

  const p3 = parseTournamentDeepLink('', 'tourney_PRIV88_K7M3P9');
  assert.deepEqual(p3, { tournamentId: 'PRIV88', code: 'K7M3P9' });
});

test('TournamentManager enforces private feed isolation, Stars host fee + funding, cooldown, and 100% Stars refund', () => {
  TournamentStore.resetToSeed();
  Economy.setAdmin(false);
  setBotStarsBalance(5000);

  const publicFeed = TournamentManager.getPublicTournaments();
  assert.equal(publicFeed.some((t) => t.id === 'PRIV88'), false);
  assert.equal(publicFeed.length >= 4, true);

  const priv = TournamentStore.getById('PRIV88');
  assert.equal(TournamentManager.needsPasswordToOpen(priv), true);

  const t0 = 1_000_000;
  assert.equal(TournamentManager.verifyPassword('PRIV88', 'BAD1', t0).reason, 'invalid');
  assert.equal(TournamentManager.verifyPassword('PRIV88', 'BAD2', t0 + 100).reason, 'invalid');
  const third = TournamentManager.verifyPassword('PRIV88', 'BAD3', t0 + 200);
  assert.equal(third.reason, 'cooldown');
  assert.equal(
    TournamentManager.verifyPassword('PRIV88', 'K7M3P9', t0 + 1000).reason,
    'cooldown'
  );
  assert.equal(
    TournamentManager.verifyPassword('PRIV88', 'K7M3P9', t0 + 10300).ok,
    true
  );

  // Create T10_50 tournament (20 host fee + 50 host funding = 70 Stars deducted)
  const createRes = TournamentManager.createTournament({
    name: 'Squad Cup',
    tier: 'T10_50',
    games: ['red_light_classic', 'rhythm_sprint_classic'],
    entryFee: 15,
    hostFundedStars: 50,
    expectedPlayers: 30,
    prizeSplit: 'top3',
    maxPlayers: 40,
    visibility: 'private',
    requirePassword: true,
    password: 'PASS99',
  });
  assert.equal(createRes.ok, true);
  assert.equal(createRes.tournament.prizePool, 500);
  assert.equal(
    TournamentManager.getPublicTournaments().some((t) => t.id === createRes.tournament.id),
    false
  );

  // Cancel -> 100% full-only Stars refund queued in RefundOutbox
  const cancelRes = TournamentManager.cancelTournament(createRes.tournament.id);
  assert.equal(cancelRes.refunded, 70);
  assert.equal(getRefundOutbox()[0].refundType, 'FULL_ONLY');
  assert.equal(getRefundOutbox()[0].amountStars, 70);
});

test('TelegramStars records Gift Inbox placeholder without Telegram ID and queues payouts when bot balance is low', () => {
  setBotStarsBalance(100);

  // No Telegram ID -> recorded in Gift Inbox placeholder (no stored Stars wallet!)
  const mockRes = sendWinnerGifts(null, [{ price: 50, count: 2 }], { tournamentId: 'T1' });
  assert.equal(mockRes.ok, true);
  assert.equal(mockRes.status, 'GIFT_INBOX_RECORDED');
  assert.equal(mockRes.totalStars, 100);

  // Insufficient bot balance -> queues PAYOUT_PENDING
  const pendingRes = sendWinnerGifts('tg_12345', [{ price: 250, count: 1 }], { tournamentId: 'T2' });
  assert.equal(pendingRes.ok, false);
  assert.equal(pendingRes.status, 'PAYOUT_PENDING');
  assert.equal(getPendingPayouts().length >= 1, true);

  // Top up bot balance & retry -> clears pending queue
  setBotStarsBalance(1000);
  const retry = retryPendingPayouts();
  assert.equal(retry.sent >= 1, true);
  assert.equal(retry.remaining, 0);
  assert.ok(getBotStarsBalance() < 1000);
});

test('TournamentScheduler colors countdown green>yellow>red, streams mock joins, and auto-cancels <5 players', () => {
  assert.equal(getCountdownPhase(12), 'green');
  assert.equal(getCountdownPhase(6), 'yellow');
  assert.equal(getCountdownPhase(2), 'red');

  const schedShort = createTournamentScheduler(
    { minPlayers: 5, maxPlayers: 20, countdownSec: 2 },
    { rng: makeRng(5) }
  );
  assert.equal(schedShort.tickSecond(3).action, 'tick');
  assert.equal(schedShort.tickSecond(3).action, 'cancel');

  const schedOk = createTournamentScheduler(
    { minPlayers: 5, maxPlayers: 20, countdownSec: 2 },
    { rng: makeRng(5) }
  );
  const join1 = schedOk.stepMockJoins(2000, 1, 20);
  assert.ok(join1 !== null && join1.config);
  assert.equal(schedOk.tickSecond(6).action, 'tick');
  assert.equal(schedOk.tickSecond(6).action, 'start');
});

test('TournamentManager progresses rounds through Red Light & Rhythm Sprint and pays winner Gifts/Stars', () => {
  TournamentStore.resetToSeed();
  setBotStarsBalance(10000);

  const startRes = TournamentManager.startTournament('SQD101');
  assert.equal(startRes.ok, true);
  assert.equal(startRes.roundSpec.gameId, 'red_light');

  const r1 = TournamentManager.handleArenaRoundComplete({
    survived: true,
    rank: 2,
    survivorsCount: 16,
    survivedSeconds: 14.2,
  });
  assert.equal(r1.finished, false);
  assert.equal(r1.nextRoundSpec.gameId, 'rhythm_sprint');

  const r2 = TournamentManager.handleArenaRoundComplete({
    survived: true,
    rank: 1,
    survivorsCount: 8,
    survivedSeconds: 19.4,
  });
  assert.equal(r2.finished, true);
  assert.equal(r2.results.localWonAll, true);
  assert.equal(r2.results.standings.length, 10);
  assert.ok(r2.results.localPrize > 0);
  assert.equal(r2.results.accounting.hostCommission, 0);
  assert.ok(Economy.getGiftInbox().length >= 1);
});
