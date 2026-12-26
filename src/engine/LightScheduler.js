/**
 * LightScheduler.js — Randomized Doll phase state machine for Red Light / Green Light.
 *   - First GREEN: 5000ms (orientation grace, scaled for faster rounds)
 *   - Subsequent GREEN: random 3000–6000ms (scaled)
 *   - TRANSITION: random 250–550ms (scaled)
 *   - RED: random 1800–3200ms
 * Rolls the next duration strictly when the current phase ends.
 */

export function createLightScheduler(options = {}) {
  const rng = options.rng || Math.random;
  const speedMultiplier = Math.max(0.5, options.speedMultiplier || 1.0);

  const rollDurationMs = (phase, isFirstGreen) => {
    if (phase === 'GREEN') {
      if (isFirstGreen) {
        return Math.round(5000 / Math.max(1, speedMultiplier * 0.85));
      }
      const min = Math.round(3000 / speedMultiplier);
      const max = Math.round(6000 / speedMultiplier);
      return Math.round(min + rng() * (max - min));
    }
    if (phase === 'RED') {
      return Math.round(1800 + rng() * (3200 - 1800));
    }
    const minT = Math.round(250 / Math.min(1.25, speedMultiplier));
    const maxT = Math.round(550 / Math.min(1.25, speedMultiplier));
    return Math.round(minT + rng() * (maxT - minT));
  };

  const scheduler = {
    state: 'GREEN',
    nextTarget: 'RED',
    durationMs: rollDurationMs('GREEN', true),
    elapsedMs: 0,
    isFirstGreen: true,

    reset() {
      scheduler.state = 'GREEN';
      scheduler.nextTarget = 'RED';
      scheduler.isFirstGreen = true;
      scheduler.durationMs = rollDurationMs('GREEN', true);
      scheduler.elapsedMs = 0;
      return { state: scheduler.state, durationMs: scheduler.durationMs };
    },

    step(dtMs, onEmit) {
      scheduler.elapsedMs += dtMs;
      if (scheduler.elapsedMs < scheduler.durationMs) return null;

      scheduler.elapsedMs -= scheduler.durationMs;
      if (scheduler.state === 'GREEN') {
        scheduler.isFirstGreen = false;
        scheduler.state = 'TRANSITION';
        scheduler.nextTarget = 'RED';
      } else if (scheduler.state === 'TRANSITION') {
        scheduler.state = scheduler.nextTarget;
      } else {
        scheduler.state = 'TRANSITION';
        scheduler.nextTarget = 'GREEN';
      }

      scheduler.durationMs = rollDurationMs(scheduler.state, scheduler.isFirstGreen);
      const ev = { state: scheduler.state, durationMs: scheduler.durationMs };
      if (onEmit) onEmit(ev);
      return ev;
    },

    applyServerState(state, durationMs) {
      scheduler.state = state;
      scheduler.durationMs = Math.max(50, durationMs);
      scheduler.elapsedMs = 0;
      if (state === 'GREEN') {
        scheduler.nextTarget = 'RED';
        scheduler.isFirstGreen = false;
      } else if (state === 'RED') {
        scheduler.nextTarget = 'GREEN';
      }
      return { state: scheduler.state, durationMs: scheduler.durationMs };
    },

    getPhaseLower() {
      if (scheduler.state === 'GREEN') return 'green';
      if (scheduler.state === 'TRANSITION') return 'transition';
      return 'red';
    },
  };

  return scheduler;
}
