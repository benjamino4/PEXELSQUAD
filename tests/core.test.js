/**
 * core.test.js — Pure Node unit tests for PIXEL SQUID modules using node:test.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { MAX_PLAYERS, SEASON_ROUNDS } from '../src/config/constants.js';
import { HOSTING_TIERS, REFUND_RULES } from '../src/config/tiers.js';
import { DEFAULT_CHARACTER } from '../src/config/palette.js';
import {
  createGiftInvoiceLink,
  createNumberInvoiceLink,
  createShopInvoiceLink,
  getRefundOutbox,
  refundStarPaymentStub,
} from '../src/tournament/TelegramStars.js';
import {
  buildCharacterPixels,
  clampPlayerNumber,
  FALL_POSES,
  formatPlayerNumber,
  getSpriteCacheKey,
  GRID_SIZE,
  IDLE_POSES,
  OUTLINE_COLOR,
  randomizeCharacter,
  validateCharacterConfig,
  WALK_POSES,
} from '../src/engine/CharacterEngine.js';
import {
  clampSpeed,
  createClientSimulator,
  createInputBuffer,
  validateRedLight,
} from '../src/engine/ClientSimulator.js';
import {
  countAlivePlayers,
  createAdaptiveQualityState,
  createCrowd,
  createSpatialGrid,
  cullVisiblePlayersInto,
  stepAdaptiveQuality,
} from '../src/engine/CrowdSim.js';
import { createLightScheduler } from '../src/engine/LightScheduler.js';
import { createParticlePool } from '../src/engine/ParticlePool.js';
import { GameRegistry } from '../src/games/GameRegistry.js';
import { createRedLightModule } from '../src/games/RedLightModule.js';
import { createRhythmSprintModule } from '../src/games/RhythmSprintModule.js';
import { Economy } from '../src/state/Economy.js';
import {
  getTunables,
  resetTunables,
  setTunable,
  subscribeTunables,
} from '../src/state/AdminTunables.js';
import { GameState } from '../src/state/GameState.js';
import { TelegramBridge } from '../src/telegram/TelegramBridge.js';
import {
  clampToWorldBounds,
  computeMovementStep,
  normalizeInputVector,
  resolveFacing,
} from '../src/engine/Movement.js';
import { createSpatialGrid as createStandaloneSpatialGrid } from '../src/engine/SpatialGrid.js';
import {
  clampLobbyPos,
  createLobbyWorld,
  getCountdownColorPhase,
  LOBBY_WORLD_H,
  LOBBY_WORLD_W,
} from '../src/engine/LobbyWorld.js';
import { renderPixelIcon } from '../src/ui/PixelIcon.js';

function makeSeededRng(seed = 424242) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('CharacterEngine builds 16x16 pixels with 4-way facing eyes, outline, blink, walk, idle, fall & jacket', () => {
  assert.equal(GRID_SIZE, 16);
  assert.equal(formatPlayerNumber(clampPlayerNumber(7)), '07');
  assert.equal(clampPlayerNumber(999), 99);

  const down = buildCharacterPixels(DEFAULT_CHARACTER, false, 'down');
  const blink = buildCharacterPixels(DEFAULT_CHARACTER, true, 'down');
  const up = buildCharacterPixels(DEFAULT_CHARACTER, false, 'up');
  const left = buildCharacterPixels(DEFAULT_CHARACTER, false, 'left');
  const right = buildCharacterPixels(DEFAULT_CHARACTER, false, 'right');

  const hasEyeAt = (cells, col, row = 3) =>
    cells.some((c) => c.row === row && c.col === col && c.color === '#0B0E14');

  assert.equal(hasEyeAt(down, 6) && hasEyeAt(down, 9), true);
  assert.equal(hasEyeAt(blink, 6, 3) && hasEyeAt(blink, 9, 3), false);
  assert.equal(hasEyeAt(up, 6) || hasEyeAt(up, 9), false);
  assert.equal(hasEyeAt(left, 5) && hasEyeAt(left, 8), true);
  assert.equal(hasEyeAt(right, 7) && hasEyeAt(right, 10), true);

  // 1px darker silhouette outline is baked into sprite pixels
  assert.equal(down.some((c) => c.color === OUTLINE_COLOR), true);

  // 4-frame walk cycle, 2-frame idle breathing, 3-stage fall
  assert.equal(WALK_POSES.length, 4);
  assert.equal(IDLE_POSES.length, 2);
  assert.equal(FALL_POSES.length, 3);
  const walk1 = buildCharacterPixels(DEFAULT_CHARACTER, false, 'down', WALK_POSES[1]);
  const walk3 = buildCharacterPixels(DEFAULT_CHARACTER, false, 'down', WALK_POSES[3]);
  assert.notDeepEqual(walk1, walk3);

  const fall3 = buildCharacterPixels(DEFAULT_CHARACTER, false, 'down', FALL_POSES[2]);
  assert.ok(fall3.length > 0);

  // Jacket validation
  const withJacket = validateCharacterConfig({ ...DEFAULT_CHARACTER, jacket: 'bomber' });
  assert.equal(withJacket.jacket, 'bomber');
  const badJacket = validateCharacterConfig({ ...DEFAULT_CHARACTER, jacket: 'spacesuit' });
  assert.equal(badJacket.jacket, 'none');
  assert.notEqual(
    getSpriteCacheKey(DEFAULT_CHARACTER, 'down'),
    getSpriteCacheKey(withJacket, 'down')
  );

  assert.notEqual(
    getSpriteCacheKey(DEFAULT_CHARACTER, 'down'),
    getSpriteCacheKey(DEFAULT_CHARACTER, 'left')
  );

  const rand = randomizeCharacter(makeSeededRng());
  assert.deepEqual(validateCharacterConfig(rand), rand);
});

test('LightScheduler randomizes firstGreenMs (no fixed 5000), supports fakeTurn twitch and doubleTurn', () => {
  const s1 = createLightScheduler({
    rng: makeSeededRng(42),
    greenMinMs: 2800,
    greenMaxMs: 6500,
    transitionMinMs: 200,
    transitionMaxMs: 600,
    redMinMs: 1500,
    redMaxMs: 3500,
    fakeTurnChance: 0,
    doubleTurnChance: 0,
  });
  const s2 = createLightScheduler({
    rng: makeSeededRng(999),
    greenMinMs: 2800,
    greenMaxMs: 6500,
    fakeTurnChance: 0,
    doubleTurnChance: 0,
  });
  assert.equal(s1.state, 'GREEN');
  assert.ok(s1.durationMs >= 2800 && s1.durationMs <= 6500);
  assert.notEqual(s1.durationMs, s2.durationMs, 'first GREEN must be randomized, not fixed 5000');

  const ev1 = s1.step(s1.durationMs);
  assert.equal(ev1.state, 'TRANSITION');
  assert.ok(ev1.durationMs >= 200 && ev1.durationMs <= 600);

  const ev2 = s1.step(ev1.durationMs);
  assert.equal(ev2.state, 'RED');
  assert.ok(ev2.durationMs >= 1500 && ev2.durationMs <= 3500);

  // fakeTurn: visual 150ms twitch during GREEN without changing state
  const fakeEvents = [];
  const sf = createLightScheduler({
    rng: makeSeededRng(7),
    greenMinMs: 3000,
    greenMaxMs: 3000,
    fakeTurnChance: 1,
    doubleTurnChance: 0,
  });
  sf.step(1500, (ev) => fakeEvents.push(ev));
  assert.equal(sf.state, 'GREEN');
  assert.equal(sf.isFakeTwitchActive(), true);
  assert.equal(fakeEvents.some((e) => e.isFakeTurn && e.twitchMs === 150), true);

  // doubleTurn: two TRANSITIONs in a row
  const sd = createLightScheduler({
    rng: makeSeededRng(11),
    greenMinMs: 1000,
    greenMaxMs: 1000,
    transitionMinMs: 200,
    transitionMaxMs: 200,
    redMinMs: 1000,
    redMaxMs: 1000,
    fakeTurnChance: 0,
    doubleTurnChance: 1,
  });
  const t1 = sd.step(1000);
  assert.equal(t1.state, 'TRANSITION');
  const t2 = sd.step(200);
  assert.equal(t2.state, 'TRANSITION');
  assert.equal(t2.isDoubleTurn, true);
  const r = sd.step(200);
  assert.equal(r.state, 'RED');
});

test('ClientSimulator InputBuffer (20Hz), clampSpeed, and validateRedLight anti-cheat', () => {
  const buf = createInputBuffer(10);
  assert.equal(buf.recordIfDue(0.02, 0, -1, false, 1000), null);
  const pkt = buf.recordIfDue(0.035, 0, -1, false, 1035);
  assert.ok(pkt !== null);
  assert.equal(pkt.seq, 1);

  const sim = createClientSimulator(130);
  const ok = sim.clampSpeed({ x: 500, y: 500 }, { x: 500, y: 493.5 }, 0.05);
  assert.equal(ok.accepted, true);

  const hack = sim.clampSpeed({ x: 500, y: 500 }, { x: 500, y: 480 }, 0.04);
  assert.equal(hack.accepted, false);
  assert.equal(hack.reason, 'speedHack');
  assert.equal(sim.cheatFlags.speedHack, 1);

  const tp = clampSpeed({ x: 500, y: 500 }, { x: 540, y: 500 }, 0.05, 130, sim.cheatFlags);
  assert.equal(tp.accepted, false);
  assert.equal(tp.reason, 'teleport');

  assert.equal(validateRedLight({ x: 0, y: 100 }, { x: 0, y: 80 }, 'RED', 100), 'alive');
  assert.equal(validateRedLight({ x: 0, y: 100 }, { x: 0, y: 98 }, 'RED', 120), 'alive');
  assert.equal(validateRedLight({ x: 0, y: 100 }, { x: 0, y: 95 }, 'RED', 120), 'dead');
});

test('CrowdSim spawns 500 players, culls with zero-GC buffer, and adapts Q LOW/NORMAL', () => {
  const crowd = createCrowd(DEFAULT_CHARACTER, MAX_PLAYERS, makeSeededRng());
  assert.equal(crowd.players.length, 500);
  assert.equal(countAlivePlayers(crowd.players), 500);

  const out = [];
  const count = cullVisiblePlayersInto(
    crowd.players,
    crowd.localPlayer.x - 270,
    crowd.localPlayer.y - 480,
    540,
    960,
    out,
    36,
    16,
    0,
    1.0
  );
  assert.ok(count > 80 && count <= 260);

  const grid = createSpatialGrid(240);
  grid.rebuild(crowd.players);
  const gridOut = [];
  const gridCount = grid.queryRectInto(
    crowd.localPlayer.x - 270,
    crowd.localPlayer.y - 480,
    crowd.localPlayer.x + 270,
    crowd.localPlayer.y + 480,
    gridOut
  );
  assert.ok(gridCount >= count);

  const pool = createParticlePool(120);
  assert.equal(pool.capacity, 80);
  for (let i = 0; i < 10; i++) {
    pool.spawnConfettiBurst(100, 100, '#00B86B', makeSeededRng(i + 1), 10);
  }
  assert.ok(pool.getActiveCount() <= 80);
  pool.setQualityMode('LOW');
  assert.ok(pool.getActiveCount() <= 40);

  const aq = createAdaptiveQualityState();
  assert.equal(stepAdaptiveQuality(aq, 24, 0.5), 'NORMAL');
  assert.equal(stepAdaptiveQuality(aq, 24, 0.6), 'NORMAL');
  assert.equal(stepAdaptiveQuality(aq, 24, 0.6), 'LOW');
  for (let i = 0; i < 4; i++) stepAdaptiveQuality(aq, 60, 1.0);
  assert.equal(stepAdaptiveQuality(aq, 60, 1.0), 'NORMAL');
});

test('GameRegistry runs RedLightModule and RhythmSprintModule contracts cleanly', () => {
  const rl = createRedLightModule();
  const rs = createRhythmSprintModule();
  GameRegistry.register('red_light_test', rl);
  GameRegistry.register('rhythm_sprint_test', rs);
  assert.ok(GameRegistry.get('red_light_test'));
  assert.ok(GameRegistry.get('rhythm_sprint_test'));

  const rng = makeSeededRng(10);
  const crowd = createCrowd(DEFAULT_CHARACTER, 100, rng);
  const arena = {
    roundSpec: SEASON_ROUNDS[0],
    camera: { x: 1200, y: 1680 },
    viewWorldW: 540,
    viewWorldH: 960,
    particles: createParticlePool(120),
    simulator: createClientSimulator(130),
    qualityMode: 'NORMAL',
    rng,
  };
  rl.init(arena, crowd, GameState);
  const startY = crowd.localPlayer.y;
  rl.update(0.05, { moveX: 0, moveY: -1, holdStill: false });
  const deltaY = startY - crowd.localPlayer.y;
  assert.ok(deltaY >= 6 && deltaY <= 7, `expected arcade_snap step 6..7px, got ${deltaY}`);
  assert.equal(Number.isInteger(crowd.localPlayer.y), true);
  assert.equal(rl.getPlayerStatus(crowd.localPlayer), 'running');
  rl.cleanup();

  // Rhythm Sprint test
  const crowd2 = createCrowd(DEFAULT_CHARACTER, 100, rng);
  arena.roundSpec = SEASON_ROUNDS[1];
  rs.init(arena, crowd2, GameState);
  for (let i = 0; i < 20; i++) {
    rs.update(0.05, {});
  }
  const cue = rs.getRhythmState().cueSide;
  if (cue) {
    const preY = crowd2.localPlayer.y;
    rs.update(0.05, { rhythmTap: cue });
    rs.update(0.05, {});
    assert.ok(crowd2.localPlayer.y < preY, 'correct rhythm tap advances player');
  }
  rs.cleanup();
});

test('Economy enforces NO stored Stars balance, earned $CLICK daily spin, direct XTR invoices, and full-only refunds', () => {
  const tg = TelegramBridge.init();
  assert.equal(tg.playerName, 'Player 42');

  // Hard rule: NO stored player Stars wallet/balance
  assert.equal(Economy.getStarsBalance, undefined);
  assert.equal(Economy.setStarsBalance, undefined);
  assert.equal(Economy.deductStars, undefined);

  // $CLICK cannot buy shop items
  assert.equal(Economy.purchaseShopItem('trail_cyan').ok, false);

  // Daily spin awards +20 $CLICK earned path once per UTC day
  Economy.setBalance(100);
  const spin1 = Economy.claimDailySpin(new Date('2026-12-26T10:00:00Z'));
  assert.equal(spin1.ok, true);
  assert.equal(spin1.currency, 'CLICK');
  assert.equal(spin1.reward, 20);
  assert.equal(spin1.balance, 120);
  const spin2 = Economy.claimDailySpin(new Date('2026-12-26T12:00:00Z'));
  assert.equal(spin2.ok, false);

  // Direct XTR invoice helpers & full-only refund rules
  assert.equal(createShopInvoiceLink('body_red', 25).currency, 'XTR');
  assert.equal(createGiftInvoiceLink('body_red', 30).amount, 30);
  assert.equal(createNumberInvoiceLink('num_456', 80).amount, 80);
  assert.equal(HOSTING_TIERS.length, 8);
  assert.ok(REFUND_RULES.every((r) => r.partialAllowed === false));

  const rfd = refundStarPaymentStub('chg_test_1', { amountStars: 40, reason: 'failed_delivery' });
  assert.equal(rfd.refundType, 'FULL_ONLY');
  assert.equal(getRefundOutbox()[0].chargeId, 'chg_test_1');

  assert.equal(Economy.connectMockWallet(), '0xABC...123');
  const nft = Economy.mintNft(DEFAULT_CHARACTER, 'Player 42');
  assert.equal(nft.tokenId, '#0001');
  assert.equal(SEASON_ROUNDS.length, 6);
});

test('Part 1: AdminTunables persists, notifies, sanitizes, and resets defaults', () => {
  resetTunables();
  const defaults = getTunables();
  assert.equal(defaults.worldSize, 2400);
  assert.equal(defaults.finishY, 300);
  assert.equal(defaults.playerSpeed, 130);
  assert.equal(defaults.movementMode, 'arcade_snap');
  assert.equal(defaults.showLocalMarker, true);
  assert.equal(defaults.minimapHz, 5);
  assert.equal(defaults.adaptiveFpsThreshold, 30);

  let notified = null;
  const unsub = subscribeTunables((next) => {
    notified = next;
  });
  setTunable('movementMode', 'smooth');
  assert.equal(getTunables().movementMode, 'smooth');
  assert.equal(notified?.movementMode, 'smooth');

  setTunable('movementMode', 'invalid_mode');
  assert.equal(getTunables().movementMode, 'arcade_snap');

  setTunable('showLocalMarker', false);
  assert.equal(getTunables().showLocalMarker, false);
  unsub();
  resetTunables();
  assert.equal(getTunables().showLocalMarker, true);
});

test('Part 1: Movement arcade_snap vs smooth, SpatialGrid standalone, and LightScheduler options', () => {
  const vec = normalizeInputVector(3, 4);
  assert.ok(Math.abs(vec.mag - 1) < 1e-6);
  assert.equal(resolveFacing(-0.9, 0.2), 'left');
  assert.equal(resolveFacing(0.1, -0.8), 'up');

  const clamped = clampToWorldBounds(-10, 5000, 2400, 2400, 36);
  assert.deepEqual(clamped, { x: 0, y: 2364 });

  const snapStep = computeMovementStep({
    x: 100,
    y: 500,
    inputX: 0,
    inputY: -1,
    dt: 0.05,
    speed: 130,
    mode: 'arcade_snap',
  });
  assert.equal(Number.isInteger(snapStep.y), true);
  assert.equal(snapStep.facing, 'up');

  const smoothStep = computeMovementStep({
    x: 100,
    y: 500,
    inputX: 0,
    inputY: -1,
    dt: 0.05,
    speed: 130,
    mode: 'smooth',
  });
  assert.ok(Math.abs(500 - smoothStep.y - 6.5) < 1e-6);

  const sgrid = createStandaloneSpatialGrid(240, 2400, 2400);
  sgrid.rebuild([
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 2000, y: 2000 },
  ]);
  const found = [];
  const cnt = sgrid.queryRectInto(0, 0, 300, 300, found);
  assert.equal(cnt, 1);
  assert.equal(found[0].id, 'a');

  const sched = createLightScheduler({
    rng: makeSeededRng(7),
    greenMinMs: 2800,
    greenMaxMs: 6500,
    transitionMinMs: 200,
    transitionMaxMs: 600,
    redMinMs: 1500,
    redMaxMs: 3500,
    fakeTurnChance: 1,
    doubleTurnChance: 0,
  });
  assert.equal(sched.state, 'GREEN');
  sched.step(sched.durationMs);
  assert.equal(sched.state, 'TRANSITION');
  const next = sched.step(sched.durationMs);
  assert.ok(next && (next.state === 'RED' || next.state === 'GREEN'));
});

test('Part 1: LobbyWorld and PixelIcon module entry points resolve cleanly', () => {
  assert.equal(typeof createLobbyWorld, 'function');
  assert.ok(LOBBY_WORLD_W > 0 && LOBBY_WORLD_H > 0);
  const clampedLobby = clampLobbyPos(-50, 9999);
  assert.ok(clampedLobby.x > 0 && clampedLobby.y < LOBBY_WORLD_H);
  assert.equal(getCountdownColorPhase(3, 15).phase, 'red');
  assert.equal(getCountdownColorPhase(12, 15).phase, 'green');

  const svg = renderPixelIcon('play', '#00B86B', 16);
  assert.ok(svg.includes('<svg') && svg.includes('crispEdges'));
});

