import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FINAL_ARENA_DURATION_SEC,
  GAMBIT_CARDS,
  createFinalSquidArenaModule,
  isInsideBottomSquare,
  isInsideCentralTriangle,
  isInsideSquidCourt,
  isInsideTopCircle,
  pointInPolygon,
} from '../src/games/FinalSquidArenaModule.js';

function makeCrowd() {
  const local = {
    id: 'local',
    isLocal: true,
    alive: true,
    finished: false,
    x: 180,
    y: 420,
    config: { bodyColor: '#00B86B', number: 42 },
  };
  return { players: [local], localPlayer: local };
}

test('FinalSquidArena: exact point-in-polygon Squid Court geometry checks all 4 zones', () => {
  assert.equal(pointInPolygon(5, 5, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]), true);
  assert.equal(pointInPolygon(15, 5, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]), false);

  assert.equal(isInsideSquidCourt(180, 360, 180, 360, 128, 1), true, 'center inside triangle');
  assert.equal(isInsideCentralTriangle(180, 360, 180, 360, 128, 1), true, 'central triangle exact');
  assert.equal(isInsideTopCircle(180, 260, 180, 360, 128, 1), true, 'top circle inside');
  assert.equal(isInsideBottomSquare(180, 460, 180, 360, 128, 1), true, 'bottom square inside');
  assert.equal(isInsideSquidCourt(10, 360, 180, 360, 128, 1), false, 'far left outside');
  assert.equal(isInsideSquidCourt(180, 50, 180, 360, 128, 1), false, 'far north outside');
});

test('FinalSquidArena: Blind Gambit selection reveals both cards and enters play phase', () => {
  assert.equal(GAMBIT_CARDS.length, 3);
  const mod = createFinalSquidArenaModule();
  mod.init({ roundSpec: { durationSec: FINAL_ARENA_DURATION_SEC }, screenW: 360, screenH: 640 }, makeCrowd());
  assert.equal(mod.getState().phase, 'gambit');
  assert.equal(mod.getState().localRole, 'attacker');
  assert.equal(mod.getState().rivalRole, 'defender');
  assert.equal(mod.getState().rivalGambit, null, 'rival card hidden before reveal');

  assert.equal(mod.selectGambit('shadow_feint'), true);
  assert.equal(mod.getState().phase, 'reveal');
  assert.equal(mod.getState().localGambit, 'shadow_feint');
  assert.ok(Boolean(mod.getState().rivalGambit), 'rival card revealed simultaneously');

  for (let i = 0; i < 30; i++) mod.update(0.05, {});
  assert.equal(mod.getState().phase, 'play');
});

test('FinalSquidArena: dash consumes stamina, guard activates shield, sudden death narrows boundary', () => {
  const mod = createFinalSquidArenaModule();
  mod.init({ roundSpec: { durationSec: FINAL_ARENA_DURATION_SEC, skipGambit: true }, screenW: 360, screenH: 640 }, makeCrowd());
  const st0 = mod.getState();
  assert.equal(st0.localHp, 100);
  assert.equal(st0.rivalHp, 100);
  assert.equal(st0.suddenDeath, false);

  assert.equal(mod.dash(0, -1), true);
  assert.ok(mod.getState().localStamina < 100, 'lunge/dash consumes stamina');
  assert.ok(mod.getState().localVy < 0, 'lunge applies upward kinetic impulse');

  mod.update(0.05, { arenaGuard: true });
  assert.equal(mod.getState().localGuard, true);

  // Verify Sudden Death Lightning Cage shrink when <= 15s left
  const modSD = createFinalSquidArenaModule();
  modSD.init({ roundSpec: { durationSec: 10 }, screenW: 360, screenH: 640 }, makeCrowd());
  modSD.update(0.05, {});
  assert.equal(modSD.getState().suddenDeath, true);
  assert.ok(modSD.getState().shrinkScale < 1.0, 'chalk boundary shrinks during Sudden Death');
});

test('FinalSquidArena: mid-match twist swaps Attacker & Defender roles at 30s mark', () => {
  const mod = createFinalSquidArenaModule();
  mod.init({ roundSpec: { durationSec: 50, skipGambit: true }, screenW: 360, screenH: 640 }, makeCrowd());
  assert.equal(mod.getState().localRole, 'attacker');
  assert.equal(mod.getState().roleReversed, false);

  // Advance past 20.1s (timeLeft drops below 30s)
  for (let i = 0; i < 420; i++) {
    mod.update(0.05, {});
    if (mod.getState().roleReversed) break;
  }
  assert.equal(mod.getState().roleReversed, true);
  assert.equal(mod.getState().localRole, 'defender');
  assert.equal(mod.getState().rivalRole, 'attacker');
});

test('FinalSquidArena: winning crowns Champion with bonus jackpot payout', () => {
  const mod = createFinalSquidArenaModule();
  mod.init({ roundSpec: { durationSec: 0.2 }, screenW: 360, screenH: 640 }, makeCrowd());
  for (let i = 0; i < 8; i++) mod.update(0.05, {});
  const res = mod.getRoundResult();
  assert.equal(res?.survived, true);
  assert.equal(res?.isChampion, true);
  assert.ok(res?.bonusClick >= 250);
  assert.ok(res?.bonusXp >= 400);
});
