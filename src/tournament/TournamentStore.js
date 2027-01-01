/**
 * TournamentStore.js — Persistent local store for public, private, and official
 * ADMIN tournaments plus saved host templates and password attempt cooldown state.
 */

import { randomizeCharacter } from '../engine/CharacterEngine.js';
import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';
import {
  PASSWORD_COOLDOWN_MS,
  PASSWORD_MAX_ATTEMPTS,
} from '../config/tournamentConstants.js';
import { computePoolAccounting, computeTournamentPool } from './TournamentTiers.js';

function seededRng(seed = 777) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSeedParticipants(count, seedBase) {
  const rng = seededRng(seedBase);
  const handles = [
    'PixelViper', 'NeonKoi', 'GuardZero', 'GoldDash', 'MintOps',
    'ByteFang', 'EchoBeat', 'CyanPulse', 'Delta99', 'TriMask',
    'PrismStep', 'Turbo88', 'CircleAce', 'Shadow456', 'BlitzKid',
  ];
  const list = [];
  for (let i = 0; i < count; i++) {
    const cfg = randomizeCharacter(rng);
    list.push({
      id: `bot_${seedBase}_${i}`,
      name: `${handles[i % handles.length]}${i >= handles.length ? '_' + (i + 1) : ''}`,
      number: cfg.number,
      config: cfg,
      ready: true,
      isHost: i === 0,
      isLocal: false,
      paidFee: true,
    });
  }
  return list;
}

function buildSeedTournaments(now = Date.now()) {
  const makeEntry = ({
    id,
    name,
    hostName,
    hostRep,
    tier,
    maxPlayers,
    initialCount,
    entryFee,
    hostFee,
    hostFundedStars = 0,
    split,
    visibility,
    requirePassword,
    password,
    games,
    status,
    countdownSec,
    seed,
    isAdminOfficial = false,
    currency = 'XTR',
  }) => {
    const participants = makeSeedParticipants(initialCount, seed);
    if (participants[0]) {
      participants[0].name = hostName;
      participants[0].isHost = true;
    }
    const totalPool = computeTournamentPool(entryFee, initialCount, hostFundedStars);
    const accounting = computePoolAccounting(totalPool);
    return {
      id,
      name,
      hostName,
      hostReputation: hostRep,
      tier,
      minPlayers: tier === 'T2_10' ? 2 : 5,
      maxPlayers,
      expectedPlayers: Math.min(maxPlayers, Math.max(initialCount, Math.round(maxPlayers * 0.8))),
      entryFee,
      hostFee,
      hostFundedStars,
      prizeSplit: split,
      customPcts: null,
      visibility, // 'public' | 'private'
      requirePassword: Boolean(requirePassword),
      password: password || null,
      games,
      status, // 'UPCOMING' | 'LIVE' | 'ENDED'
      countdownSec,
      prizePool: totalPool,
      accounting,
      currency, // 'XTR' (Stars) | 'CLICK' (Admin official only)
      isAdminOfficial: Boolean(isAdminOfficial),
      participants,
      joinedByLocal: false,
      hostedByLocal: false,
      createdAt: now - seed * 1000,
      results: null,
    };
  };

  return [
    makeEntry({
      id: 'ADM001',
      name: 'Official Grand Cup',
      hostName: '@PixelSquidHQ',
      hostRep: 5.0,
      tier: 'T400_500',
      maxPlayers: 500,
      initialCount: 288,
      entryFee: 0,
      hostFee: 0,
      hostFundedStars: 500,
      split: 'top5',
      visibility: 'public',
      requirePassword: false,
      games: ['red_light_classic', 'rhythm_sprint_classic', 'red_light_double', 'rhythm_sprint_blitz'],
      status: 'UPCOMING',
      countdownSec: 15,
      seed: 11,
      isAdminOfficial: true,
      currency: 'CLICK',
    }),
    makeEntry({
      id: 'SQD101',
      name: 'Neon Micro Duel',
      hostName: '@KoiMaster',
      hostRep: 4.9,
      tier: 'T2_10',
      maxPlayers: 10,
      initialCount: 7,
      entryFee: 10,
      hostFee: 0,
      hostFundedStars: 50,
      split: 'top3',
      visibility: 'public',
      requirePassword: false,
      games: ['red_light_classic', 'rhythm_sprint_classic'],
      status: 'UPCOMING',
      countdownSec: 15,
      seed: 101,
    }),
    makeEntry({
      id: 'SM204',
      name: 'Guard Squad Cup',
      hostName: '@PinkOps',
      hostRep: 4.8,
      tier: 'T10_50',
      maxPlayers: 40,
      initialCount: 28,
      entryFee: 15,
      hostFee: 20,
      hostFundedStars: 100,
      split: 'top3',
      visibility: 'public',
      requirePassword: false,
      games: ['red_light_classic', 'rhythm_sprint_classic', 'red_light_turbo'],
      status: 'UPCOMING',
      countdownSec: 15,
      seed: 204,
    }),
    makeEntry({
      id: 'MD309',
      name: 'Crowd Chaos Royale',
      hostName: '@ZeroLag',
      hostRep: 5.0,
      tier: 'T100_200',
      maxPlayers: 150,
      initialCount: 94,
      entryFee: 20,
      hostFee: 60,
      hostFundedStars: 200,
      split: 'top5',
      visibility: 'public',
      requirePassword: false,
      games: ['red_light_classic', 'rhythm_sprint_hyper', 'red_light_double'],
      status: 'LIVE',
      countdownSec: 12,
      seed: 309,
    }),
    makeEntry({
      id: 'TRIO101',
      name: 'Squid Trio Gauntlet',
      hostName: '@FrontManVIP',
      hostRep: 5.0,
      tier: 'T10_50',
      maxPlayers: 30,
      initialCount: 18,
      entryFee: 15,
      hostFee: 20,
      hostFundedStars: 150,
      split: 'top3',
      visibility: 'public',
      requirePassword: false,
      games: ['red_light_classic', 'dalgona_honeycomb', 'glass_bridge'],
      status: 'UPCOMING',
      countdownSec: 15,
      seed: 456,
    }),
    makeEntry({
      id: 'PRIV88',
      name: 'Secret VIP Room',
      hostName: '@VaultHost',
      hostRep: 4.92,
      tier: 'T10_50',
      maxPlayers: 20,
      initialCount: 9,
      entryFee: 10,
      hostFee: 20,
      hostFundedStars: 50,
      split: 'top1',
      visibility: 'private',
      requirePassword: true,
      password: 'K7M3P9',
      games: ['red_light_classic', 'rhythm_sprint_classic'],
      status: 'UPCOMING',
      countdownSec: 15,
      seed: 888,
    }),
  ];
}

