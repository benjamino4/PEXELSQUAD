import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FRENZY_THRESHOLD_SEC,
  HIDEOUT_ACTIVE_SEC,
  LIGHTS_OUT_DURATION_SEC,
  LIGHTS_OUT_INTRO_SEC,
  MIDNIGHT_DECREES,
  SHADOW_BUNK_HIDEOUTS,
  createLightsOutModule,
} from '../src/games/LightsOutModule.js';
import { SEASON_ROUNDS } from '../src/config/constants.js';
import { TOURNAMENT_GAMES, TOURNAMENT_TIERS } from '../src/config/tournamentConstants.js';

function makeCrowd(count = 80) {
  const players = [];
  for (let i = 0; i < count; i++) {
    players.push({
      id: i === 0 ? 'local' : `bot_${i}`,
      isLocal: i === 0,
      alive: true,
      finished: false,
      x: 800,
      y: 605,
      config: { bodyColor: '#00B86B' },
    });
  }
  return { players, localPlayer: players[0] };
}

function makeSeededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('LightsOut: defaults to 5-minute (300s) endurance timer with 3s Front Man Broadcast intro', () => {
  assert.equal(LIGHTS_OUT_DURATION_SEC, 300);
  assert.equal(LIGHTS_OUT_INTRO_SEC, 3.0);
  assert.equal(SEASON_ROUNDS[2].durationSec, 300);
  assert.equal(TOURNAMENT_GAMES.lights_out_midnight.durationSec, 300);

  const mod = createLightsOutModule();
  mod.init({ roundSpec: { durationSec: LIGHTS_OUT_DURATION_SEC }, screenW: 360, screenH: 640 }, makeCrowd());
  const s0 = mod.getState();
  assert.equal(s0.phase, 'intro');
  assert.equal(s0.timeLeft, 300);
  assert.equal(s0.guardCount, 6);
  assert.ok(SHADOW_BUNK_HIDEOUTS.length >= 16);
  assert.ok(s0.activeHideoutCount >= 3 && s0.activeHideoutCount <= 4);
  assert.ok(mod.getBannerState().text.includes('FRONT MAN BROADCAST'));

  // Advance through 3.0s Front Man Broadcast cutscene
  for (let i = 0; i < 65; i++) mod.update(0.05, {});
  assert.equal(mod.getState().phase, 'play');
});

test('LightsOut: walking is silent while sprinting drains stamina and emits Sound Wave Rings', () => {
  const mod = createLightsOutModule();
  mod.init({ roundSpec: { durationSec: 300, skipIntro: true }, rng: makeSeededRng(9), screenW: 360, screenH: 640 }, makeCrowd());

  // Walk silently
  for (let i = 0; i < 10; i++) mod.update(0.05, { moveX: 0, moveY: -1, sprint: false });
  assert.equal(mod.getState().noiseLevel, 0);
  assert.equal(mod.getState().staminaLevel, 100);

  // Sprint drains stamina and emits white sound wave ring
  mod.update(0.05, { moveX: 1, moveY: 0, sprint: true });
  assert.ok(mod.getState().noiseLevel > 0);
  assert.ok(mod.getState().staminaLevel < 100);
  assert.ok(mod.getState().soundRingCount >= 1);

  // Loud sound directly near a guard alerts them (? / !)
  const g0 = mod.getState().guards[0];
  mod.emitNoiseAt(g0.x + 20, g0.y, 240, 'local', true);
  mod.update(0.1, {});
  const afterG0 = mod.getState().guards[0];
  assert.ok(afterG0.state === 'chase' || afterG0.state === 'investigate');
});

test('LightsOut: all 5 Front Man Midnight Decrees execute their signature twist mechanics', () => {
  assert.equal(MIDNIGHT_DECREES.length, 5);

  // A) Statue Curfew: even slow walking triggers red alarm ring
  const mA = createLightsOutModule();
  mA.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(11), screenW: 360, screenH: 640 }, makeCrowd());
  mA.triggerDecreeForTest('statue_curfew');
  mA.update(0.05, { moveX: 0, moveY: -0.5, sprint: false });
  assert.ok(mA.getState().feed.some((f) => f.text.includes('CURFEW BROKEN')));

  // B) False Dawn: 2.5s warning hum then lights slam ON
  const mB = createLightsOutModule();
  mB.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(12), screenW: 360, screenH: 640 }, makeCrowd());
  mB.triggerDecreeForTest('false_dawn');
  assert.equal(mB.getState().falseDawnLit, false);
  for (let i = 0; i < 55; i++) mB.update(0.05, {});
  assert.equal(mB.getState().falseDawnLit, true);

  // C) Mimic Shadows: spawns 4 hideouts with 2 rigged trap hideouts
  const mC = createLightsOutModule();
  mC.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(13), screenW: 360, screenH: 640 }, makeCrowd());
  mC.triggerDecreeForTest('mimic_shadows');
  const traps = mC.getState().activeHideouts.filter((h) => h.isTrap);
  assert.equal(traps.length, 2, 'mimic_shadows should rig exactly 2 trap hideouts');

  // D) Heartbeat Hunt: selects a survivor with highest Panic Meter
  const mD = createLightsOutModule();
  mD.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(14), screenW: 360, screenH: 640 }, makeCrowd());
  mD.triggerDecreeForTest('heartbeat_hunt');
  mD.update(0.05, {});
  assert.ok(Boolean(mD.getState().huntTargetId), 'heartbeat_hunt should mark highest-panic survivor');

  // E) Lockdown Shutters: seals left or right bunk wing
  const mE = createLightsOutModule();
  mE.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(15), screenW: 360, screenH: 640 }, makeCrowd());
  mE.triggerDecreeForTest('lockdown_shutters');
  const side = mE.getState().shutterSide;
  assert.ok(side === 'left' || side === 'right');
});

