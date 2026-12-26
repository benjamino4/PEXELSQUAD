/**
 * TournamentScheduler.js — Lobby countdown state machine, countdown color phases
 * (green > yellow > red), 1–2s mock player join stream, and auto-start /
 * min-player auto-cancel logic.
 */

import { randomizeCharacter } from '../engine/CharacterEngine.js';

const MOCK_HANDLES = [
  'PixelKoi', 'DashByte', 'NeonTri', 'Mask456', 'GoldRush',
  'ZeroDrop', 'GuardOne', 'Viper99', 'MintRunner', 'EchoDash',
  'SquareUp', 'CyanGhost', 'ShadowKid', 'PulseAce', 'NovaBit',
];

export function getCountdownPhase(secondsLeft) {
  if (secondsLeft > 8) return 'green';
  if (secondsLeft > 3) return 'yellow';
  return 'red';
}

export function createTournamentScheduler(tournament, options = {}) {
  const rng = options.rng || Math.random;
  let secondsLeft = Math.max(
    1,
    Math.round(options.countdownSec ?? tournament.countdownSec ?? 15)
  );
  let joinAccumMs = 0;
  let nextJoinDelayMs = 900;
  let finished = false;
  let joinSeq = 1;

  const spawnMockParticipant = () => {
    const cfg = randomizeCharacter(rng);
    const handle = MOCK_HANDLES[Math.floor(rng() * MOCK_HANDLES.length)];
    return {
      id: `live_${Date.now()}_${joinSeq++}`,
      name: `${handle}_${Math.floor(10 + rng() * 89)}`,
      number: cfg.number,
      config: cfg,
      ready: true,
      isHost: false,
      isLocal: false,
      paidFee: true,
    };
  };

  return {
    getSecondsLeft() {
      return secondsLeft;
    },

    getPhaseColor() {
      return getCountdownPhase(secondsLeft);
    },

    /**
     * Advances countdown by 1 second (called from 1s lobby interval or test).
     * Returns { action: 'tick' | 'start' | 'cancel', secondsLeft, phase }.
     */
    tickSecond(currentCount) {
      if (finished) {
        return { action: 'done', secondsLeft, phase: getCountdownPhase(secondsLeft) };
      }
      secondsLeft = Math.max(0, secondsLeft - 1);
      const phase = getCountdownPhase(secondsLeft);

      if (secondsLeft <= 0) {
        finished = true;
        const minReq = tournament.minPlayers || 5;
        if (currentCount >= minReq) {
          return { action: 'start', secondsLeft: 0, phase };
        }
        return { action: 'cancel', secondsLeft: 0, phase };
      }

      return { action: 'tick', secondsLeft, phase };
    },

    /**
     * Advances mock-join timer in milliseconds; emits new participant every 1–2s
     * until reaching tournament.maxPlayers.
     */
    stepMockJoins(dtMs, currentCount, maxPlayers) {
      if (finished || currentCount >= maxPlayers) return null;
      joinAccumMs += dtMs;
      if (joinAccumMs < nextJoinDelayMs) return null;
      joinAccumMs = 0;
      nextJoinDelayMs = 1000 + Math.floor(rng() * 900);
      return spawnMockParticipant();
    },

    stop() {
      finished = true;
    },
  };
}
