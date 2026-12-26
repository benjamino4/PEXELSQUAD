/**
 * TournamentManager.js — Coordinates tournament creation, entry/host fee
 * deductions & refunds via Economy, password verification with cooldown,
 * live lobby participation, active tournament match progression, and Top 10 results.
 */

import {
  ENTRY_FEE_OPTIONS,
  PASSWORD_COOLDOWN_MS,
  PASSWORD_MAX_ATTEMPTS,
  PRIZE_SPLITS,
} from '../config/tournamentConstants.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import {
  generatePasswordCode,
  generateTournamentId,
  isValidPasswordFormat,
  sanitizePasswordInput,
} from './TournamentCode.js';
import { TournamentStore } from './TournamentStore.js';
import {
  buildArenaRoundSpec,
  clampTierMaxPlayers,
  computePrizeBreakdown,
  computeTournamentPool,
  getAllowedGamesForTier,
  getTierConfig,
} from './TournamentTiers.js';

let activeSession = null;

export const TournamentManager = {
  getPublicTournaments() {
    return TournamentStore.getPublicFeed();
  },

  getMyTournaments() {
    return TournamentStore.getMyTournaments(GameState.playerName);
  },

  getPrivateTournaments() {
    return TournamentStore.getPrivateList(GameState.playerName);
  },

  getTournament(id) {
    return TournamentStore.getById(id);
  },

  getTemplates() {
    return TournamentStore.getTemplates();
  },

  saveTemplate(draft) {
    const cleanName = String(draft.name || '').trim() || `${draft.tier || 'MICRO'} Template`;
    return TournamentStore.saveTemplate({
      name: cleanName,
      tier: draft.tier || 'MICRO',
      games: Array.isArray(draft.games) ? [...draft.games] : ['red_light_classic', 'rhythm_sprint_classic'],
      entryFee: Number(draft.entryFee) || 10,
      prizeSplit: draft.prizeSplit || 'top3',
      maxPlayers: clampTierMaxPlayers(draft.tier || 'MICRO', draft.maxPlayers),
      visibility: draft.visibility || 'public',
      requirePassword: Boolean(draft.requirePassword),
    });
  },

  createTournament(draft) {
    const tierCfg = getTierConfig(draft.tier || 'MICRO');
    const hostFee = tierCfg.hostFee;
    const balance = Economy.getBalance();
    if (hostFee > 0 && balance < hostFee) {
      return {
        ok: false,
        reason: 'insufficient_host_fee',
        needed: hostFee - balance,
        hostFee,
      };
    }

    const allowed = new Set(getAllowedGamesForTier(tierCfg.id).map((g) => g.id));
    let games = Array.isArray(draft.games) ? draft.games.filter((g) => allowed.has(g)) : [];
    if (games.length < 2) {
      games = tierCfg.allowedGameIds.slice(0, 2);
    }
    games = games.slice(0, 6);

    const visibility = ['public', 'private', 'group'].includes(draft.visibility)
      ? draft.visibility
      : 'public';
    const requirePassword =
      visibility === 'private' ? Boolean(draft.requirePassword ?? true) : false;

    let password = null;
    if (requirePassword) {
      const cleaned = sanitizePasswordInput(draft.password || '');
      if (cleaned && !isValidPasswordFormat(cleaned)) {
        return { ok: false, reason: 'invalid_password_format' };
      }
      password = cleaned || generatePasswordCode(6);
    }

    if (hostFee > 0) {
      const res = Economy.deductEntryFee(hostFee);
      if (!res.ok) {
        return { ok: false, reason: 'insufficient_host_fee', hostFee };
      }
    }

    const id = generateTournamentId();
    const maxPlayers = clampTierMaxPlayers(tierCfg.id, draft.maxPlayers);
    const entryFee = ENTRY_FEE_OPTIONS.includes(Number(draft.entryFee))
      ? Number(draft.entryFee)
      : 10;
    const prizeSplit = PRIZE_SPLITS[draft.prizeSplit] ? draft.prizeSplit : 'top3';
    const name = String(draft.name || '').trim() || `${tierCfg.name} Arena Cup`;

    const hostParticipant = {
      id: 'local_host',
      name: GameState.playerName,
      number: GameState.character.number,
      config: { ...GameState.character },
      ready: true,
      isHost: true,
      isLocal: true,
      paidFee: false,
    };

    const tournament = {
      id,
      name,
      hostName: GameState.playerName,
      hostReputation: 5.0,
      tier: tierCfg.id,
      minPlayers: tierCfg.minPlayers,
      maxPlayers,
      entryFee,
      hostFee,
      hostFeePaid: hostFee,
      prizeSplit,
      visibility,
      requirePassword,
      password,
      games,
      status: 'UPCOMING',
      countdownSec: tierCfg.countdownSec,
      prizePool: computeTournamentPool(entryFee, 1, hostFee),
      participants: [hostParticipant],
      joinedByLocal: true,
      hostedByLocal: true,
      localEntryPaid: 0,
      createdAt: Date.now(),
      results: null,
    };

    TournamentStore.upsert(tournament);
    return { ok: true, tournament };
  },

  verifyPassword(tournamentId, rawCode, now = Date.now()) {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return { ok: false, reason: 'not_found' };
    if (!t.requirePassword || !t.password) return { ok: true, tournament: t };

    const lock = TournamentStore.getLockState(t.id, now);
    if (lock.lockedUntil && now < lock.lockedUntil) {
      return {
        ok: false,
        reason: 'cooldown',
        remainingMs: lock.lockedUntil - now,
      };
    }

    const attempt = sanitizePasswordInput(rawCode);
    if (attempt && attempt === t.password.toUpperCase()) {
      TournamentStore.clearPasswordLock(t.id);
      return { ok: true, tournament: t };
    }

    const nextLock = TournamentStore.recordFailedPassword(t.id, now);
    const remainingAttempts = Math.max(0, PASSWORD_MAX_ATTEMPTS - nextLock.attempts);
    return {
      ok: false,
      reason: nextLock.lockedUntil > now ? 'cooldown' : 'invalid',
      attempts: nextLock.attempts,
      remainingAttempts,
      remainingMs: nextLock.lockedUntil ? nextLock.lockedUntil - now : PASSWORD_COOLDOWN_MS,
    };
  },

  needsPasswordToOpen(tournament, suppliedCode = null) {
    if (!tournament) return false;
    if (tournament.hostedByLocal || tournament.joinedByLocal) return false;
    if (!tournament.requirePassword || !tournament.password) return false;
    if (suppliedCode && sanitizePasswordInput(suppliedCode) === tournament.password.toUpperCase()) {
      return false;
    }
    return true;
  },

  joinTournament(tournamentId, suppliedCode = null) {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return { ok: false, reason: 'not_found' };
    if (t.status === 'ENDED' || t.status === 'CANCELLED') {
      return { ok: false, reason: 'ended' };
    }

    // Check password gate if private & not already joined/hosted
    if (this.needsPasswordToOpen(t, suppliedCode)) {
      if (!suppliedCode) {
        return { ok: false, reason: 'password_required', tournament: t };
      }
      const pwRes = this.verifyPassword(t.id, suppliedCode);
      if (!pwRes.ok) return pwRes;
    }

    const existing = t.participants.find((p) => p.isLocal);
    if (existing) {
      return { ok: true, alreadyJoined: true, tournament: t };
    }

    if (t.participants.length >= t.maxPlayers) {
      return { ok: false, reason: 'full' };
    }

    if (t.entryFee > 0) {
      const feeRes = Economy.deductEntryFee(t.entryFee);
      if (!feeRes.ok) {
        return {
          ok: false,
          reason: 'insufficient_entry',
          needed: t.entryFee - feeRes.balance,
          entryFee: t.entryFee,
        };
      }
    }

    const localEntry = {
      id: 'local_player',
      name: GameState.playerName,
      number: GameState.character.number,
      config: { ...GameState.character },
      ready: true,
      isHost: false,
      isLocal: true,
      paidFee: true,
    };

    t.participants.push(localEntry);
    t.joinedByLocal = true;
    t.localEntryPaid = t.entryFee;
    t.prizePool = computeTournamentPool(t.entryFee, t.participants.length, t.hostFee);
    TournamentStore.upsert(t);

    return { ok: true, tournament: t };
  },

  toggleLocalReady(tournamentId) {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return null;
    const local = t.participants.find((p) => p.isLocal);
    if (!local) return t;
    local.ready = !local.ready;
    TournamentStore.upsert(t);
    return t;
  },

  addParticipant(tournamentId, participant) {
    const t = TournamentStore.getById(tournamentId);
    if (!t || t.participants.length >= t.maxPlayers) return t;
    t.participants.push(participant);
    t.prizePool = computeTournamentPool(t.entryFee, t.participants.length, t.hostFee);
    TournamentStore.upsert(t);
    return t;
  },

  cancelTournament(tournamentId, reason = 'Cancelled by host') {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return { ok: false, refunded: 0 };

    let refunded = 0;
    if (t.localEntryPaid > 0) {
      refunded += t.localEntryPaid;
      t.localEntryPaid = 0;
    }
    if (t.hostedByLocal && t.hostFeePaid > 0) {
      refunded += t.hostFeePaid;
      t.hostFeePaid = 0;
    }
    if (refunded > 0) {
      Economy.addClick(refunded);
    }

    t.status = 'ENDED';
    t.cancelled = true;
    t.cancelReason = reason;
    TournamentStore.upsert(t);

    if (activeSession?.tournamentId === t.id) {
      activeSession = null;
    }

    return { ok: true, refunded, tournament: t };
  },

  startTournament(tournamentId, options = {}) {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return { ok: false, reason: 'not_found' };

    if (!t.joinedByLocal && !options.spectate) {
      const joinRes = this.joinTournament(tournamentId);
      if (!joinRes.ok) return joinRes;
    }

    const fresh = TournamentStore.getById(tournamentId);
    fresh.status = 'LIVE';
    TournamentStore.upsert(fresh);

    const games = fresh.games.length >= 2 ? fresh.games : ['red_light_classic', 'rhythm_sprint_classic'];
    activeSession = {
      tournamentId: fresh.id,
      roundIndex: 0,
      games,
      spectating: Boolean(options.spectate),
      playersRemaining: Math.max(fresh.participants.length, 24),
      roundHistory: [],
      startedAt: Date.now(),
    };

    const roundSpec = buildArenaRoundSpec(games[0], 0, games.length);
    return { ok: true, tournament: fresh, session: activeSession, roundSpec };
  },

  getActiveSession() {
    return activeSession;
  },

  clearActiveSession() {
    activeSession = null;
  },

  getCurrentSessionRoundSpec() {
    if (!activeSession) return null;
    const gameId = activeSession.games[activeSession.roundIndex];
    return buildArenaRoundSpec(gameId, activeSession.roundIndex, activeSession.games.length);
  },

  /**
   * Called when an Arena round finishes inside an active tournament.
   * Returns { finished: boolean, nextRoundSpec?, tournament?, results? }.
   */
  handleArenaRoundComplete(roundOutcome) {
    if (!activeSession) return null;
    const t = TournamentStore.getById(activeSession.tournamentId);
    if (!t) {
      activeSession = null;
      return null;
    }

    const currentSpec = this.getCurrentSessionRoundSpec();
    activeSession.roundHistory.push({
      round: currentSpec.round,
      name: currentSpec.name,
      survived: Boolean(roundOutcome.survived),
      rank: roundOutcome.rank || 1,
      survivedSeconds: roundOutcome.survivedSeconds || 0,
      killedBy: roundOutcome.killedBy || null,
    });

    const survived = Boolean(roundOutcome.survived);
    const hasMoreRounds = activeSession.roundIndex < activeSession.games.length - 1;

    if ((survived || activeSession.spectating) && hasMoreRounds) {
      activeSession.roundIndex += 1;
      activeSession.playersRemaining = Math.max(
        10,
        Math.round((roundOutcome.survivorsCount || activeSession.playersRemaining * 0.55))
      );
      const nextRoundSpec = this.getCurrentSessionRoundSpec();
      return {
        finished: false,
        tournament: t,
        session: activeSession,
        nextRoundSpec,
      };
    }

    // Tournament ends for local player (either eliminated or conquered all rounds!)
    const totalRounds = activeSession.games.length;
    const localWonAll = survived && !activeSession.spectating && !hasMoreRounds;
    const breakdown = computePrizeBreakdown(t.prizePool, t.prizeSplit);

    // Build Top 10 standings using actual tournament participants
    const pool = [...t.participants];
    const localIdx = pool.findIndex((p) => p.isLocal);
    const localEntry = localIdx >= 0 ? pool.splice(localIdx, 1)[0] : null;

    // Sort mock bots deterministically by number + id
    pool.sort((a, b) => (b.number || 0) - (a.number || 0));

    let localFinalRank;
    if (localWonAll) {
      localFinalRank = 1;
    } else if (activeSession.spectating) {
      localFinalRank = null;
    } else {
      const roundProgress = (activeSession.roundIndex + 1) / totalRounds;
      const estimatedRank = Math.max(
        2,
        Math.min(
          t.participants.length,
          Math.round((1 - roundProgress * 0.65) * Math.min(25, t.participants.length))
        )
      );
      localFinalRank = estimatedRank;
    }

    const standings = [];
    for (let rank = 1; rank <= 10; rank++) {
      const prizeInfo = breakdown.find((b) => b.rank === rank);
      const prize = prizeInfo ? prizeInfo.prize : 0;

      if (localEntry && localFinalRank === rank) {
        standings.push({
          rank,
          name: localEntry.name,
          number: localEntry.number,
          config: localEntry.config,
          isLocal: true,
          prize,
        });
      } else {
        const bot = pool.shift() || {
          name: `Runner_${rank * 17}`,
          number: (rank * 9) % 99 || 1,
          config: GameState.character,
        };
        standings.push({
          rank,
          name: bot.name,
          number: bot.number,
          config: bot.config,
          isLocal: false,
          prize,
        });
      }
    }

    const localStanding = standings.find((s) => s.isLocal);
    const localPrize = localStanding ? localStanding.prize : 0;
    if (localPrize > 0) {
      Economy.addClick(localPrize);
    }

    const xpEarned = localWonAll ? 250 : 60 + activeSession.roundIndex * 40;
    GameState.stats.gamesPlayed += 1;
    GameState.stats.xp += xpEarned;
    if (localWonAll) GameState.stats.seasonsWon += 1;
    GameState.emit();

    const results = {
      tournamentId: t.id,
      tournamentName: t.name,
      tier: t.tier,
      totalPlayers: t.participants.length,
      prizePool: t.prizePool,
      prizeSplit: t.prizeSplit,
      localWonAll,
      spectating: activeSession.spectating,
      localRank: localFinalRank || (roundOutcome.rank || 12),
      localPrize,
      xpEarned,
      killedBy: survived ? null : roundOutcome.killedBy || 'Eliminated',
      roundsPlayed: activeSession.roundIndex + 1,
      totalRounds,
      standings,
      breakdown,
      completedAt: Date.now(),
    };

    t.status = 'ENDED';
    t.results = results;
    TournamentStore.upsert(t);
    activeSession = null;

    return {
      finished: true,
      tournament: t,
      results,
    };
  },
};