export const TournamentStore = {
  getAll() {
    const saved = getJson(STORAGE_KEYS.TOURNAMENTS, null);
    if (!Array.isArray(saved) || saved.length === 0) {
      const seeded = buildSeedTournaments();
      setJson(STORAGE_KEYS.TOURNAMENTS, seeded);
      return seeded;
    }
    return saved;
  },

  saveAll(list) {
    setJson(STORAGE_KEYS.TOURNAMENTS, list);
    return list;
  },

  getById(id) {
    if (!id) return null;
    const norm = String(id).trim().toUpperCase();
    return this.getAll().find((t) => t.id === norm) || null;
  },

  upsert(tournament) {
    const list = this.getAll();
    const idx = list.findIndex((t) => t.id === tournament.id);
    if (idx >= 0) {
      list[idx] = tournament;
    } else {
      list.unshift(tournament);
    }
    this.saveAll(list);
    return tournament;
  },

  getPublicFeed() {
    return this.getAll().filter(
      (t) => t.visibility === 'public' && t.status !== 'CANCELLED'
    );
  },

  getMyTournaments(playerName) {
    return this.getAll().filter(
      (t) =>
        t.hostedByLocal ||
        t.joinedByLocal ||
        t.hostName === playerName
    );
  },

  getPrivateList(playerName) {
    return this.getAll().filter(
      (t) =>
        t.visibility === 'private' &&
        (t.hostedByLocal || t.joinedByLocal || t.hostName === playerName)
    );
  },

  getTemplates() {
    const saved = getJson(STORAGE_KEYS.TOURNAMENT_TEMPLATES, []);
    return Array.isArray(saved) ? saved : [];
  },

  saveTemplate(tpl) {
    const list = this.getTemplates().filter((item) => item.name !== tpl.name);
    list.unshift({ ...tpl, savedAt: Date.now() });
    setJson(STORAGE_KEYS.TOURNAMENT_TEMPLATES, list.slice(0, 8));
    return list;
  },

  getLockState(tournamentId, now = Date.now()) {
    const all = getJson(STORAGE_KEYS.TOURNAMENT_LOCKS, {});
    const entry = all[tournamentId] || { attempts: 0, lockedUntil: 0 };
    if (entry.lockedUntil && now >= entry.lockedUntil) {
      const reset = { attempts: 0, lockedUntil: 0 };
      all[tournamentId] = reset;
      setJson(STORAGE_KEYS.TOURNAMENT_LOCKS, all);
      return reset;
    }
    return entry;
  },

  recordFailedPassword(tournamentId, now = Date.now()) {
    const all = getJson(STORAGE_KEYS.TOURNAMENT_LOCKS, {});
    const current = this.getLockState(tournamentId, now);
    const attempts = current.attempts + 1;
    const lockedUntil = attempts >= PASSWORD_MAX_ATTEMPTS ? now + PASSWORD_COOLDOWN_MS : 0;
    const next = { attempts, lockedUntil };
    all[tournamentId] = next;
    setJson(STORAGE_KEYS.TOURNAMENT_LOCKS, all);
    return next;
  },

  clearPasswordLock(tournamentId) {
    const all = getJson(STORAGE_KEYS.TOURNAMENT_LOCKS, {});
    delete all[tournamentId];
    setJson(STORAGE_KEYS.TOURNAMENT_LOCKS, all);
  },

  resetToSeed() {
    const seeded = buildSeedTournaments();
    setJson(STORAGE_KEYS.TOURNAMENTS, seeded);
    setJson(STORAGE_KEYS.TOURNAMENT_LOCKS, {});
    return seeded;
  },
};
