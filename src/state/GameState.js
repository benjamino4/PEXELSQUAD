/**
 * GameState.js — Central application state for PIXEL SQUID:
 * player profile, saved character config, 6-round season tracker (Stars rewards),
 * lifetime stats, admin flag, and subscriber notifications across screens.
 */

import { MAX_PLAYERS, SEASON_ROUNDS } from '../config/constants.js';
import { DEFAULT_CHARACTER } from '../config/palette.js';
import { validateCharacterConfig } from '../engine/CharacterEngine.js';
import { Economy } from './Economy.js';
import { getJson, setJson, STORAGE_KEYS } from './Storage.js';

const DEFAULT_STATS = {
  gamesPlayed: 0,
  roundsSurvived: 0,
  seasonsWon: 0,
  eliminations: 0,
  bestRank: MAX_PLAYERS,
  xp: 0,
  giftsWon: 0,
};

function loadCharacter() {
  const saved = getJson(STORAGE_KEYS.CHARACTER, null);
  return saved ? validateCharacterConfig(saved) : { ...DEFAULT_CHARACTER };
}

function loadStats() {
  const saved = getJson(STORAGE_KEYS.STATS, null);
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_STATS };
  return { ...DEFAULT_STATS, ...saved };
}

const listeners = new Set();

export const GameState = {
  playerName: 'Player 42',
  telegramId: null,
  character: loadCharacter(),
  stats: loadStats(),
  season: {
    active: false,
    roundIndex: 0, // 0..5 -> SEASON_ROUNDS[roundIndex]
    playersRemaining: MAX_PLAYERS,
    entryPaid: false,
    prizePool: MAX_PLAYERS * 5,
    totalXpEarned: 0,
    totalStarsEarned: 0,
    totalClickEarned: 0,
    lastResult: null,
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  emit() {
    for (const fn of listeners) {
      try {
        fn(this);
      } catch (err) {
        console.error('GameState listener error:', err);
      }
    }
  },

  setPlayerIdentity(name, telegramId = null) {
    this.playerName = name || 'Player 42';
    this.telegramId = telegramId;
    this.emit();
  },

  setCharacter(config, persist = true) {
    this.character = validateCharacterConfig(config);
    if (persist) {
      setJson(STORAGE_KEYS.CHARACTER, this.character);
    }
    this.emit();
    return this.character;
  },

  getCurrentRoundSpec() {
    const idx = Math.max(0, Math.min(SEASON_ROUNDS.length - 1, this.season.roundIndex));
    return SEASON_ROUNDS[idx];
  },

  startNewSeason() {
    this.season = {
      active: true,
      roundIndex: 0,
      playersRemaining: MAX_PLAYERS,
      entryPaid: false,
      prizePool: MAX_PLAYERS * 5,
      totalXpEarned: 0,
      totalStarsEarned: 0,
      totalClickEarned: 0,
      lastResult: null,
    };
    this.emit();
  },

  recordRoundOutcome(result) {
    const roundSpec = this.getCurrentRoundSpec();
    const survived = Boolean(result.survived);
    const rank = result.rank || MAX_PLAYERS;
    const survivorsLeft = Math.max(1, result.survivorsCount || 50);

    const baseXp = survived ? 80 + roundSpec.round * 35 : 20 + Math.round((MAX_PLAYERS - rank) * 0.15);
    const bonusXp = survived ? Math.max(0, Number(result.bonusXp) || 0) : 0;
    const xpEarned = baseXp + bonusXp;
    // Standard rounds award 0 $CLICK; harder Dalgona blind-tin survivors earn difficulty bonus $CLICK
    const clickReward = survived ? Math.max(0, Number(result.bonusClick) || 0) : 0;

    this.stats.gamesPlayed += 1;
    this.stats.xp += xpEarned;
    if (rank < this.stats.bestRank) {
      this.stats.bestRank = rank;
    }

    let isChampion = false;
    if (survived) {
      this.stats.roundsSurvived += 1;
      if (result.isChampion || roundSpec.isFinal || this.season.roundIndex >= SEASON_ROUNDS.length - 1) {
        isChampion = true;
        this.stats.seasonsWon += 1;
      }
    } else {
      this.stats.eliminations += 1;
    }

    setJson(STORAGE_KEYS.STATS, this.stats);

    this.season.totalXpEarned += xpEarned;
    this.season.totalClickEarned += clickReward;
    this.season.playersRemaining = Math.max(50, survivorsLeft);
    this.season.lastResult = {
      ...result,
      round: roundSpec.round,
      roundName: roundSpec.name,
      gameId: roundSpec.gameId,
      xpEarned,
      bonusXp,
      clickEarned: clickReward,
      starsEarned: 0,
      tokensEarned: clickReward,
      isChampion,
    };
    this.emit();
    return this.season.lastResult;
  },

  advanceToNextSeasonRound() {
    if (this.season.roundIndex < SEASON_ROUNDS.length - 1) {
      this.season.roundIndex += 1;
      this.season.lastResult = null;
      this.emit();
      return true;
    }
    return false;
  },

  getMockLeaderboardTop50() {
    const names = [
      'PixelViper', 'NeonRunner', 'KoiDash', 'ZeroLag', 'GoldMask',
      'MintTrack', 'BitGhost', 'Nova42', 'GuardBreaker', 'PrismStep',
      'EchoBeat', 'CyanPulse', 'Delta99', 'CircleKing', 'SquareOps',
      'TriGuard', 'ShadowRun', 'BlitzKid', 'Turbo88', 'ByteFang',
    ];
    const list = [];
    for (let i = 0; i < 50; i++) {
      const num = ((i * 7 + 11) % 99) + 1;
      list.push({
        rank: i + 1,
        name: `${names[i % names.length]}${i >= names.length ? '_' + (i + 1) : ''}`,
        number: num,
        wins: Math.max(1, 18 - Math.floor(i / 3)),
        stars: 2400 - i * 42,
        isMe: false,
        seed: i + 101,
      });
    }
    const myRank = Math.max(1, Math.min(50, 28 - Math.floor(this.stats.xp / 250)));
    list[myRank - 1] = {
      rank: myRank,
      name: this.playerName,
      number: this.character.number,
      wins: this.stats.seasonsWon,
      stars: this.stats.xp,
      isMe: true,
      config: this.character,
      seed: 0,
    };
    return list;
  },
};
