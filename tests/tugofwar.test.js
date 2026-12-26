/**
 * tugofwar.test.js — Pure Node unit tests for Tug of War minigame,
 * TugOfWarGauge, AdminRules, InlineButtonPanel, and Medium-tier-only gating.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTelegramAdminMenu,
  getExtRules,
  getTugOfWarRules,
  handleTelegramAdminCallback,
  removeLobbyPoster,
  resetGameGroupDefaults,
  setGameTunable,
  updateExtSectionField,
  upsertLobbyPoster,
} from '../src/admin/AdminRules.js';
import { TIER_ORDER, TOURNAMENT_TIERS } from '../src/config/tournamentConstants.js';
import { DEFAULT_TUNABLES } from '../src/config/tunables.js';
import { createTugOfWarGauge } from '../src/games/TugOfWarGauge.js';
import { createTugOfWarModule, splitPlayersIntoTeams } from '../src/games/TugOfWarModule.js';
import {
  renderConfirmBar,
  renderStepperRow,
  renderToggleRow,
} from '../src/ui/InlineButtonPanel.js';

function makeFakePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p_${i}`,
    name: `Player ${i}`,
    isLocal: i === 0,
    alive: true,
    x: 0,
    y: 0,
    facing: 'right',
    velSpeed: 0,
    walkFrame: 0,
    bobOffset: 0,
    deathTime: 0,
    animSeed: i * 17,
    config: { number: i + 1 },
  }));
}

test('TugOfWarGauge: scores GOLD (+4), GREEN (+3), YELLOW (+1), RED (0/miss)', () => {
  const gauge = createTugOfWarGauge({
    goldZonePct: 1.5,
    greenZonePct: 5,
    yellowZonePct: 20,
    needleSpeedMin: 1.0,
    needleSpeedMax: 2.5,
    needleSpeedChangeChance: 80,
  });

  gauge.setAngleForTest(0);
  const gold = gauge.evaluateTap();
  assert.equal(gold.zone, 'gold');
  assert.equal(gold.points, 4);
  assert.equal(gold.isMiss, false);

  gauge.setAngleForTest(0.02); // inside green (halfWidth ~ 0.025)
  const green = gauge.evaluateTap();
  assert.equal(green.zone, 'green');
  assert.equal(green.points, 3);
  assert.equal(green.isMiss, false);

  gauge.setAngleForTest(0.06); // inside yellow (halfWidth ~ 0.10)
  const yellow = gauge.evaluateTap();
  assert.equal(yellow.zone, 'yellow');
  assert.equal(yellow.points, 1);
  assert.equal(yellow.isMiss, false);

  gauge.setAngleForTest(0.5); // bottom -> RED miss
  const red = gauge.evaluateTap();
  assert.equal(red.zone, 'red');
  assert.equal(red.points, 0);
  assert.equal(red.isMiss, true);
});

test('TugOfWarGauge: needle changes speed on full rotation when chance triggers', () => {
  let step = 0;
  const rngVals = [0.2, 0.9, 0.1, 0.95]; // <0.8 triggers speed change
  const rng = () => rngVals[step++ % rngVals.length];
  const gauge = createTugOfWarGauge(
    { needleSpeedMin: 1.0, needleSpeedMax: 2.5, needleSpeedChangeChance: 100 },
    rng
  );
  const before = gauge.getState().speed;
  gauge.update(1.5);
  const st = gauge.getState();
  assert.ok(st.rotations >= 1, 'expected at least 1 rotation');
  assert.notEqual(before, st.speed, 'expected needle speed to reroll after rotation');
});

test('splitPlayersIntoTeams: balances equal counts and inserts 1 mock bot for odd count', () => {
  const evenPlayers = makeFakePlayers(10);
  const evenSplit = splitPlayersIntoTeams(evenPlayers, 'auto_balanced', () => 0.4);
  assert.equal(evenSplit.teamA.length, 5);
  assert.equal(evenSplit.teamB.length, 5);
  assert.equal(evenSplit.addedBot, null);

  const oddPlayers = makeFakePlayers(11);
  const oddSplit = splitPlayersIntoTeams(oddPlayers, 'random', () => 0.4);
  assert.equal(oddSplit.teamA.length, 6);
  assert.equal(oddSplit.teamB.length, 6);
  assert.ok(oddSplit.addedBot && oddSplit.addedBot.isMockBalanceBot);
});

test('Tug of War is listed ONLY in Medium tiers (100-300 players)', () => {
  for (const tid of TIER_ORDER) {
    const tier = TOURNAMENT_TIERS[tid];
    const hasTow = tier.allowedGameIds.includes('tug_of_war_classic');
    if (tid === 'T100_200' || tid === 'T200_300') {
      assert.equal(hasTow, true, `${tid} must include tug_of_war_classic`);
    } else {
      assert.equal(hasTow, false, `${tid} must NOT include tug_of_war_classic`);
    }
  }
});

test('TugOfWarModule: hides scores during PULL and reveals raw sums on CALC', () => {
  resetGameGroupDefaults('tug_of_war', 'admin_preview');
  const mod = createTugOfWarModule();
  const players = makeFakePlayers(101); // odd count tests bot insertion too
  const crowd = { players, localPlayer: players[0] };
  const arena = { tunables: { worldSize: 2400 }, camera: { x: 1200, y: 1200 }, rng: () => 0.5 };
  mod.init(arena, crowd);

  const s0 = mod.getTugOfWarState();
  assert.equal(s0.phase, 'PULL');
  assert.equal(s0.scoresHidden, true);
  assert.equal(s0.teamAScore, null);
  assert.equal(s0.teamBScore, null);
  assert.equal(s0.teamACount, s0.teamBCount);

  // Advance past pullWindowSec (default 15s) into CALC
  for (let i = 0; i < 160; i++) mod.update(0.1, {});
  const s1 = mod.getTugOfWarState();
  assert.equal(s1.phase, 'CALC');
  assert.equal(s1.scoresHidden, false);
  assert.equal(typeof s1.teamAScore, 'number');
  assert.equal(typeof s1.teamBScore, 'number');
  assert.equal(mod.getBannerState().text, 'DRAG!');
  mod.cleanup();
});

test('AdminRules: clamping, locked 10% cut & 90/10 split, poster CRUD, and Telegram /admin callbacks', () => {
  const stepRes = setGameTunable('pullCycles', 99, 'admin_preview');
  assert.equal(stepRes.ok, true);
  assert.equal(stepRes.value, 7, 'pullCycles must clamp to max 7');

  const lockCut = updateExtSectionField('tournaments', 'registrationCutPct', 50, 'admin_preview');
  assert.equal(lockCut.ok, false);
  assert.equal(lockCut.reason, 'locked_read_only');

  const lockSplit = updateExtSectionField('auctions', 'splitLabel', '50/50', 'admin_preview');
  assert.equal(lockSplit.ok, false);
  assert.equal(lockSplit.reason, 'locked_read_only');

  const added = upsertLobbyPoster(
    { id: 'test_p1', title: 'TEST CUP', tagline: 'JOIN NOW', color: '#00B86B', action: 'tournaments' },
    'admin_preview'
  );
  assert.equal(added.ok, true);
  assert.ok(getExtRules().lobby.posters.some((p) => p.id === 'test_p1'));
  const removed = removeLobbyPoster('test_p1', 'admin_preview');
  assert.equal(removed.ok, true);
  assert.ok(!getExtRules().lobby.posters.some((p) => p.id === 'test_p1'));

  const menu = buildTelegramAdminMenu('HOME');
  assert.ok(menu.reply_markup.inline_keyboard.length >= 6);

  const cbReset = handleTelegramAdminCallback('adm:reset:tug_of_war', 'admin_preview');
  assert.equal(cbReset.ok, true);
  assert.equal(getTugOfWarRules().pullCycles, DEFAULT_TUNABLES.pullCycles);

  const cbToggle = handleTelegramAdminCallback('adm:toggle:spectatorsCheer', 'admin_preview');
  assert.equal(cbToggle.ok, true);
  assert.equal(getTugOfWarRules().spectatorsCheer, !DEFAULT_TUNABLES.spectatorsCheer);
  resetGameGroupDefaults('tug_of_war', 'admin_preview');
});

test('InlineButtonPanel: renders stepper, toggle, and confirm bar markup cleanly', () => {
  const stepHtml = renderStepperRow({
    key: 'pullCycles',
    label: 'Pull Cycles',
    value: 5,
    min: 3,
    max: 7,
    step: 1,
    defaultValue: 5,
  });
  assert.ok(stepHtml.includes('data-testid="step-minus-pullCycles"'));
  assert.ok(stepHtml.includes('data-testid="step-plus-pullCycles"'));

  const togHtml = renderToggleRow({ key: 'spectatorsCheer', label: 'Cheer', value: true });
  assert.ok(togHtml.includes('data-testid="toggle-spectatorsCheer"'));
  assert.ok(togHtml.includes('>ON<'));

  const confHtml = renderConfirmBar({ title: 'RESET', message: 'Reset?' });
  assert.ok(confHtml.includes('data-testid="ibp-confirm-bar"'));
  assert.ok(confHtml.includes('data-testid="ibp-confirm-yes"'));
});

test('Equal starting line: Red Light & Rhythm Sprint place all players on identical Y', async () => {
  const { placePlayersOnStartLine } = await import('../src/engine/CrowdSim.js');
  const { createRedLightModule } = await import('../src/games/RedLightModule.js');
  const { createRhythmSprintModule } = await import('../src/games/RhythmSprintModule.js');

  const pList = makeFakePlayers(20);
  placePlayersOnStartLine(pList, 2400, 2060);
  const firstY = pList[0].y;
  for (const p of pList) {
    assert.equal(p.y, firstY, 'every player must start on identical Y');
    assert.equal(p.facing, 'up');
  }

  const rlPlayers = makeFakePlayers(16);
  const rl = createRedLightModule();
  rl.init({ tunables: { worldSize: 2400, startLineY: 2060 }, camera: { x: 0, y: 0 }, rng: () => 0.5 }, { players: rlPlayers, localPlayer: rlPlayers[0] }, {});
  assert.ok(rlPlayers.every((p) => p.y === 2060), 'RedLight players must share startLineY');
  rl.cleanup();

  const rsPlayers = makeFakePlayers(16);
  const rs = createRhythmSprintModule();
  rs.init({ tunables: { worldSize: 2400, startLineY: 2060 }, camera: { x: 0, y: 0 }, rng: () => 0.5 }, { players: rsPlayers, localPlayer: rsPlayers[0] }, {});
  assert.ok(rsPlayers.every((p) => p.y === 2060), 'RhythmSprint players must share startLineY');
  rs.cleanup();
});

test('TugOfWarModule: single-line formation, triggerPullTap rate limit, and zero mid-match elimination', () => {
  resetGameGroupDefaults('tug_of_war', 'admin_preview');
  const mod = createTugOfWarModule();
  const players = makeFakePlayers(20);
  const arena = { tunables: { worldSize: 2400 }, camera: { x: 1200, y: 1200 }, rng: () => 0.5 };
  mod.init(arena, { players, localPlayer: players[0] });

  // Single-line formation check: Green LEFT facing right, Pink RIGHT facing left, ±2px vertical stagger
  for (const p of players) {
    assert.ok(Math.abs(p.y - 1200) <= 2, 'players must stay in one straight horizontal line');
    if (p.towTeam === 'A') {
      assert.ok(p.x < 1200, 'Team A (Green) must stand left of knot');
      assert.equal(p.facing, 'right');
    } else {
      assert.ok(p.x > 1200, 'Team B (Pink) must stand right of knot');
      assert.equal(p.facing, 'left');
    }
  }

  // Rate limit check (max 6 taps/sec default)
  let okTaps = 0;
  for (let i = 0; i < 10; i++) {
    const r = mod.triggerPullTap();
    if (r.ok) okTaps += 1;
  }
  assert.ok(okTaps >= 1 && okTaps <= 6, `expected rate limit cap <=6, got ${okTaps}`);

  // No players eliminated during pull/calc/drag/reset cycles
  const startAlive = mod.getMetrics().aliveCount;
  for (let i = 0; i < 190; i++) mod.update(0.1, {}); // completes cycle 1 into RESET/cycle 2
  assert.equal(mod.getMetrics().aliveCount, startAlive, 'ALIVE must stay constant during cycles');
  mod.cleanup();
});

test('preRoundCountdownSec clamps 5-20 and default lobby has 5 wall posters', () => {
  assert.equal(DEFAULT_TUNABLES.preRoundCountdownSec, 10);
  const low = setGameTunable('preRoundCountdownSec', 1, 'admin_preview');
  assert.equal(low.value, 5);
  const high = setGameTunable('preRoundCountdownSec', 99, 'admin_preview');
  assert.equal(high.value, 20);
  resetGameGroupDefaults('movement', 'admin_preview');

  const lobby = getExtRules().lobby;
  assert.ok(Array.isArray(lobby.posters) && lobby.posters.length >= 5, 'lobby should seed 5 default wall posters');
});

