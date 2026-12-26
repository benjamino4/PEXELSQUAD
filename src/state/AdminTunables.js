/**
 * AdminTunables.js — Client stub for admin gameplay tunables persisted in
 * localStorage under "admin_settings". Changes apply next round.
 * Server-authoritative replacement hooks cleanly into window.ServerBridge.
 */

import { DEFAULT_TUNABLES, sanitizeTunableValue, TUNABLE_KEYS } from '../config/tunables.js';
import { getJson, setJson, STORAGE_KEYS } from './Storage.js';

const STORAGE_KEY = STORAGE_KEYS.ADMIN_SETTINGS || 'admin_settings';
const listeners = new Set();

function loadMerged() {
  const saved = getJson(STORAGE_KEY, null);
  const merged = { ...DEFAULT_TUNABLES };
  if (saved && typeof saved === 'object') {
    for (const key of TUNABLE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(saved, key)) {
        merged[key] = sanitizeTunableValue(key, saved[key]);
      }
    }
  }
  return merged;
}

function notify(next) {
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      // Ignore listener errors
    }
  }
}

export function getTunables() {
  return loadMerged();
}

export function setTunable(key, val) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_TUNABLES, key)) {
    return loadMerged();
  }
  const current = loadMerged();
  current[key] = sanitizeTunableValue(key, val);
  setJson(STORAGE_KEY, current);
  notify(current);
  return current;
}

export function resetTunables() {
  const fresh = { ...DEFAULT_TUNABLES };
  setJson(STORAGE_KEY, fresh);
  notify(fresh);
  return fresh;
}

export function subscribeTunables(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const AdminTunables = {
  getTunables,
  setTunable,
  resetTunables,
  subscribeTunables,
};
