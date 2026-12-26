/**
 * ShopState.js — Manages expanded Stars Shop deals, one-time 24h Starter Offer,
 * item purchases, bundles, and Gift-From-Store (+20% Stars surcharge).
 *
 * HARD RULE: NO stored Stars balance. Purchases record verified direct XTR charge IDs
 * and log into both Vault (Inventory.logTransaction) and Economy.recordTransaction.
 */

import {
  getBundleById,
  getDailyDeal,
  getDailyFeatured,
  getWeekendOffer,
} from '../data/bundles.js';
import {
  getGiftPriceStars,
  getItemById,
  GIFT_SURCHARGE_PCT,
} from '../data/items.js';
import { Economy } from './Economy.js';
import { Inventory } from './Inventory.js';
import { getJson, setJson, STORAGE_KEYS } from './Storage.js';

const STARTER_OFFER_MS = 24 * 60 * 60 * 1000; // 24 hours

function loadShopState() {
  const raw = getJson(STORAGE_KEYS.SHOP_STATE, null);
  if (raw && typeof raw === 'object') {
    return {
      starterFirstSeenAt: raw.starterFirstSeenAt || Date.now(),
      starterPurchased: Boolean(raw.starterPurchased),
      starterDismissedAt: raw.starterDismissedAt || 0,
      purchasedBundles: Array.isArray(raw.purchasedBundles) ? raw.purchasedBundles : [],
    };
  }
  const fresh = {
    starterFirstSeenAt: Date.now(),
    starterPurchased: false,
    starterDismissedAt: 0,
    purchasedBundles: [],
  };
  setJson(STORAGE_KEYS.SHOP_STATE, fresh);
  return fresh;
}

function saveShopState(st) {
  setJson(STORAGE_KEYS.SHOP_STATE, st);
  return st;
}

export const MOCK_FRIENDS = [
  { handle: '@PixelViper', name: 'PixelViper' },
  { handle: '@NeonKoi', name: 'NeonKoi' },
  { handle: '@PinkOps', name: 'PinkOps' },
  { handle: '@GoldDash', name: 'GoldDash' },
  { handle: '@ZeroLag', name: 'ZeroLag' },
];

