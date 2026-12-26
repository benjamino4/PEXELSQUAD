/**
 * core.test.js — Pure Node unit tests for PIXEL SQUID modules using node:test.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { MAX_PLAYERS, SEASON_ROUNDS } from '../src/config/constants.js';
import { DEFAULT_CHARACTER } from '../src/config/palette.js';
import {
  buildCharacterPixels,
  clampPlayerNumber,
  formatPlayerNumber,
  getSpriteCacheKey,
  randomizeCharacter,
  validateCharacterConfig,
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
  cullVisiblePlayersInto,
  stepAdaptiveQuality,
} from '../src/engine/CrowdSim.js';
import { createLightScheduler } from '../src/engine/LightScheduler.js';
import { createParticlePool } from '../src/engine/ParticlePool.js';
import { GameRegistry } from '../src/games/GameRegistry.js';
import { createRedLightModule } from '../src/games/RedLightModule.js';
import { createRhythmSprintModule } from '../src/games/RhythmSprintModule.js';
import { Economy } from '../src/state/Economy.js';
import { GameState } from '../src/state/GameState.js';
import { TelegramBridge } from '../src/telegram/TelegramBridge.js';

function makeSeededRng(seed = 424242) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('CharacterEngine builds 12x12 pixels with 4-way facing eye rules & deterministic cache keys', () => {
  assert.equal(formatPlayerNumber(clampPlayerNumber(7)), '07');
  assert.equal(clampPlayerNumber(999), 99);

  const down = buildCharacterPixels(DEFAULT_CHARACTER, false, 'down');
  const up = buildCharacterPixels(DEFAULT_CHARACTER, false, 'up');
  const left = buildCharacterPixels(DEFAULT_CHARACTER, false, 'left');
  const right = buildCharacterPixels(DEFAULT_CHARACTER, false, 'right');

  const hasEyeAt = (cells, col) =>
    cells.some((c) => c.row === 3 && c.col === col && c.color === '#0B0E14');

  assert.equal(hasEyeAt(down, 4) && hasEyeAt(down, 7), true);
  assert.equal(hasEyeAt(up, 4) || hasEyeAt(up, 7), false);
  assert.equal(hasEyeAt(left, 3) && hasEyeAt(left, 6), true);
  assert.equal(hasEyeAt(right, 5) && hasEyeAt(right, 8), true);

  assert.notEqual(
    getSpriteCacheKey(DEFAULT_CHARACTER, 'down'),
    getSpriteCacheKey(DEFAULT_CHARACTER, 'left')
  );

  const rand = randomizeCharacter(makeSeededRng());
  assert.deepEqual(validateCharacterConfig(rand), rand);
});

test('LightScheduler enforces 5000ms initial GREEN and randomized intervals', () => {
  const scheduler = createLightScheduler({ rng: makeSeededRng(42), speedMultiplier: 1.0 });
  assert.equal(scheduler.state, 'GREEN');
  assert.equal(scheduler.durationMs, 5000);

  assert.equal(scheduler.step(4900), null);
  const ev1 = scheduler.step(100);
  assert.equal(ev1.state, 'TRANSITION');
  assert.ok(ev1.durationMs >= 250 && ev1.durationMs <= 550);

  const ev2 = scheduler.step(ev1.durationMs);
  assert.equal(ev2.state, 'RED');
  assert.ok(ev2.durationMs >= 1800 && ev2.durationMs <= 3200);

  const ev3 = scheduler.step(ev2.durationMs);
  assert.equal(ev3.state, 'TRANSITION');

  const ev4 = scheduler.step(ev3.durationMs);
  assert.equal(ev4.state, 'GREEN');
  assert.ok(ev4.durationMs >= 3000 && ev4.durationMs <= 6000);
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
  assert.ok(Math.abs(startY - crowd.localPlayer.y - 6.5) < 0.01);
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

test('Economy, Season progression, and TelegramBridge fallback work safely', () => {
  const tg = TelegramBridge.init();
  assert.equal(tg.playerName, 'Player 42');

  Economy.setBalance(100);
  assert.equal(Economy.getBalance(), 100);
  assert.equal(Economy.deductEntryFee(10).balance, 90);

  const spin1 = Economy.claimDailySpin(new Date('2026-12-26T10:00:00Z'));
  assert.equal(spin1.ok, true);
  assert.equal(spin1.balance, 110);
  const spin2 = Economy.claimDailySpin(new Date('2026-12-26T12:00:00Z'));
  assert.equal(spin2.ok, false);

  const buy = Economy.purchaseShopItem('trail_cyan');
  assert.equal(buy.ok, true);
  assert.equal(Economy.isCosmeticUnlocked('trail', '#00E5FF'), true);

  assert.equal(Economy.connectMockWallet(), '0xABC...123');
  const nft = Economy.mintNft(DEFAULT_CHARACTER, 'Player 42');
  assert.equal(nft.tokenId, '#0001');
  assert.equal(SEASON_ROUNDS.length, 6);
});
