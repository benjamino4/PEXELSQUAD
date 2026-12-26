/**
 * Storage.js — Safe localStorage persistence adapter for PIXEL SQUID.
 * Handles JSON serialization and falls back to an in-memory map in restricted
 * environments (e.g., private browsing or Node.js tests).
 */

const memoryFallback = new Map();

export const STORAGE_KEYS = {
  CHARACTER: 'pixel_character',
  CLICK_BALANCE: 'pixel_squid_click',
  UNLOCKED_SHOP: 'pixel_squid_unlocked',
  LAST_SPIN_DAY: 'pixel_squid_last_spin',
  STATS: 'pixel_squid_stats',
  WALLET: 'pixel_squid_wallet',
  NFT: 'pixel_squid_nft',
  TOURNAMENTS: 'pixel_squid_tournaments',
  TOURNAMENT_TEMPLATES: 'pixel_squid_tournament_templates',
  TOURNAMENT_LOCKS: 'pixel_squid_tournament_locks',
};

function getBackend() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage access falls back to memory map
  }
  return null;
}

export function getItem(key, fallback = null) {
  const store = getBackend();
  if (!store) {
    return memoryFallback.has(key) ? memoryFallback.get(key) : fallback;
  }
  try {
    const val = store.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function setItem(key, value) {
  const store = getBackend();
  if (!store) {
    memoryFallback.set(key, String(value));
    return true;
  }
  try {
    store.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

export function getJson(key, fallback = null) {
  const raw = getItem(key, null);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setJson(key, value) {
  try {
    return setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
}
