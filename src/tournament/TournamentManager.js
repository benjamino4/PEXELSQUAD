/**
 * TournamentManager.js — Coordinates Telegram Stars (XTR) tournament creation,
 * host-funded prize pools, entry deductions, refunds, password verification
 * with 3-attempt cooldown, round progression, transparent pool accounting
 * (10% treasury / 90% winners / 0% host commission), and automatic Gift payouts.
 */

import { AdminBridge } from '../admin/AdminBridge.js';
import {
  ENTRY_FEE_OPTIONS,
  HOST_FUNDING_OPTIONS,
  PASSWORD_COOLDOWN_MS,
  PASSWORD_MAX_ATTEMPTS,
  PRIZE_SPLITS,
} from '../config/tournamentConstants.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import {
  refundTournament as refundStarsTournament,
} from './TelegramStars.js';
import { TournamentPayout } from './TournamentPayout.js';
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
  computePoolAccounting,
  computePrizeBreakdown,
  computeTournamentPool,
  getAllowedGamesForTier,
  getTierConfig,
  validateCustomPcts,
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
    const cleanName = String(draft.name || '').trim() || `${draft.tier || 'T2_10'} Template`;
    return TournamentStore.saveTemplate({
      name: cleanName,
      tier: draft.tier || 'T2_10',
      games: Array.isArray(draft.games) ? [...draft.games] : ['red_light_classic', 'rhythm_sprint_classic'],
      entryFee: Number(draft.entryFee) || 0,
      hostFundedStars: Number(draft.hostFundedStars) || 0,
      expectedPlayers: clampTierMaxPlayers(draft.tier || 'T2_10', draft.expectedPlayers || draft.maxPlayers),
      prizeSplit: draft.prizeSplit || 'top3',
      customPcts: Array.isArray(draft.customPcts) ? [...draft.customPcts] : null,
      maxPlayers: clampTierMaxPlayers(draft.tier || 'T2_10', draft.maxPlayers),
      visibility: draft.visibility || 'public',
      requirePassword: Boolean(draft.requirePassword),
    });
  },

  createTournament(draft) {
    const tierCfg = getTierConfig(draft.tier || 'T2_10');
    const isAdminOfficial = Boolean(draft.isAdminOfficial && Economy.isAdmin());
    const currency = isAdminOfficial ? 'CLICK' : 'XTR';

    const hostFee = isAdminOfficial ? 0 : tierCfg.hostFeeStars;
    const hostFundedStars = HOST_FUNDING_OPTIONS.includes(Number(draft.hostFundedStars))
      ? Number(draft.hostFundedStars)
      : Math.max(0, Math.floor(Number(draft.hostFundedStars) || 0));

    const totalUpfrontStars = hostFee + (isAdminOfficial ? 0 : hostFundedStars);

    const allowed = new Set(getAllowedGamesForTier(tierCfg.id).map((g) => g.id));
    let games = Array.isArray(draft.games) ? draft.games.filter((g) => allowed.has(g)) : [];
    if (games.length < 2) {
      games = tierCfg.allowedGameIds.slice(0, 2);
    }
    games = games.slice(0, 6);

    const visibility = draft.visibility === 'private' ? 'private' : 'public';
    const requirePassword = visibility === 'private';

    let password = null;
    if (requirePassword) {
      const cleaned = sanitizePasswordInput(draft.password || '');
      if (cleaned && !isValidPasswordFormat(cleaned)) {
        return { ok: false, reason: 'invalid_password_format' };
      }
      password = cleaned || generatePasswordCode(6);
    }

    const prizeSplit = PRIZE_SPLITS[draft.prizeSplit] ? draft.prizeSplit : 'top3';
    let customPcts = null;
    if (prizeSplit === 'custom') {
      const v = validateCustomPcts(draft.customPcts);
      if (!v.valid) {
        return { ok: false, reason: 'invalid_custom_pcts', sum: v.sum };
      }
      customPcts = v.pcts;
    }

    const id = generateTournamentId();

    // Direct XTR invoice confirmed prior to createTournament; record 100% host funding in escrow
    if (!isAdminOfficial && totalUpfrontStars > 0) {
      if (hostFundedStars > 0) {
        AdminBridge.recordHostFundingEscrow(hostFundedStars, `host_fund:${id}`);
      }
      Economy.recordTransaction({
        type: 'tournament_host',
        currency: 'XTR',
        amount: -totalUpfrontStars,
        desc: `Hosted tournament (${draft.name || 'Tournament'})`,
      });
    }
    const maxPlayers = clampTierMaxPlayers(tierCfg.id, draft.maxPlayers || tierCfg.defaultMaxPlayers);
    const expectedPlayers = clampTierMaxPlayers(tierCfg.id, draft.expectedPlayers || maxPlayers);
    const entryFee = ENTRY_FEE_OPTIONS.includes(Number(draft.entryFee))
      ? Number(draft.entryFee)
      : 0;
    const name = String(draft.name || '').trim() || `${tierCfg.name} Cup`;

    const projectedPool = computeTournamentPool(entryFee, expectedPlayers, hostFundedStars);
    const accounting = computePoolAccounting(projectedPool);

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
      expectedPlayers,
      entryFee,
      hostFee,
      hostFeePaid: hostFee,
      hostFundedStars,
      hostFundedPaid: isAdminOfficial ? 0 : hostFundedStars,
      prizeSplit,
      customPcts,
      visibility,
      requirePassword,
      password,
      games,
      status: 'UPCOMING',
      countdownSec: tierCfg.countdownSec,
      prizePool: projectedPool,
      accounting,
      currency,
      isAdminOfficial,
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

    const isOfficialClick = Boolean(t.isAdminOfficial && t.currency === 'CLICK');
    if (t.entryFee > 0 && !isOfficialClick) {
      // 10% admin cut immediately at registration time; 90% into prize escrow
      AdminBridge.recordRegistrationEntryCut(t.entryFee, `entry_cut:${t.id}:local`);
      Economy.recordTransaction({
        type: 'tournament_entry',
        currency: 'XTR',
        amount: -t.entryFee,
        desc: `Joined ${t.name}`,
      });
    }

    const localEntry = {
      id: 'local_player',
      name: GameState.playerName,
      number: GameState.character.number,
      config: { ...GameState.character },
      ready: true,
      isHost: false,
      isLocal: true,
      paidFee: t.entryFee > 0,
    };

    t.participants.push(localEntry);
    t.joinedByLocal = true;
    t.localEntryPaid = isOfficialClick ? 0 : t.entryFee;
    const totalPool = computeTournamentPool(t.entryFee, t.participants.length, t.hostFundedStars || 0);
    t.prizePool = totalPool;
    t.accounting = computePoolAccounting(totalPool);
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
    const totalPool = computeTournamentPool(t.entryFee, t.participants.length, t.hostFundedStars || 0);
    t.prizePool = totalPool;
    t.accounting = computePoolAccounting(totalPool);
    TournamentStore.upsert(t);
    return t;
  },

  cancelTournament(tournamentId, reason = 'Cancelled by host') {
    const t = TournamentStore.getById(tournamentId);
    if (!t) return { ok: false, refunded: 0 };

    let refunded = 0;
    let clawbackAdmin = 0;
    let clawbackEscrow = 0;
    if (t.localEntryPaid > 0) {
      const cut = Math.floor(t.localEntryPaid * 0.1);
      clawbackAdmin += cut;
      clawbackEscrow += t.localEntryPaid - cut;
      refunded += t.localEntryPaid;
      t.localEntryPaid = 0;
    }
    if (t.hostedByLocal && t.hostFeePaid > 0) {
      refunded += t.hostFeePaid;
      t.hostFeePaid = 0;
    }
    if (t.hostedByLocal && t.hostFundedPaid > 0) {
      clawbackEscrow += t.hostFundedPaid;
      refunded += t.hostFundedPaid;
      t.hostFundedPaid = 0;
    }
    if (refunded > 0) {
      AdminBridge.clawbackTournamentRefund(clawbackAdmin, clawbackEscrow, refunded);
      refundStarsTournament(t.id, refunded);
    }

    t.status = 'ENDED';
    t.cancelled = true;
    t.cancelReason = reason;
    TournamentStore.upsert(t);

    if (activeSession?.tournamentId === t.id) {
      activeSession = null;
    }

    return { ok: true, refunded, currency: t.currency || 'XTR', tournament: t };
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
        Math.round(roundOutcome.survivorsCount || activeSession.playersRemaining * 0.55)
      );
      const nextRoundSpec = this.getCurrentSessionRoundSpec();
      return {
        finished: false,
        tournament: t,
        session: activeSession,
        nextRoundSpec,
      };
    }

    const totalRounds = activeSession.games.length;
    const localWonAll = survived && !activeSession.spectating && !hasMoreRounds;
    const totalPool = computeTournamentPool(
      t.entryFee,
      t.participants.length,
      t.hostFundedStars || 0
    );
    const accounting = computePoolAccounting(totalPool);
    const breakdown = computePrizeBreakdown(
      accounting.winnersTotal,
      t.prizeSplit,
      t.customPcts
    );

    const pool = [...t.participants];
    const localIdx = pool.findIndex((p) => p.isLocal);
    const localEntry = localIdx >= 0 ? pool.splice(localIdx, 1)[0] : null;
    pool.sort((a, b) => (b.number || 0) - (a.number || 0));

    let localFinalRank;
    if (localWonAll) {
      localFinalRank = 1;
    } else if (activeSession.spectating) {
      localFinalRank = null;
    } else {
      const roundProgress = (activeSession.roundIndex + 1) / totalRounds;
      localFinalRank = Math.max(
        2,
        Math.min(
          t.participants.length,
          Math.round((1 - roundProgress * 0.65) * Math.min(25, t.participants.length))
        )
      );
    }

    const standings = [];
    for (let rank = 1; rank <= 10; rank++) {
      const prizeInfo = breakdown.find((b) => b.rank === rank);
      const prize = prizeInfo ? prizeInfo.prize : 0;
      const gifts = prizeInfo ? prizeInfo.groupedGifts : [];
      const leftover = prizeInfo ? prizeInfo.leftover : 0;

      if (localEntry && localFinalRank === rank) {
        standings.push({
          rank,
          name: localEntry.name,
          number: localEntry.number,
          config: localEntry.config,
          isLocal: true,
          prize,
          gifts,
          leftover,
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
          gifts,
          leftover,
        });
      }
    }

    const localStanding = standings.find((s) => s.isLocal);
    const localPrize = localStanding ? localStanding.prize : 0;
    let payoutResult = null;
    let cosmeticDrop = null;

    if (localPrize > 0) {
      if (t.isAdminOfficial && t.currency === 'CLICK') {
        // Admin official tournament ONLY: may reward $CLICK + admin-themed exclusive cosmetic/emote
        Economy.addClick(localPrize);
        Inventory.logTransaction({
          type: 'admin_tournament',
          currency: 'click',
          amount: localPrize,
          desc: `Won ${t.name} (Official)`,
        });
        const adminPool = ['emote_taunt_slow', 'trail_violet', 'banner_mythic', 'suit_purple'];
        const pickId = adminPool[Math.floor(Math.random() * adminPool.length)];
        const g = Inventory.grantItem(pickId, { source: 'admin_official', allowDuplicate: true });
        if (g.ok) cosmeticDrop = g.item;
        payoutResult = { ok: true, status: 'CLICK_CREDITED', totalStars: 0, gifts: [], cosmeticDrop };
      } else {
        // Custom host tournament: ONLY Stars / Telegram Gifts / optional cosmetic drop. NEVER $CLICK.
        payoutResult = TournamentPayout.executeWinnerGiftPayout({
          tournamentId: t.id,
          userId: GameState.telegramId,
          prizeStars: localPrize,
          isAdminOfficial: false,
        });
        const giftStack = payoutResult.gifts || [];
        if (localWonAll) {
          const dropPool = ['banner_striped_green', 'emote_gg_thumbs', 'emote_spec_clap', 'trail_green'];
          const dropId = dropPool[Math.floor(Math.random() * dropPool.length)];
          const g = Inventory.grantItem(dropId, { source: 'custom_tournament_drop', allowDuplicate: true });
          if (g.ok) cosmeticDrop = g.item;
        }
        GameState.stats.giftsWon = (GameState.stats.giftsWon || 0) + giftStack.reduce((s, g) => s + g.count, 0);
      }
    }

    const xpEarned = localWonAll ? 250 : 60 + activeSession.roundIndex * 40;
    GameState.stats.gamesPlayed += 1;
    GameState.stats.xp += xpEarned;
    if (localWonAll) GameState.stats.seasonsWon += 1;
    AdminBridge.incrementCompletedTournamentsCount();
    GameState.emit();

    const results = {
      tournamentId: t.id,
      tournamentName: t.name,
      tier: t.tier,
      currency: t.currency || 'XTR',
      isAdminOfficial: Boolean(t.isAdminOfficial),
      totalPlayers: t.participants.length,
      prizePool: totalPool,
      accounting,
      hostFundedStars: t.hostFundedStars || 0,
      prizeSplit: t.prizeSplit,
      localWonAll,
      spectating: activeSession.spectating,
      localRank: localFinalRank || (roundOutcome.rank || 12),
      localPrize,
      localGifts: localStanding?.gifts || [],
      localLeftover: localStanding?.leftover || 0,
      cosmeticDrop,
      payoutResult,
      xpEarned,
      killedBy: survived ? null : roundOutcome.killedBy || 'Eliminated',
      roundsPlayed: activeSession.roundIndex + 1,
      totalRounds,
      standings,
      breakdown,
      completedAt: Date.now(),
    };

    t.prizePool = totalPool;
    t.accounting = accounting;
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
