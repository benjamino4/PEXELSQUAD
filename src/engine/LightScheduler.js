/**
 * LightScheduler.js — Randomized, unpredictable Doll phase state machine
 * for Red Light / Green Light.
 *
 * Part 2 Rules (driven strictly by AdminTunables):
 *   - firstGreenMs = random between tunables.greenMinMs and tunables.greenMaxMs (NO fixed 5000 cheat)
 *   - On every state end, reroll next duration:
 *       GREEN:      random greenMinMs..greenMaxMs
 *       TRANSITION: random transitionMinMs..transitionMaxMs
 *       RED:        random redMinMs..redMaxMs
 *   - fakeTurn: with tunables.fakeTurnChance during GREEN, trigger a 0.15s visual Doll head twitch (no elimination)
 *   - doubleTurn: with tunables.doubleTurnChance, play two TRANSITIONs in a row before snapping
 *   - Emits { state: "GREEN" | "TRANSITION" | "RED", durationMs }
 */

export function createLightScheduler(options = {}) {
  const rng = options.rng || Math.random;
  const speedMultiplier = Math.max(0.5, options.speedMultiplier || 1.0);
  const greenMinMs = Math.max(400, Number(options.greenMinMs ?? 2800));
  const greenMaxMs = Math.max(greenMinMs, Number(options.greenMaxMs ?? 6500));
  const transitionMinMs = Math.max(80, Number(options.transitionMinMs ?? 200));
  const transitionMaxMs = Math.max(transitionMinMs, Number(options.transitionMaxMs ?? 600));
  const redMinMs = Math.max(400, Number(options.redMinMs ?? 1500));
  const redMaxMs = Math.max(redMinMs, Number(options.redMaxMs ?? 3500));
  const fakeTurnChance = Math.max(0, Math.min(1, Number(options.fakeTurnChance ?? 0.15)));
  const doubleTurnChance = Math.max(0, Math.min(1, Number(options.doubleTurnChance ?? 0.05)));

  const rollRange = (min, max) => Math.round(min + rng() * (max - min));

  const rollDurationMs = (phase) => {
    if (phase === 'GREEN') {
      const min = Math.max(400, Math.round(greenMinMs / speedMultiplier));
      const max = Math.max(min, Math.round(greenMaxMs / speedMultiplier));
      return rollRange(min, max);
    }
    if (phase === 'RED') {
      return rollRange(redMinMs, redMaxMs);
    }
    const minT = Math.max(80, Math.round(transitionMinMs / Math.min(1.25, speedMultiplier)));
    const maxT = Math.max(minT, Math.round(transitionMaxMs / Math.min(1.25, speedMultiplier)));
    return rollRange(minT, maxT);
  };

  let fakeTwitchRemainingMs = 0;
  let fakeTwitchChecked = false;
  let doubleTransitionPending = false;

  const scheduler = {
    state: 'GREEN',
    nextTarget: 'RED',
    durationMs: rollDurationMs('GREEN'),
    elapsedMs: 0,

    reset() {
      scheduler.state = 'GREEN';
      scheduler.nextTarget = 'RED';
      scheduler.durationMs = rollDurationMs('GREEN');
      scheduler.elapsedMs = 0;
      fakeTwitchRemainingMs = 0;
      fakeTwitchChecked = false;
      doubleTransitionPending = false;
      return { state: scheduler.state, durationMs: scheduler.durationMs };
    },

    isFakeTwitchActive() {
      return scheduler.state === 'GREEN' && fakeTwitchRemainingMs > 0;
    },

    step(dtMs, onEmit) {
      if (fakeTwitchRemainingMs > 0) {
        fakeTwitchRemainingMs = Math.max(0, fakeTwitchRemainingMs - dtMs);
      }

      scheduler.elapsedMs += dtMs;

      // Occasional 0.15s visual-only Doll head twitch during GREEN (no elimination)
      if (
        scheduler.state === 'GREEN' &&
        !fakeTwitchChecked &&
        fakeTurnChance > 0 &&
        scheduler.elapsedMs >= scheduler.durationMs * 0.45
      ) {
        fakeTwitchChecked = true;
        if (rng() < fakeTurnChance) {
          fakeTwitchRemainingMs = 150;
          if (onEmit) {
            onEmit({
              state: 'GREEN',
              durationMs: Math.max(0, scheduler.durationMs - scheduler.elapsedMs),
              isFakeTurn: true,
              twitchMs: 150,
            });
          }
        }
      }

      if (scheduler.elapsedMs < scheduler.durationMs) return null;

      scheduler.elapsedMs -= scheduler.durationMs;
      let isDoubleTurn = false;

      if (scheduler.state === 'GREEN') {
        scheduler.state = 'TRANSITION';
        scheduler.nextTarget = 'RED';
        fakeTwitchRemainingMs = 0;
        fakeTwitchChecked = false;
        doubleTransitionPending = doubleTurnChance > 0 && rng() < doubleTurnChance;
      } else if (scheduler.state === 'TRANSITION') {
        if (doubleTransitionPending) {
          // Two TRANSITIONs in a row before snapping to target
          doubleTransitionPending = false;
          scheduler.state = 'TRANSITION';
          isDoubleTurn = true;
        } else {
          scheduler.state = scheduler.nextTarget;
          if (scheduler.state === 'GREEN') {
            fakeTwitchChecked = false;
            fakeTwitchRemainingMs = 0;
          }
        }
      } else {
        scheduler.state = 'TRANSITION';
        scheduler.nextTarget = 'GREEN';
        doubleTransitionPending = doubleTurnChance > 0 && rng() < doubleTurnChance;
      }

      scheduler.durationMs = rollDurationMs(scheduler.state);
      const ev = {
        state: scheduler.state,
        durationMs: scheduler.durationMs,
        ...(isDoubleTurn ? { isDoubleTurn: true } : {}),
      };
      if (onEmit) onEmit(ev);
      return ev;
    },

    applyServerState(state, durationMs) {
      scheduler.state = state;
      scheduler.durationMs = Math.max(50, durationMs);
      scheduler.elapsedMs = 0;
      doubleTransitionPending = false;
      if (state === 'GREEN') {
        scheduler.nextTarget = 'RED';
        fakeTwitchChecked = false;
        fakeTwitchRemainingMs = 0;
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
