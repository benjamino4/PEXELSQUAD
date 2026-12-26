/**
 * tunables.js — Default gameplay, arena, AI, rhythm, and performance tunables
 * for PIXEL SQUID. Overridable via AdminTunables ("admin_settings" in localStorage;
 * server-authoritative in production).
 */

export const DEFAULT_TUNABLES = {
  worldSize: 2400,
  finishY: 300, // Longer track
  playerSpeed: 130,
  movementMode: 'arcade_snap', // 'arcade_snap' (default) | 'smooth'
  showLocalMarker: true,

  // Red Light / Green Light
  redLightTimerSec: 40,
  greenMinMs: 2800,
  greenMaxMs: 6500,
  transitionMinMs: 200,
  transitionMaxMs: 600,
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

  // Performance
  minimapHz: 5,
  adaptiveFpsThreshold: 30,
};

export const TUNABLE_KEYS = Object.keys(DEFAULT_TUNABLES);
export const MOVEMENT_MODES = ['arcade_snap', 'smooth'];

export function sanitizeTunableValue(key, raw) {
  const def = DEFAULT_TUNABLES[key];
  if (def === undefined) return undefined;
  if (typeof def === 'boolean') return Boolean(raw);
  if (key === 'movementMode') {
    return MOVEMENT_MODES.includes(raw) ? raw : 'arcade_snap';
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return def;

  switch (key) {
    case 'worldSize': return Math.max(800, Math.min(4800, Math.round(n)));
    case 'finishY': return Math.max(120, Math.min(800, Math.round(n)));
    case 'playerSpeed': return Math.max(60, Math.min(300, Math.round(n)));
    case 'redLightTimerSec': return Math.max(10, Math.min(180, Math.round(n)));
    case 'aiFailRate':
    case 'fakeTurnChance':
    case 'doubleTurnChance':
      return Math.max(0, Math.min(1, n));
    case 'minimapHz': return Math.max(1, Math.min(20, Math.round(n)));
    case 'adaptiveFpsThreshold': return Math.max(15, Math.min(55, Math.round(n)));
    default:
      return Math.max(0, Math.round(n));
  }
}
