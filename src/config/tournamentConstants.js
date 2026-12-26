/**
 * tournamentConstants.js — Tiers, mini-game variants, prize splits,
 * entry fees, visibility modes, and lobby reactions for PIXEL SQUID Tournaments.
 */

export const TOURNAMENT_TIERS = {
  MICRO: {
    id: 'MICRO',
    name: 'MICRO',
    subtitle: 'Skill / Duel Pool',
    badgeColor: '#00B86B',
    badgeBg: 'rgba(0, 184, 107, 0.16)',
    minPlayers: 5,
    minCap: 10,
    maxCap: 50,
    defaultMaxPlayers: 24,
    hostFee: 0,
    countdownSec: 15,
    autoStart: true,
    allowedGameIds: ['red_light_classic', 'rhythm_sprint_classic', 'red_light_turbo'],
  },
  SMALL: {
    id: 'SMALL',
    name: 'SMALL',
    subtitle: 'Team / Social Pool',
    badgeColor: '#3F8EFF',
    badgeBg: 'rgba(63, 142, 255, 0.16)',
    minPlayers: 5,
    minCap: 50,
    maxCap: 100,
    defaultMaxPlayers: 64,
    hostFee: 25,
    countdownSec: 15,
    autoStart: true,
    allowedGameIds: [
      'red_light_classic',
      'rhythm_sprint_classic',
      'red_light_turbo',
      'rhythm_sprint_hyper',
    ],
  },
  MEDIUM: {
    id: 'MEDIUM',
    name: 'MEDIUM',
    subtitle: 'Crowd Chaos Pool',
    badgeColor: '#FF8C42',
    badgeBg: 'rgba(255, 140, 66, 0.16)',
    minPlayers: 5,
    minCap: 100,
    maxCap: 300,
    defaultMaxPlayers: 180,
    hostFee: 50,
    countdownSec: 15,
    autoStart: true,
    allowedGameIds: [
      'red_light_classic',
      'rhythm_sprint_classic',
      'red_light_turbo',
      'rhythm_sprint_hyper',
      'red_light_double',
    ],
  },
  MEGA: {
    id: 'MEGA',
    name: 'MEGA',
    subtitle: 'Mass Elimination Pool',
    badgeColor: '#FF2D7A',
    badgeBg: 'rgba(255, 45, 122, 0.16)',
    minPlayers: 5,
    minCap: 300,
    maxCap: 500,
    defaultMaxPlayers: 400,
    hostFee: 100,
    countdownSec: 15,
    autoStart: true,
    allowedGameIds: [
      'red_light_classic',
      'rhythm_sprint_classic',
      'red_light_turbo',
      'rhythm_sprint_hyper',
      'red_light_double',
      'rhythm_sprint_blitz',
    ],
  },
};

export const TIER_ORDER = ['MICRO', 'SMALL', 'MEDIUM', 'MEGA'];

export const TOURNAMENT_GAMES = {
  red_light_classic: {
    id: 'red_light_classic',
    moduleId: 'red_light',
    name: 'Red Light / Green Light',
    shortName: 'RL Classic',
    durationSec: 30,
    elimRate: '32%',
    speedMultiplier: 1.0,
    doubleDoll: false,
    accent: '#00B86B',
    iconType: 'doll',
  },
  rhythm_sprint_classic: {
    id: 'rhythm_sprint_classic',
    moduleId: 'rhythm_sprint',
    name: 'Rhythm Sprint',
    shortName: 'Rhythm Dash',
    durationSec: 30,
    elimRate: '45%',
    speedMultiplier: 1.0,
    rhythmCueMinMs: 300,
    rhythmCueMaxMs: 700,
    rhythmWindowMs: 600,
    rhythmQualifyCap: 50,
    accent: '#3F8EFF',
    iconType: 'bolt',
  },
  red_light_turbo: {
    id: 'red_light_turbo',
    moduleId: 'red_light',
    name: 'Red Light: Turbo Sweep',
    shortName: 'RL Turbo',
    durationSec: 26,
    elimRate: '48%',
    speedMultiplier: 1.32,
    doubleDoll: false,
    accent: '#FF8C42',
    iconType: 'eye',
  },
  rhythm_sprint_hyper: {
    id: 'rhythm_sprint_hyper',
    moduleId: 'rhythm_sprint',
    name: 'Rhythm Sprint: Hyper',
    shortName: 'RS Hyper',
    durationSec: 25,
    elimRate: '55%',
    speedMultiplier: 1.25,
    rhythmCueMinMs: 250,
    rhythmCueMaxMs: 520,
    rhythmWindowMs: 520,
    rhythmQualifyCap: 40,
    accent: '#00E5FF',
    iconType: 'pulse',
  },
  red_light_double: {
    id: 'red_light_double',
    moduleId: 'red_light',
    name: 'Double Doll Ambush',
    shortName: 'Double Doll',
    durationSec: 26,
    elimRate: '60%',
    speedMultiplier: 1.45,
    doubleDoll: true,
    accent: '#FF2D7A',
    iconType: 'crown',
  },
  rhythm_sprint_blitz: {
    id: 'rhythm_sprint_blitz',
    moduleId: 'rhythm_sprint',
    name: 'Final 20s Sprint',
    shortName: 'Final 20s',
    durationSec: 20,
    elimRate: '70%',
    speedMultiplier: 1.35,
    rhythmCueMinMs: 230,
    rhythmCueMaxMs: 460,
    rhythmWindowMs: 480,
    rhythmQualifyCap: 25,
    accent: '#FFB800',
    iconType: 'trophy',
  },
};

export const ENTRY_FEE_OPTIONS = [5, 10, 15, 20, 50];

export const PRIZE_SPLITS = {
  top1: {
    id: 'top1',
    label: 'Top 1 (90%)',
    shortLabel: '90% Winner Take All',
    weights: [1.0],
  },
  top3: {
    id: 'top3',
    label: 'Top 3 (50-30-20)',
    shortLabel: '50% / 30% / 20%',
    weights: [0.5, 0.3, 0.2],
  },
  top10: {
    id: 'top10',
    label: 'Top 10 Linear',
    shortLabel: 'Top 10 Linear Ladder',
    weights: [10 / 55, 9 / 55, 8 / 55, 7 / 55, 6 / 55, 5 / 55, 4 / 55, 3 / 55, 2 / 55, 1 / 55],
  },
};

export const VISIBILITY_OPTIONS = [
  { id: 'public', label: 'PUBLIC', desc: 'Visible in global Tournament Hub feed' },
  { id: 'private', label: 'PRIVATE', desc: 'Hidden from feed · Invite link or code only' },
  { id: 'group', label: 'GROUP-ONLY', desc: 'Shared inside your Telegram squad chat' },
];

export const PASSWORD_MAX_ATTEMPTS = 3;
export const PASSWORD_COOLDOWN_MS = 10000;

export const LOBBY_REACTIONS = ['👍', '🔥', '😱', '💀'];
export const TOURNAMENT_BOT_URL = 't.me/YourBot/app';
