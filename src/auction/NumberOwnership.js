/**
 * NumberOwnership.js — Permanent player number ownership registry keyed by number code
 * (e.g. '001', '456', '067', '000', '007', '777', '999', '123', etc.).
 * Tied to Telegram ID (or 'browser_player' in preview), with FOR SALE listing flag
 * and lookup helpers for Profile, Lobby, Leaderboard, and ShareCard badges.
 */

import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';

export function normalizeNumberCode(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(3, '0').slice(-3);
}

function loadRegistry() {
  const raw = getJson(STORAGE_KEYS.NUMBER_OWNERSHIP, null);
  return raw && typeof raw === 'object' ? raw : {};
}

function saveRegistry(reg) {
  setJson(STORAGE_KEYS.NUMBER_OWNERSHIP, reg);
}

export function getAllOwnershipRecords() {
  return loadRegistry();
}

export function getOwnerRecord(numberCode) {
  const code = normalizeNumberCode(numberCode);
  if (!code) return null;
  const reg = loadRegistry();
  return reg[code] || null;
}

export function getNumbersOwnedBy(ownerId) {
  if (!ownerId) return [];
  const reg = loadRegistry();
  return Object.values(reg)
    .filter((rec) => rec.ownerId === String(ownerId))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function assignOwner({
  numberCode,
  ownerId,
  ownerName = 'Player',
  tier = 'legendary',
  paidStars = 0,
  auctionId = null,
  source = 'auction',
}) {
  const code = normalizeNumberCode(numberCode);
  if (!code) return { ok: false, reason: 'invalid_code' };
  const reg = loadRegistry();
  const prev = reg[code] || null;
  const record = {
    code,
    ownerId: String(ownerId || 'browser_player'),
    ownerName: String(ownerName || 'Player'),
    tier,
    paidStars: Math.max(0, Math.floor(Number(paidStars) || 0)),
    auctionId,
    source,
    forSale: false,
    askingStars: null,
    acquiredAt: Date.now(),
    previousOwnerId: prev ? prev.ownerId : null,
  };
  reg[code] = record;
  saveRegistry(reg);
  return { ok: true, record };
}

export function setForSale(numberCode, forSale, askingStars = null, requesterId = null) {
  const code = normalizeNumberCode(numberCode);
  const reg = loadRegistry();
  const rec = reg[code];
  if (!rec) return { ok: false, reason: 'not_owned' };
  if (requesterId && rec.ownerId !== String(requesterId)) {
    return { ok: false, reason: 'not_owner' };
  }
  rec.forSale = Boolean(forSale);
  rec.askingStars = rec.forSale && askingStars != null ? Math.max(1, Math.floor(Number(askingStars) || 0)) : null;
  rec.updatedAt = Date.now();
  reg[code] = rec;
  saveRegistry(reg);
  return { ok: true, record: rec };
}

export function getOwnedBadgeInfo(ownerId) {
  const owned = getNumbersOwnedBy(ownerId);
  if (!owned.length) return null;
  // Pick highest-value or iconic primary number for badge display
  const priority = ['001', '456', '067', '000', '007', '777', '999'];
  owned.sort((a, b) => {
    const ai = priority.indexOf(a.code);
    const bi = priority.indexOf(b.code);
    if (ai >= 0 || bi >= 0) {
      if (ai < 0) return 1;
      if (bi < 0) return -1;
      return ai - bi;
    }
    return (b.paidStars || 0) - (a.paidStars || 0);
  });
  const top = owned[0];
  return {
    code: top.code,
    tier: top.tier,
    totalOwned: owned.length,
    forSale: top.forSale,
    badgeText: `#${top.code}`,
  };
}

export const NumberOwnership = {
  normalizeNumberCode,
  getAllOwnershipRecords,
  getOwnerRecord,
  getNumbersOwnedBy,
  assignOwner,
  setForSale,
  getOwnedBadgeInfo,
};