export const ShopState = {
  getState() {
    return loadShopState();
  },

  getFeatured(date = new Date()) {
    return getDailyFeatured(date);
  },

  getDailyDeal(date = new Date()) {
    return getDailyDeal(date);
  },

  getWeekendOffer(date = new Date()) {
    return getWeekendOffer(date);
  },

  getStarterOfferStatus(now = Date.now()) {
    const st = loadShopState();
    const bundle = getBundleById('bundle_starter');
    const expiresAt = st.starterFirstSeenAt + STARTER_OFFER_MS;
    const remainingMs = Math.max(0, expiresAt - now);
    const active = !st.starterPurchased && remainingMs > 0;
    const shouldShowPopup = active && now - (st.starterDismissedAt || 0) > 4 * 60 * 60 * 1000;
    return {
      bundle,
      active,
      purchased: st.starterPurchased,
      expiresAt,
      remainingMs,
      shouldShowPopup,
    };
  },

  dismissStarterPopup(now = Date.now()) {
    const st = loadShopState();
    st.starterDismissedAt = now;
    saveShopState(st);
  },

  /**
   * Grants an item after direct Telegram Stars (XTR) invoice verification.
   * Never deducts from a stored Stars balance.
   */
  buyItemWithStars(itemId, priceOverride = null, chargeId = null) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, reason: 'missing' };

    const priceStars =
      priceOverride !== null && Number.isFinite(Number(priceOverride))
        ? Math.max(0, Math.floor(Number(priceOverride)))
        : Math.max(0, Math.floor(Number(item.priceStars) || 0));

    if (priceStars > 0) {
      const desc = `Bought ${item.name}${chargeId ? ` (${chargeId})` : ''}`;
      Inventory.logTransaction({
        type: 'shop',
        currency: 'stars',
        amount: -priceStars,
        desc,
      });
    }

    const grant = Inventory.grantItem(itemId, { source: 'shop', allowDuplicate: true });
    return {
      ok: true,
      item,
      priceStars,
      chargeId: chargeId || null,
      isDuplicate: grant.isDuplicate,
      duplicateCount: grant.duplicateCount,
      completedSets: grant.completedSets || [],
    };
  },

  /**
   * Grants a bundle after direct Telegram Stars (XTR) invoice verification.
   */
  buyBundleWithStars(bundleId, chargeId = null) {
    const bundle = getBundleById(bundleId);
    if (!bundle) return { ok: false, reason: 'missing' };

    const st = loadShopState();
    if (bundle.oneTime && st.starterPurchased) {
      return { ok: false, reason: 'already_purchased', bundle };
    }

    Inventory.logTransaction({
      type: 'shop',
      currency: 'stars',
      amount: -bundle.priceStars,
      desc: `Bought ${bundle.name}${chargeId ? ` (${chargeId})` : ''}`,
    });

    const grantedItems = [];
    const duplicates = [];
    const completedSets = [];

    for (const itemId of bundle.itemIds) {
      const g = Inventory.grantItem(itemId, {
        source: bundle.id,
        allowDuplicate: true,
        autoCheckSets: false,
      });
      if (g.ok) {
        grantedItems.push(g.item);
        if (g.isDuplicate) duplicates.push(g.item);
      }
    }

    const newlyCompleted = Inventory.checkAndAwardCompletedSets();
    completedSets.push(...newlyCompleted);

    if (bundle.bonusClick > 0) {
      Economy.addClick(bundle.bonusClick, `${bundle.name} bonus`, 'bundle_bonus');
      Inventory.logTransaction({
        type: 'bundle_bonus',
        currency: 'click',
        amount: bundle.bonusClick,
        desc: `${bundle.name} bonus`,
      });
    }

    if (bundle.vouchers > 0) {
      Inventory.addVouchers(bundle.vouchers);
    }

    if (bundle.oneTime) {
      st.starterPurchased = true;
    }
    st.purchasedBundles.push({ id: bundle.id, at: Date.now(), chargeId: chargeId || null });
    saveShopState(st);

    return {
      ok: true,
      bundle,
      chargeId: chargeId || null,
      grantedItems,
      duplicates,
      bonusClick: bundle.bonusClick || 0,
      vouchersAdded: bundle.vouchers || 0,
      completedSets,
    };
  },

  /**
   * Gift-From-Store rule: base item price + 20% surcharge in Stars via direct XTR invoice.
   * Adds item to receiver mock inbox and logs sender Vault transaction.
   */
  giftItemToFriend(itemId, recipientRaw = '@friend', chargeId = null) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    if (!item.giftable || item.priceStars <= 0) {
      return { ok: false, reason: 'not_giftable', item };
    }

    const cleanHandle = String(recipientRaw || '').trim();
    if (!cleanHandle) {
      return { ok: false, reason: 'missing_recipient' };
    }
    const handle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;

    const basePrice = Math.floor(Number(item.priceStars) || 0);
    const totalStars = getGiftPriceStars(basePrice, GIFT_SURCHARGE_PCT);
    const surchargeStars = totalStars - basePrice;

    const giftRecord = {
      id: `sg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      chargeId: chargeId || null,
      itemId: item.id,
      itemName: item.name,
      rarity: item.rarity,
      toHandle: handle,
      basePrice,
      surchargeStars,
      surchargePct: GIFT_SURCHARGE_PCT,
      totalStars,
      mode: 'mock',
      sentAt: Date.now(),
    };

    const sent = getJson(STORAGE_KEYS.SENT_GIFTS, []);
    sent.unshift(giftRecord);
    setJson(STORAGE_KEYS.SENT_GIFTS, sent.slice(0, 50));

    const inbox = getJson(STORAGE_KEYS.MOCK_INBOX, []);
    inbox.unshift({ ...giftRecord, status: 'delivered_mock' });
    setJson(STORAGE_KEYS.MOCK_INBOX, inbox.slice(0, 50));

    Economy.addGiftInboxEntry({
      ...giftRecord,
      direction: 'sent',
      status: 'delivered_mock',
    });

    Inventory.logTransaction({
      type: 'gift_purchase',
      currency: 'stars',
      amount: -totalStars,
      desc: `Gifted ${item.name} to ${handle}`,
    });

    return {
      ok: true,
      gift: giftRecord,
      item,
      handle,
      basePrice,
      surchargeStars,
      totalStars,
      chargeId: chargeId || null,
    };
  },

  getSentGifts() {
    const list = getJson(STORAGE_KEYS.SENT_GIFTS, []);
    return Array.isArray(list) ? list : [];
  },

  getMockInbox() {
    const list = getJson(STORAGE_KEYS.MOCK_INBOX, []);
    return Array.isArray(list) ? list : [];
  },
};
