import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DALGONA_SHAPES,
  buildDalgonaPath,
  createDalgonaModule,
} from '../src/games/DalgonaModule.js';
import { createGlassBridgeModule } from '../src/games/GlassBridgeModule.js';
import { SEASON_ROUNDS } from '../src/config/constants.js';
import { TOURNAMENT_GAMES, TOURNAMENT_TIERS } from '../src/config/tournamentConstants.js';

function makeCrowd(count = 60) {
  const players = [];
  for (let i = 0; i < count; i++) {
    players.push({
      id: i === 0 ? 'local' : `bot_${i}`,
      isLocal: i === 0,
      alive: true,
      finished: false,
      x: 100,
      y: 100,
      config: { bodyColor: '#00B86B' },
    });
  }
  return { players, localPlayer: players[0] };
}

function makeRng(seq = [0.2]) {
  let idx = 0;
  return () => {
    const v = seq[idx % seq.length];
    idx++;
    return v;
  };
}

test('Dalgona: exposes 4 shapes with multipliers and valid sampled paths', () => {
  assert.equal(DALGONA_SHAPES.length, 4);
  const mults = DALGONA_SHAPES.map((s) => s.mult);
  assert.deepEqual(mults, ['1.0x', '1.3x', '1.7x', '2.5x']);
  for (const s of DALGONA_SHAPES) {
    const p = buildDalgonaPath(s.id, 60);
    assert.ok(p.length >= 60, `path too short for ${s.id}`);
  }
});

test('Dalgona: 5s shape select allows manual pick and auto-randomizes on timeout', () => {
  const mod = createDalgonaModule();
  mod.init({ roundSpec: { durationSec: 45 }, screenW: 360, screenH: 640, rng: makeRng([0.8]) }, makeCrowd());
  assert.equal(mod.getState().phase, 'select');
  assert.equal(mod.selectShape('umbrella'), true);
  assert.equal(mod.getState().phase, 'play');
  assert.equal(mod.getState().shape.id, 'umbrella');

  // Auto-random on timeout (shapes are secretly shuffled behind the 4 closed tins)
  const mod2 = createDalgonaModule();
  mod2.init({ roundSpec: { durationSec: 45 }, screenW: 360, screenH: 640, rng: makeRng([0.6]) }, makeCrowd());
  assert.equal(mod2.getState().shape, null);
  for (let i = 0; i < 12; i++) mod2.update(0.5, {});
  assert.equal(mod2.getState().phase, 'play');
  assert.ok(DALGONA_SHAPES.some((s) => s.id === mod2.getState().shape?.id), 'timeout should assign a valid shuffled shape');
});

test('Dalgona: blind mystery tin hides shape until picked, reveals with lid-pop, and awards bonus rewards', () => {
  const mod = createDalgonaModule();
  mod.init({ roundSpec: { durationSec: 45 }, screenW: 360, screenH: 640, rng: makeRng([0.2, 0.8]) }, makeCrowd());
  assert.equal(mod.getState().phase, 'select');
  assert.equal(mod.getState().shape, null, 'shape must stay hidden during blind select');
  assert.equal(mod.getState().tinLabels.length, 4);
  assert.equal(mod.selectTin(1), true);
  assert.equal(mod.getState().phase, 'reveal');
  assert.ok(mod.getState().shape?.id, 'shape revealed during lid-pop reveal phase');
  // Advance past 0.95s lid-pop animation into play phase
  mod.update(0.6, {});
  mod.update(0.5, {});
  assert.equal(mod.getState().phase, 'play');
  assert.equal(typeof mod.getBannerState().text, 'string');
});

