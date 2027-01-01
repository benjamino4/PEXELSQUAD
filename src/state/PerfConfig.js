/**
 * PerfConfig.js — Low-end device detection & runtime performance profiles.
 * Supports AUTO (default), LITE (2GB RAM mobile / reduced effects), and HIGH.
 * Persists preference in localStorage under 'pixel_squid_perf_mode'.
 */

const STORAGE_KEY = 'pixel_squid_perf_mode';
const VALID_MODES = new Set(['AUTO', 'LITE', 'HIGH']);

function readStoredMode() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'AUTO';
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return VALID_MODES.has(raw) ? raw : 'AUTO';
  } catch {
    return 'AUTO';
  }
}

function writeStoredMode(mode) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

export function detectLowEndDevice(env = null) {
  const nav = env?.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
  const win = env?.window ?? (typeof window !== 'undefined' ? window : null);
  if (!nav) return false;

  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  if (mem !== null && mem <= 3) return true;

  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  if (cores !== null && cores <= 4) return true;

  try {
    if (win && typeof win.matchMedia === 'function') {
      if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return true;
      }
    }
  } catch {
    // Ignore matchMedia failures
  }

  return false;
}

const listeners = new Set();
let currentMode = readStoredMode();
let autoDetectedLowEnd = detectLowEndDevice();

function getEffectiveQuality(mode = currentMode, isLowEnd = autoDetectedLowEnd) {
  if (mode === 'LITE') return 'LITE';
  if (mode === 'HIGH') return 'HIGH';
  return isLowEnd ? 'LITE' : 'HIGH';
}

function applyPerfClass() {
  if (typeof document === 'undefined') return;
  const lite = getEffectiveQuality() === 'LITE';
  const appEl = document.getElementById('app');
  if (appEl) {
    appEl.classList.toggle('perf-lite', lite);
    appEl.dataset.perf = lite ? 'lite' : 'high';
  }
  if (document.body) {
    document.body.classList.toggle('perf-lite', lite);
  }
}

function notify() {
  const snapshot = {
    mode: currentMode,
    effective: getEffectiveQuality(),
    isLite: getEffectiveQuality() === 'LITE',
  };
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // Never break subscriber iteration
    }
  });
}

export const PerfConfig = {
  STORAGE_KEY,

  init() {
    currentMode = readStoredMode();
    autoDetectedLowEnd = detectLowEndDevice();
    applyPerfClass();
    return this.getEffectiveQuality();
  },

  getMode() {
    return currentMode;
  },

  setMode(mode) {
    const next = VALID_MODES.has(mode) ? mode : 'AUTO';
    currentMode = next;
    writeStoredMode(next);
    applyPerfClass();
    notify();
    return next;
  },

  cycleMode() {
    const order = ['AUTO', 'LITE', 'HIGH'];
    const idx = order.indexOf(currentMode);
    const next = order[(idx + 1) % order.length];
    return this.setMode(next);
  },

  getEffectiveQuality() {
    return getEffectiveQuality(currentMode, autoDetectedLowEnd);
  },

  isLiteMode() {
    return getEffectiveQuality(currentMode, autoDetectedLowEnd) === 'LITE';
  },

  getArenaQualityMode() {
    return this.isLiteMode() ? 'LOW' : 'HIGH';
  },

  getMaxVisibleRivals() {
    return this.isLiteMode() ? 15 : 999;
  },

  getMaxParticles() {
    return this.isLiteMode() ? 40 : 80;
  },

  getAiTickHz() {
    return this.isLiteMode() ? 20 : 60;
  },

  getClampedDpr(rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) {
    const dpr = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
    return this.isLiteMode() ? 1 : Math.min(dpr, 1.25);
  },

  getLabel() {
    if (currentMode === 'AUTO') {
      return `AUTO:${this.isLiteMode() ? 'LITE' : 'HIGH'}`;
    }
    return currentMode;
  },

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  // Exposed for deterministic testing
  _setAutoLowEndForTest(flag) {
    autoDetectedLowEnd = Boolean(flag);
    applyPerfClass();
  },
};
