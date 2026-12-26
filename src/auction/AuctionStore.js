/**
 * AuctionStore.js — Persistent store & curated seed catalog for permanent number auctions.
 * Includes Iconic (001, 456, 067), Legendary (000, 007, 777, 999),
 * Lucky (123, 321, 888, 111, 222), and Mid-tier (042, 099, 369) lots.
 * Default duration: 72 hours.
 */

import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';

export const AUCTION_DURATION_MS = 72 * 60 * 60 * 1000;
export const REAUCTION_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

function makeSeedAuctions(now = Date.now()) {
  const mk = (
    code,
    tier,
    minBidStars,
    { status = 'LIVE', startsOffsetMs = -3600_000, endsOffsetMs = AUCTION_DURATION_MS - 3600_000, houseSeedBid = false, note = '' } = {}
  ) => ({
    id: `auc_${code}`,
    code,
    tier,
    title: `NUMBER #${code}`,
    note,
    minBidStars,
    buyNowStars: Math.round(minBidStars * 1.6),
    currentBidStars: houseSeedBid ? minBidStars : 0,
    highestBidderId: houseSeedBid ? 'house_seed' : null,
    highestBidderName: houseSeedBid ? 'Vault Reserve' : null,
    highestChargeId: houseSeedBid ? `seed_${code}` : null,
    bidHistory: houseSeedBid
      ? [
          {
            bidderId: 'house_seed',
            bidderName: 'Vault Reserve',
            amountStars: minBidStars,
            chargeId: `seed_${code}`,
            isHouseSeed: true,
            ts: now - 1800_000,
          },
        ]
      : [],
    watchers: [],
    status, // LIVE | UPCOMING | ENDED | CANCELLED
    startsAt: now + startsOffsetMs,
    endsAt: now + endsOffsetMs,
    extended: false,
    extensionCount: 0,
    settledAt: null,
    winnerId: null,
    winnerName: null,
    reauctionAt: null,
    forSale: false,
    createdAt: now - 3600_000,
  });

  return [
    // Iconic tier
    mk('001', 'iconic', 5000, { houseSeedBid: true, note: 'The very first permanent player number.' }),
    mk('456', 'iconic', 3000, { houseSeedBid: true, note: 'Signature survivor number.' }),
    mk('067', 'iconic', 2000, { houseSeedBid: false, note: 'Iconic finalist plate.' }),
    // Legendary tier
    mk('000', 'legendary', 1800, { endsOffsetMs: 45_000, note: 'Closing soon! Zero origin number.' }),
    mk('007', 'legendary', 1500, { note: 'Secret agent classic.' }),
    mk('777', 'legendary', 1600, { houseSeedBid: true, note: 'Triple seven jackpot.' }),
    mk('999', 'legendary', 1400, { note: 'Maximum three-digit crest.' }),
    // Lucky tier
    mk('123', 'lucky', 900, { note: 'Ascending lucky run.' }),
    mk('321', 'lucky', 850, { status: 'UPCOMING', startsOffsetMs: 6 * 3600_000, endsOffsetMs: 78 * 3600_000, note: 'Countdown trio.' }),
    mk('888', 'lucky', 1100, { note: 'Triple fortune.' }),
    mk('111', 'lucky', 800, { note: 'Triple pillar.' }),
    mk('222', 'lucky', 800, { status: 'UPCOMING', startsOffsetMs: 12 * 3600_000, endsOffsetMs: 84 * 3600_000, note: 'Twin triple.' }),
    // Mid-tier 500–1000
    mk('042', 'mid', 500, { note: 'Cult classic answer.' }),
    mk('099', 'mid', 650, { note: 'Edge of triple digits.' }),
    mk('369', 'mid', 750, { status: 'UPCOMING', startsOffsetMs: 18 * 3600_000, endsOffsetMs: 90 * 3600_000, note: 'Harmonic trio.' }),
  ];
}

export function loadAuctions() {
  const existing = getJson(STORAGE_KEYS.AUCTIONS, null);
  if (Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  const seeded = makeSeedAuctions();
  setJson(STORAGE_KEYS.AUCTIONS, seeded);
  return seeded;
}

export function saveAuctions(list) {
  setJson(STORAGE_KEYS.AUCTIONS, list);
  return list;
}

export function getAuctionById(id) {
  return loadAuctions().find((a) => a.id === id) || null;
}

export function getAuctionByCode(code) {
  const clean = String(code || '').padStart(3, '0').slice(-3);
  return loadAuctions().find((a) => a.code === clean) || null;
}

export function upsertAuction(auction) {
  const list = loadAuctions();
  const idx = list.findIndex((a) => a.id === auction.id);
  if (idx >= 0) {
    list[idx] = auction;
  } else {
    list.unshift(auction);
  }
  saveAuctions(list);
  return auction;
}

export function resetAuctions(seed = null) {
  const list = Array.isArray(seed) ? seed : makeSeedAuctions();
  saveAuctions(list);
  return list;
}

export const AuctionStore = {
  AUCTION_DURATION_MS,
  REAUCTION_DELAY_MS,
  loadAuctions,
  saveAuctions,
  getAuctionById,
  getAuctionByCode,
  upsertAuction,
  resetAuctions,
};