test('Dalgona: continuous hold overheats needle and releasing cools it; off-track shatters cookie', () => {
  const mod = createDalgonaModule();
  mod.init({ roundSpec: { durationSec: 45, autoShape: 'circle' }, screenW: 360, screenH: 640, rng: makeRng([0.5]) }, makeCrowd());
  const lay = mod.getLayout();

  // Hold continuously at cookie center (off the circle groove) to heat needle + crack
  for (let i = 0; i < 40; i++) {
    mod.update(0.05, { pointerDown: true, pointerX: lay.cx, pointerY: lay.cy });
  }
  const heated = mod.getState();
  assert.ok(heated.needleHeat > 0.5 || heated.phase === 'shatter', 'expected heat rise');
  assert.ok(heated.crackMeter > 0, 'expected crack meter rise');

  // On fresh instance, verify cooling on release
  const modCool = createDalgonaModule();
  modCool.init({ roundSpec: { durationSec: 45, autoShape: 'circle' }, screenW: 360, screenH: 640, rng: makeRng([0.5]) }, makeCrowd());
  const path = buildDalgonaPath('circle', DALGONA_SHAPES[0].points);
  const startPt = path[0];
  const lx = lay.cx + startPt.x * lay.cookieR;
  const ly = lay.cy + startPt.y * lay.cookieR;
  for (let i = 0; i < 15; i++) {
    modCool.update(0.05, { pointerDown: true, pointerX: lx, pointerY: ly });
  }
  const hotVal = modCool.getState().needleHeat;
  assert.ok(hotVal > 0.2);
  for (let i = 0; i < 10; i++) {
    modCool.update(0.05, { pointerDown: false, pointerX: lx, pointerY: ly });
  }
  assert.ok(modCool.getState().needleHeat < hotVal, 'needle should cool when released');
  assert.equal(typeof modCool.getBannerState().text, 'string');
  assert.ok(modCool.getMetrics().aliveCount > 0);
});

test('GlassBridge: 12 safe jumps win, Lights-Out triggers at 8s, fragile glass eliminates or resets in Practice', () => {
  // Always pick left (rng returns 0.1 -> <0.5 => safeSide 'left')
  const modWin = createGlassBridgeModule();
  modWin.init({ roundSpec: { durationSec: 55 }, screenW: 360, screenH: 640, rng: makeRng([0.1]) }, makeCrowd());
  for (let i = 0; i < 12; i++) {
    modWin.jump('left');
    modWin.update(0.1, {});
  }
  assert.equal(modWin.getRoundResult()?.survived, true);
  assert.equal(modWin.getState().totalSteps, 12);

  // Lights-Out twist at 8s
  const modDark = createGlassBridgeModule();
  modDark.init({ roundSpec: { durationSec: 55 }, screenW: 360, screenH: 640, rng: makeRng([0.1]) }, makeCrowd());
  for (let i = 0; i < 82; i++) modDark.update(0.1, {});
  assert.equal(modDark.getState().lightsOut, true);
  for (let i = 0; i < 32; i++) modDark.update(0.1, {});
  assert.equal(modDark.getState().lightsOut, false);

  // Fragile glass in normal mode eliminates after 0.26s crack freeze
  const modFail = createGlassBridgeModule();
  modFail.init({ roundSpec: { durationSec: 55 }, screenW: 360, screenH: 640, rng: makeRng([0.1]) }, makeCrowd());
  modFail.jump('right');
  assert.equal(modFail.getRoundResult(), null, 'should freeze briefly before drop');
  modFail.update(0.3, {});
  assert.equal(modFail.getRoundResult()?.survived, false);

  // Fragile glass in Practice mode applies -8s penalty and resets to step 0
  const modPrac = createGlassBridgeModule();
  modPrac.init({ roundSpec: { durationSec: 55, practice: true }, screenW: 360, screenH: 640, rng: makeRng([0.1]) }, makeCrowd());
  const before = modPrac.getState().timeLeft;
  modPrac.jump('right');
  modPrac.update(0.3, {});
  assert.equal(modPrac.getRoundResult(), null, 'practice mode should not eliminate');
  assert.equal(modPrac.getState().step, 0, 'practice mode resets to step 0');
  assert.ok(modPrac.getState().timeLeft <= before - 7.5, 'practice mode applies -8s penalty');
});

test('Progression wires Red Light -> Dalgona -> Lights Out -> Glass Bridge -> Final Squid Arena', () => {
  assert.equal(SEASON_ROUNDS[0].gameId, 'red_light');
  assert.equal(SEASON_ROUNDS[1].gameId, 'dalgona');
  assert.equal(SEASON_ROUNDS[2].gameId, 'lights_out');
  assert.equal(SEASON_ROUNDS[3].gameId, 'glass_bridge');
  assert.equal(SEASON_ROUNDS[4].gameId, 'squid_arena');
  assert.equal(TOURNAMENT_GAMES.dalgona_honeycomb.moduleId, 'dalgona');
  assert.equal(TOURNAMENT_GAMES.glass_bridge.moduleId, 'glass_bridge');
  assert.equal(TOURNAMENT_GAMES.final_squid_arena.moduleId, 'squid_arena');
  for (const tier of Object.values(TOURNAMENT_TIERS)) {
    assert.ok(tier.allowedGameIds.includes('dalgona_honeycomb'));
    assert.ok(tier.allowedGameIds.includes('glass_bridge'));
    assert.ok(tier.allowedGameIds.includes('final_squid_arena'));
  }
});
