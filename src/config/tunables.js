/**
 * tunables.js — Default gameplay, arena, AI, rhythm, Tug of War, and performance
 * tunables for PIXEL SQUID. Overridable via AdminTunables ("admin_settings" in
 * localStorage; server-authoritative in production).
 */

export const DEFAULT_TUNABLES = {
  worldSize: 2400,
  finishY: 300, // Longer track
  playerSpeed: 130,
  movementMode: 'arcade_snap', // 'arcade_snap' (default) | 'smooth'
  showLocalMarker: true,

  // Pre-round & Arena start line
  preRoundCountdownSec: 10,
  startLineY: 2060,

  // Red Light / Green Light
  redLightTimerSec: 40,
  greenMinMs: 2800,
  greenMaxMs: 6500,
  transitionMinMs: 450,
  transitionMaxMs: 850,
  redMinMs: 1500,
  redMaxMs: 3500,
  graceMs: 120,
  aiDelayMinMs: 80,
  aiDelayMaxMs: 200,
  aiFailRate: 0.30,
  fakeTurnChance: 0.15,
  doubleTurnChance: 0.05,

  // Rhythm Sprint
  rhythmPopMinMs: 300,
  rhythmPopMaxMs: 700,
  rhythmTimeoutMs: 600,
  rhythmStumbleMs: 400,

  // Tug of War (MEDIUM tier 100-300 players)
  pullCycles: 5,
  pullWindowSec: 15,
  calcSec: 1.5,
  dragAnimSec: 2,
  resetSec: 1,
  needleSpeedMin: 1.0,
  needleSpeedMax: 2.5,
  needleSpeedChangeChance: 80,
  greenZonePct: 5,
  goldZonePct: 1.5,
  yellowZonePct: 20,
  pullScale: 5,
  fallDownMs: 1500,
  maxTapsPerSec: 6,
  earlyWinTravelPct: 90,
  teamSplit: 'random', // 'random' | 'auto_balanced'
  eliminateRule: 'full_losing_team', // 'full_losing_team' | 'bottom_x_pct'
  eliminateBottomPct: 50,
  spectatorsCheer: true,
  teamColors: 'green_pink', // 'green_pink' | 'custom'
  customTeamAColor: '#00E5FF',
  customTeamBColor: '#FFB800',

  // Performance
  minimapHz: 5,
  adaptiveFpsThreshold: 30,
};

export const TUNABLE_KEYS = Object.keys(DEFAULT_TUNABLES);
export const MOVEMENT_MODES = ['arcade_snap', 'smooth'];
export const TEAM_SPLIT_MODES = ['random', 'auto_balanced'];
export const ELIMINATE_RULES = ['full_losing_team', 'bottom_x_pct'];
export const TEAM_COLOR_MODES = ['green_pink', 'custom'];

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function roundDec(n, places = 1) {
  const f = Math.pow(10, places);
  return Math.round(n * f) / f;
}

export function sanitizeTunableValue(key, raw) {
  const def = DEFAULT_TUNABLES[key];
  if (def === undefined) return undefined;
  if (typeof def === 'boolean') return Boolean(raw);
  if (key === 'movementMode') {
    return MOVEMENT_MODES.includes(raw) ? raw : 'arcade_snap';
  }
  if (key === 'teamSplit') {
    return TEAM_SPLIT_MODES.includes(raw) ? raw : 'random';
  }
  if (key === 'eliminateRule') {
    return ELIMINATE_RULES.includes(raw) ? raw : 'full_losing_team';
  }
  if (key === 'teamColors') {
    return TEAM_COLOR_MODES.includes(raw) ? raw : 'green_pink';
  }
  if (key === 'customTeamAColor' || key === 'customTeamBColor') {
    return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())
      ? raw.trim().toUpperCase()
      : def;
  }

  const n = Number(raw);
  if (!Number.isFinite(n)) return def;

  switch (key) {
    // Movement & Arena
    case 'worldSize': return Math.round(clamp(n, 800, 4800));
    case 'finishY': return Math.round(clamp(n, 120, 800));
    case 'startLineY': return Math.round(clamp(n, 1200, 4400));
    case 'preRoundCountdownSec': return Math.round(clamp(n, 5, 20));
    case 'playerSpeed': return Math.round(clamp(n, 60, 300));
    case 'minimapHz': return Math.round(clamp(n, 1, 20));
    case 'adaptiveFpsThreshold': return Math.round(clamp(n, 15, 55));

    // Red Light / Green Light
    case 'redLightTimerSec': return Math.round(clamp(n, 10, 180));
    case 'greenMinMs': return Math.round(clamp(n, 500, 8000));
    case 'greenMaxMs': return Math.round(clamp(n, 1000, 12000));
    case 'transitionMinMs': return Math.round(clamp(n, 100, 2000));
    case 'transitionMaxMs': return Math.round(clamp(n, 150, 3000));
    case 'redMinMs': return Math.round(clamp(n, 500, 6000));
    case 'redMaxMs': return Math.round(clamp(n, 1000, 10000));
    case 'graceMs': return Math.round(clamp(n, 0, 500));
    case 'aiDelayMinMs': return Math.round(clamp(n, 0, 500));
    case 'aiDelayMaxMs': return Math.round(clamp(n, 20, 1000));
    case 'aiFailRate':
    case 'fakeTurnChance':
    case 'doubleTurnChance':
      return roundDec(clamp(n, 0, 1), 2);

    // Rhythm Sprint
    case 'rhythmPopMinMs': return Math.round(clamp(n, 100, 1500));
    case 'rhythmPopMaxMs': return Math.round(clamp(n, 200, 2500));
    case 'rhythmTimeoutMs': return Math.round(clamp(n, 200, 2000));
    case 'rhythmStumbleMs': return Math.round(clamp(n, 100, 1500));

    // Tug of War
    case 'pullCycles': return Math.round(clamp(n, 3, 7));
    case 'pullWindowSec': return Math.round(clamp(n, 8, 25));
    case 'calcSec': return roundDec(clamp(n, 1, 3), 1);
    case 'dragAnimSec': return roundDec(clamp(n, 1, 3), 1);
    case 'resetSec': return roundDec(clamp(n, 0.5, 2), 1);
    case 'needleSpeedMin': return roundDec(clamp(n, 0.6, 3.0), 1);
    case 'needleSpeedMax': return roundDec(clamp(n, 0.6, 3.0), 1);
    case 'needleSpeedChangeChance': return Math.round(clamp(n, 0, 100));
    case 'greenZonePct': return roundDec(clamp(n, 2, 10), 1);
    case 'goldZonePct': return roundDec(clamp(n, 0.5, 3), 1);
    case 'yellowZonePct': return Math.round(clamp(n, 10, 30));
    case 'pullScale': return Math.round(clamp(n, 1, 20));
    case 'fallDownMs': return Math.round(clamp(n, 500, 2500));
    case 'maxTapsPerSec': return Math.round(clamp(n, 3, 10));
    case 'earlyWinTravelPct': return Math.round(clamp(n, 70, 100));
    case 'eliminateBottomPct': return Math.round(clamp(n, 10, 90));

    default:
      return Math.max(0, Math.round(n));
  }
}