test('LightsOut: 3-4 active hideouts decay after 7s into a 4-5s blackout gap then respawn at new locations', () => {
  const mod = createLightsOutModule();
  mod.init({ roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(21), screenW: 360, screenH: 640 }, makeCrowd());

  const initialIds = mod.getState().activeHideouts.map((h) => h.id);
  assert.ok(initialIds.length >= 3 && initialIds.length <= 4);
  assert.equal(mod.getState().hideoutPhase, 'active');

  const activeSteps = Math.ceil((HIDEOUT_ACTIVE_SEC + 0.15) / 0.05);
  for (let i = 0; i < activeSteps; i++) mod.update(0.05, {});
  assert.equal(mod.getState().hideoutPhase, 'gap');
  assert.equal(mod.getState().activeHideoutCount, 0);
  assert.ok(mod.getBannerState().text.includes('NEXT SHADOWS IN'));

  // Advance past max 5s gap window
  for (let i = 0; i < 110; i++) mod.update(0.05, {});
  assert.equal(mod.getState().hideoutPhase, 'active');
  const nextIds = mod.getState().activeHideouts.map((h) => h.id);
  assert.ok(nextIds.length >= 3 && nextIds.length <= 4);
  for (const id of nextIds) {
    assert.ok(!initialIds.includes(id), `respawned hideout ${id} should differ from previous wave`);
  }
});

test('LightsOut: FRENZY LOCKDOWN activates at final 20s and spawns 7th central guard', () => {
  const mod = createLightsOutModule();
  mod.init({ roundSpec: { durationSec: FRENZY_THRESHOLD_SEC + 0.2, skipIntro: true, practice: true }, screenW: 360, screenH: 640 }, makeCrowd());

  const baseAngle = mod.getState().coneHalfAngle;
  assert.equal(mod.getState().frenzyActive, false);
  assert.equal(mod.getState().guardCount, 6);

  for (let i = 0; i < 8; i++) mod.update(0.05, {});
  const st = mod.getState();
  assert.equal(st.frenzyActive, true);
  assert.equal(st.guardCount, 7);
  assert.ok(st.coneHalfAngle > baseAngle * 1.2);
  assert.ok(st.guardSpeedMult >= 1.3);
});

test('LightsOut: panic meter fills while sprinting continuously and triggers gasp ring at max', () => {
  const mod = createLightsOutModule();
  mod.init(
    { roundSpec: { durationSec: 300, skipIntro: true, practice: true }, rng: makeSeededRng(42), screenW: 360, screenH: 640 },
    makeCrowd()
  );

  const hd = [...mod.getState().activeHideouts].sort(
    (a, b) => Math.hypot(a.x + a.w / 2 - 800, a.y + a.h / 2 - 605) - Math.hypot(b.x + b.w / 2 - 800, b.y + b.h / 2 - 605)
  )[0];
  let maxPanicSeen = 0;
  let sawGasp = false;
  for (let i = 0; i < 200; i++) {
    const st = mod.getState();
    if (st.hidden) {
      mod.update(0.05, {});
    } else {
      const dx = hd.x + hd.w / 2 - st.local.x;
      const dy = hd.y + hd.h / 2 - st.local.y;
      const d = Math.hypot(dx, dy);
      mod.update(0.05, d > 8 ? { moveX: dx / d, moveY: dy / d, sprint: true } : {});
    }
    maxPanicSeen = Math.max(maxPanicSeen, mod.getState().panicLevel);
    if (mod.getState().feed.some((f) => f.text.includes('PANIC GASP'))) {
      sawGasp = true;
      break;
    }
  }
  assert.ok(maxPanicSeen > 60, `panic should climb sharply (saw ${maxPanicSeen})`);
  assert.ok(sawGasp, 'holding breath inside hideout should fill panic meter and trigger an involuntary gasp ring');
});

test('LightsOut: surviving round duration wins cleanly', () => {
  const modWin = createLightsOutModule();
  modWin.init({ roundSpec: { durationSec: 0.4, skipIntro: true }, screenW: 360, screenH: 640 }, makeCrowd());
  for (let i = 0; i < 12; i++) modWin.update(0.05, {});
  assert.equal(modWin.getRoundResult()?.survived, true);
  assert.equal(modWin.getState().phase, 'win');
});

test('LightsOut: wired into Season Round 3 and every tournament tier catalog', () => {
  assert.equal(SEASON_ROUNDS[2].gameId, 'lights_out');
  assert.equal(TOURNAMENT_GAMES.lights_out_midnight.moduleId, 'lights_out');
  for (const tier of Object.values(TOURNAMENT_TIERS)) {
    assert.ok(tier.allowedGameIds.includes('lights_out_midnight'));
  }
});
