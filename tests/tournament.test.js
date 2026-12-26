/**
 * tournament.test.js — Deterministic Node unit tests for PIXEL SQUID Tournament
 * & Competitive Hosting System modules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { TOURNAMENT_TIERS } from '../src/config/tournamentConstants.js';
import { Economy } from '../src/state/Economy.js';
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

test('TournamentTiers validates tier caps, host fees, and prize splits', () => {
  assert.equal(TOURNAMENT_TIERS.MICRO.hostFee, 0);
  assert.equal(TOURNAMENT_TIERS.SMALL.hostFee, 25);
  assert.equal(TOURNAMENT_TIERS.MEDIUM.hostFee, 50);
  assert.equal(TOURNAMENT_TIERS.MEGA.hostFee, 100);

  assert.equal(clampTierMaxPlayers('MICRO', 999), 50);
  assert.equal(clampTierMaxPlayers('MICRO', 2), 10);
  assert.equal(clampTierMaxPlayers('MEGA', 400), 400);

  const pool = computeTournamentPool(10, 20, 0);
  assert.equal(pool, 180);

  const top3 = computePrizeBreakdown(1000, 'top3');
  assert.equal(top3.length, 3);
  assert.equal(top3[0].prize, 500);
  assert.equal(top3[1].prize, 300);
  assert.equal(top3[2].prize, 200);

  const top10 = computePrizeBreakdown(550, 'top10');
  assert.equal(top10.length, 10);
  assert.equal(top10[0].prize > top10[9].prize, true);
});

test('TournamentCode generates codes and parses deep links with optional password', () => {
  const rng = makeRng(99);
  const tid = generateTournamentId(rng);
  const pw = generatePasswordCode(6, rng);
  assert.equal(tid.length, 6);
  assert.equal(pw.length, 6);
  assert.equal(isValidPasswordFormat(pw), true);
  assert.equal(isValidPasswordFormat('AB'), false);

  assert.equal(
    buildDisplayInviteLink('ABC123', 'K7M3P9'),
    't.me/YourBot/app?startapp=tourney_ABC123?code=K7M3P9'
  );

  const p1 = parseTournamentDeepLink('?startapp=tourney_ABC123');
  assert.deepEqual(p1, { tournamentId: 'ABC123', code: null });

  const p2 = parseTournamentDeepLink('?startapp=tourney_PRIV88?code=K7M3P9');
  assert.deepEqual(p2, { tournamentId: 'PRIV88', code: 'K7M3P9' });

  const p3 = parseTournamentDeepLink('', 'tourney_PRIV88_K7M3P9');
  assert.deepEqual(p3, { tournamentId: 'PRIV88', code: 'K7M3P9' });
});

test('TournamentManager enforces private feed isolation, host fee, password 3-attempt cooldown, and 100% cancel refund', () => {
  TournamentStore.resetToSeed();
  Economy.setBalance(200);

  // Public feed never exposes seeded private room PRIV88
  const publicFeed = TournamentManager.getPublicTournaments();
  assert.equal(publicFeed.some((t) => t.id === 'PRIV88'), false);
  assert.equal(publicFeed.length >= 4, true);

  // Private room requires password, triggers 10s cooldown after 3 wrong tries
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
  // After 10s cooldown expires, valid password succeeds
  assert.equal(
    TournamentManager.verifyPassword('PRIV88', 'K7M3P9', t0 + 10300).ok,
    true
  );

  // Create SMALL tournament (hostFee 25 $CLICK) -> deducts 25
  const createRes = TournamentManager.createTournament({
    name: 'Squad Cup',
    tier: 'SMALL',
    games: ['red_light_classic', 'rhythm_sprint_classic'],
    entryFee: 15,
    prizeSplit: 'top3',
    maxPlayers: 64,
    visibility: 'private',
    requirePassword: true,
    password: 'PASS99',
  });
  assert.equal(createRes.ok, true);
  assert.equal(Economy.getBalance(), 175);
  assert.equal(
    TournamentManager.getPublicTournaments().some((t) => t.id === createRes.tournament.id),
    false
  );

  // Cancel -> 100% refund restores balance to 200
  const cancelRes = TournamentManager.cancelTournament(createRes.tournament.id);
  assert.equal(cancelRes.refunded, 25);
  assert.equal(Economy.getBalance(), 200);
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

test('TournamentManager progresses rounds through Red Light & Rhythm Sprint and generates Top 10 standings', () => {
  TournamentStore.resetToSeed();
  Economy.setBalance(100);

  const startRes = TournamentManager.startTournament('SQD101');
  assert.equal(startRes.ok, true);
  assert.equal(Economy.getBalance(), 90); // 10 $CLICK entry deducted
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
  assert.ok(Economy.getBalance() > 90);
});
