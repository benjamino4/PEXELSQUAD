/**
 * ClientSimulator.js — Anti-cheat input buffering (20Hz), velocity/teleport
 * clamping (clampSpeed), RED light true-position movement verification
 * (validateRedLight), and future server-authoritative window.ServerBridge hooks.
 */

import {
  INPUT_SAMPLE_INTERVAL,
  MAX_SPEED,
  RED_GRACE_MS,
  RED_MOVE_THRESHOLD_PX,
  SPEED_TOLERANCE,
  TELEPORT_GUARD_PX,
} from '../config/constants.js';

export function createInputBuffer(maxPackets = 120) {
  const buf = {
    packets: [],
    seq: 0,
    accumSec: 0,

    recordIfDue(dt, dx, dy, freeze, timestamp = Date.now(), onSend) {
      buf.accumSec += dt;
      if (buf.accumSec < INPUT_SAMPLE_INTERVAL) return null;
      buf.accumSec -= INPUT_SAMPLE_INTERVAL;
      if (buf.accumSec > INPUT_SAMPLE_INTERVAL) buf.accumSec = 0;

      buf.seq += 1;
      const pkt = {
        seq: buf.seq,
        dx: Number(dx.toFixed(3)),
        dy: Number(dy.toFixed(3)),
        freeze: Boolean(freeze),
        timestamp,
      };
      if (buf.packets.length >= maxPackets) buf.packets.shift();
      buf.packets.push(pkt);
      if (onSend) onSend(pkt);
      return pkt;
    },

    clear() {
      buf.packets.length = 0;
      buf.accumSec = 0;
    },
  };
  return buf;
}

export function clampSpeed(
  prevPos,
  newPos,
  dt,
  maxSpeed = MAX_SPEED,
  cheatFlags = null
) {
  const dist = Math.hypot(newPos.x - prevPos.x, newPos.y - prevPos.y);

  // Reject impossible teleport > 25px within <= 55ms window
  if (dt <= 0.055 && dist > TELEPORT_GUARD_PX) {
    if (cheatFlags) {
      cheatFlags.teleport += 1;
      cheatFlags.speedHack += 1;
    }
    return { x: prevPos.x, y: prevPos.y, accepted: false, reason: 'teleport' };
  }

  // Reject velocity exceeding MAX_SPEED * 1.15
  if (dt > 0 && dist / dt > maxSpeed * SPEED_TOLERANCE) {
    if (cheatFlags) {
      cheatFlags.speedHack += 1;
    }
    return { x: prevPos.x, y: prevPos.y, accepted: false, reason: 'speedHack' };
  }

  return { x: newPos.x, y: newPos.y, accepted: true, reason: 'ok' };
}

export function validateRedLight(prevPos, newPos, state, graceMs) {
  const isRed = state === 'RED' || state === 'red';
  if (!isRed || graceMs < RED_GRACE_MS) {
    return 'alive';
  }
  const dist = Math.hypot(newPos.x - prevPos.x, newPos.y - prevPos.y);
  return dist > RED_MOVE_THRESHOLD_PX ? 'dead' : 'alive';
}

export function createClientSimulator(defaultMaxSpeed = MAX_SPEED) {
  const sim = {
    cheatFlags: { speedHack: 0, teleport: 0, redMove: 0 },
    redAnchorPos: null,

    clampSpeed(prevPos, newPos, dt, maxSpeed = defaultMaxSpeed) {
      return clampSpeed(prevPos, newPos, dt, maxSpeed, sim.cheatFlags);
    },

    resetRedValidation() {
      sim.redAnchorPos = null;
    },

    totalFlags() {
      return sim.cheatFlags.speedHack + sim.cheatFlags.redMove;
    },
  };
  return sim;
}

export function ensureServerBridge(handlers = {}) {
  if (typeof window === 'undefined') return null;
  if (!window.ServerBridge) {
    window.ServerBridge = {
      sendInput(_inputPacket) {},
      onSnapshot(_snapshot) {},
      onElimination(_data) {},
      isAuthoritative: false,
    };
  }
  if (typeof handlers.onSnapshot === 'function') {
    window.ServerBridge.onSnapshot = handlers.onSnapshot;
  }
  if (typeof handlers.onElimination === 'function') {
    window.ServerBridge.onElimination = handlers.onElimination;
  }
  return window.ServerBridge;
}
