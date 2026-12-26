/**
 * bundles.js — Expanded Stars Shop bundles, daily rotating featured deals,
 * 25%-off daily rare/epic deal, Fri-Sun weekend legendary offer,
 * and one-time 24h Starter Offer for new players.
 */

import { ALL_ITEMS, getItemById } from './items.js';

export const BUNDLES = [
  {
    id: 'bundle_starter',
    name: 'Starter Pack',
    desc: '1 Rare Body + 1 Rare Trail + 1 Common Emote + 50 $CLICK',
    rarity: 'rare',
    itemIds: ['body_red', 'trail_cyan', 'emote_gg_basic'],
    bonusClick: 50,
    vouchers: 0,
    originalStars: 60,
    priceStars: 45,
    discountPct: 25,
    badge: 'STARTER',
    oneTime: true,
  },
  {
    id: 'bundle_winner',
    name: 'Winner Pack',
    desc: '2 Rare Victory Emotes + 2 Rare Taunt Emotes',
    rarity: 'epic',
    itemIds: ['emote_vic_gg_sign', 'emote_vic_spin', 'emote_taunt_laugh', 'emote_taunt_flex'],
    bonusClick: 0,
    vouchers: 0,
    originalStars: 120,
    priceStars: 90,
    discountPct: 25,
    badge: 'WINNER',
    oneTime: false,
  },
  {
    id: 'bundle_lobby_life',
    name: 'Lobby Life Pack',
    desc: '3 Waiting Emotes (Rare/Epic) + 2 Spectator Emotes',
    rarity: 'epic',
    itemIds: [
      'emote_wait_nervous',
      'emote_wait_look',
      'emote_wait_dance',
      'emote_spec_clap',
      'emote_spec_popcorn',
    ],
    bonusClick: 0,
    vouchers: 0,
    originalStars: 155,
    priceStars: 110,
    discountPct: 29,
    badge: 'LOBBY LIFE',
    oneTime: false,
  },
  {
    id: 'bundle_champion',
    name: 'Champion Pack',
    desc: 'Gold Suit + Champion △ + Gold Crown + Rainbow Trail + 1 Free Small Tourney Voucher (10⭐)',
    rarity: 'legendary',
    itemIds: ['suit_gold', 'mask_triangle', 'acc_crown', 'trail_rainbow'],
    bonusClick: 0,
    vouchers: 1,
    voucherValueStars: 10,
    originalStars: 310,
    priceStars: 350, // Matches brief; shows value breakdown with voucher
    displayOriginalStars: 460,
    discountPct: 24,
    badge: 'CHAMPION',
    oneTime: false,
  },
  {
    id: 'bundle_champ_number',
    name: 'Champion Number Pack',
    desc: '#456 Iconic Tag + Gold Plate + Crown Pose Victory Emote',
    rarity: 'legendary',
    itemIds: ['num_456', 'plate_gold', 'emote_vic_crown'],
    bonusClick: 0,
    vouchers: 0,
    originalStars: 240,
    priceStars: 160,
    discountPct: 33,
    badge: '#456 PACK',
    oneTime: false,
  },
];

export function getBundleById(id) {
  return BUNDLES.find((b) => b.id === id) || null;
}

export function getUtcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function getMsUntilNextUtcMidnight(date = new Date()) {
  const next = new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
    0, 0, 0, 0
  ));
  return Math.max(0, next.getTime() - date.getTime());
}

export function isWeekendUtc(date = new Date()) {
  const day = date.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
  return day === 5 || day === 6 || day === 0;
}

function hashDayKey(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Daily rotating rare/epic deal at 25% off (resets 00:00 UTC).
 */
export function getDailyDeal(date = new Date()) {
  const key = getUtcDayKey(date);
  const candidates = ALL_ITEMS.filter(
    (item) => (item.rarity === 'rare' || item.rarity === 'epic') && item.priceStars > 0 && !item.adminExclusive
  );
  const seed = hashDayKey(`deal_${key}`);
  const item = candidates[seed % candidates.length];
  const discountedStars = Math.max(1, Math.round(item.priceStars * 0.75));
  return {
    id: `daily_${key}`,
    dayKey: key,
    itemId: item.id,
    item,
    originalStars: item.priceStars,
    priceStars: discountedStars,
    discountPct: 25,
    label: 'DAILY DEAL',
  };
}

/**
 * Weekend offer: 1 legendary item at 20% off (Fri-Sun UTC).
 */
export function getWeekendOffer(date = new Date()) {
  if (!isWeekendUtc(date)) return null;
  const key = getUtcDayKey(date);
  const legendaries = ALL_ITEMS.filter(
    (item) => item.rarity === 'legendary' && item.priceStars > 0 && !item.adminExclusive
  );
  if (!legendaries.length) return null;
  const weekNum = Math.floor(date.getTime() / (7 * 86400000));
  const item = legendaries[weekNum % legendaries.length];
  const discountedStars = Math.max(1, Math.round(item.priceStars * 0.8));
  return {
    id: `weekend_${weekNum}`,
    dayKey: key,
    itemId: item.id,
    item,
    originalStars: item.priceStars,
    priceStars: discountedStars,
    discountPct: 20,
    label: 'WEEKEND OFFER',
  };
}

/**
 * Featured rotating selection: 1 bundle + 2 discounted items resetting daily UTC.
 */
export function getDailyFeatured(date = new Date()) {
  const key = getUtcDayKey(date);
  const seed = hashDayKey(`feat_${key}`);
  const bundlePool = BUNDLES.filter((b) => b.id !== 'bundle_starter');
  const featuredBundle = bundlePool[seed % bundlePool.length] || BUNDLES[0];

  const itemPool = ALL_ITEMS.filter(
    (item) => item.priceStars > 0 && !item.adminExclusive && item.rarity !== 'common'
  );
  const pick1 = itemPool[(seed + 3) % itemPool.length];
  let pick2 = itemPool[(seed + 7) % itemPool.length];
  if (pick2.id === pick1.id) {
    pick2 = itemPool[(seed + 8) % itemPool.length];
  }

  return {
    dayKey: key,
    bundle: featuredBundle,
    items: [pick1, pick2].filter(Boolean).map((item) => ({
      itemId: item.id,
      item,
      originalStars: item.priceStars,
      priceStars: Math.max(1, Math.round(item.priceStars * 0.8)),
      discountPct: 20,
    })),
  };
}

export function resolveBundleItems(bundle) {
  if (!bundle) return [];
  return bundle.itemIds.map((id) => getItemById(id)).filter(Boolean);
}
