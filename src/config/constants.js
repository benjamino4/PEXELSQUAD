/**
 * constants.js — Core tuning constants, arena world dimensions, 6-round season
 * structure, economy rules, and adaptive quality thresholds for PIXEL SQUID.
 */

export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 2400;
export const FINISH_Y = 200;
export const DOLL_X = 1200;
export const DOLL_Y = 120;

export const MAX_PLAYERS = 500;
export const PLAYER_SPRITE_GRID = 16;
export const PLAYER_WORLD_SCALE = 2; // 16 * 2 = 32 world px (1:1 with baked 32x32)
export const PLAYER_SIZE = PLAYER_SPRITE_GRID * PLAYER_WORLD_SCALE;
export const WALK_FRAME_DIST_PX = 5; // switch walk frame every 5px moved
export const LOCAL_SPAWN_X = 1200;
export const LOCAL_SPAWN_Y = 1680;

export const CROWD_MIN_X = 480;
export const CROWD_MAX_X = 1920;
export const CROWD_MIN_Y = 1400;
export const CROWD_MAX_Y = 2160;

export const MAX_SPEED = 130; // px/sec
export const SPEED_TOLERANCE = 1.15;
export const TELEPORT_GUARD_PX = 25;
export const RED_GRACE_MS = 120;
export const RED_MOVE_THRESHOLD_PX = 3;

export const AI_TICK_INTERVAL = 0.1; // 10Hz AI simulation tick (NORMAL)
export const AI_LOW_TICK_INTERVAL = 1 / 6; // 6Hz AI simulation tick (LOW)
export const AI_WAKE_MARGIN = 250; // sleep outside viewport + 250px
export const MINIMAP_SIZE = 64; // 64x64 offscreen minimap buffer
export const MINIMAP_UPDATE_INTERVAL = 0.2; // 5Hz minimap redraw (NORMAL)
export const MINIMAP_LOW_UPDATE_INTERVAL = 1 / 3; // 3Hz minimap redraw (LOW)
export const INPUT_SAMPLE_INTERVAL = 0.05; // 20Hz anti-cheat packet recording
export const DEAD_VISIBLE_DURATION = 1.0; // 1s puddle fade

export const MAX_PARTICLES = 80; // Ultra low-end cap (80 active)
export const LOW_PARTICLES_CAP = 40; // LOW quality cap (40 active)
export const PARTICLE_LIFETIME = 0.65;

export const LOW_FPS_THRESHOLD = 30; // <30 FPS for 1s -> LOW
export const HIGH_FPS_THRESHOLD = 50; // >50 FPS for 3s -> NORMAL
export const LOW_FPS_TRIGGER_SEC = 1.0;
export const HIGH_FPS_RECOVERY_SEC = 3.0;
export const LOW_QUALITY_CULL_FACTOR = 0.7; // -30% cull radius in LOW

export const CAMERA_LERP = 0.15;
export const LOBBY_COUNTDOWN_SEC = 15;

// Economy constants — $CLICK earned/admin-only; Telegram Stars charged directly via XTR openInvoice
export const STARTING_CLICK = 100;
export const ENTRY_FEE_CLICK = 10;
export const DAILY_SPIN_REWARD = 20;

// 6-Round PIXEL SQUID Season progression
export const SEASON_ROUNDS = [
  {
    round: 1,
    gameId: 'red_light',
    name: 'Red Light / Green Light',
    subtitle: 'Round 1 · Warmup Watch',
    durationSec: 30,
    speedMultiplier: 1.0,
    doubleDoll: false,
    rhythmCueMinMs: 300,
    rhythmCueMaxMs: 700,
    rhythmWindowMs: 600,
    rhythmQualifyCap: 350,
    expectedSurvivorRatio: 0.68,
  },
  {
    round: 2,
    gameId: 'dalgona',
    name: 'Dalgona Honeycomb',
    subtitle: 'Round 2 · Sweat & Tremor',
    durationSec: 45,
    speedMultiplier: 1.0,
    doubleDoll: false,
    rhythmCueMinMs: 300,
    rhythmCueMaxMs: 700,
    rhythmWindowMs: 600,
    rhythmQualifyCap: 50,
    expectedSurvivorRatio: 0.55,
  },
  {
    round: 3,
    gameId: 'lights_out',
    name: 'Lights Out: Midnight Dormitory',
    subtitle: 'Round 3 · 5-Min Midnight Decrees',
    durationSec: 300,
    speedMultiplier: 1.0,
    doubleDoll: false,
    rhythmCueMinMs: 260,
    rhythmCueMaxMs: 600,
    rhythmWindowMs: 560,
    rhythmQualifyCap: 150,
    expectedSurvivorRatio: 0.45,
  },
  {
    round: 4,
    gameId: 'glass_bridge',
    name: 'Glass Stepping Stones',
    subtitle: 'Round 4 · Carnival of Shadows',
    durationSec: 55,
    speedMultiplier: 1.25,
    doubleDoll: false,
    rhythmCueMinMs: 250,
    rhythmCueMaxMs: 520,
    rhythmWindowMs: 520,
    rhythmQualifyCap: 50,
    expectedSurvivorRatio: 0.42,
  },
  {
    round: 5,
    gameId: 'squid_arena',
    name: 'The Royal Betrayal: Apex Court',
    subtitle: 'Final Round · Asymmetric Physics Finale',
    durationSec: 75,
    speedMultiplier: 1.0,
    doubleDoll: false,
    isFinal: true,
    rhythmCueMinMs: 240,
    rhythmCueMaxMs: 500,
    rhythmWindowMs: 500,
    rhythmQualifyCap: 2,
    expectedSurvivorRatio: 0.01,
  },
  {
    round: 6,
    gameId: 'squid_arena',
    name: 'The Royal Betrayal: Apex Court',
    subtitle: 'Championship Encore · Overtime Rematch',
    durationSec: 60,
    speedMultiplier: 1.2,
    doubleDoll: false,
    isFinal: true,
    rhythmCueMinMs: 230,
    rhythmCueMaxMs: 460,
    rhythmWindowMs: 480,
    rhythmQualifyCap: 1,
    expectedSurvivorRatio: 0.01,
  },
];
