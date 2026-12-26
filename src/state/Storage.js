/**
 * Storage.js — Safe localStorage persistence adapter for PIXEL SQUID.
 * Handles JSON serialization and falls back to an in-memory map in restricted
 * environments (e.g., private browsing or Node.js tests).
 */

const memoryFallback = new Map();

export const STORAGE_KEYS = {
  CHARACTER: 'pixel_character',
  CLICK_BALANCE: 'pixel_squid_click',
  ADMIN_MODE: 'pixel_squid_admin',
  UNLOCKED_SHOP: 'pixel_squid_unlocked',
  LAST_SPIN_DAY: 'pixel_squid_last_spin',
  STATS: 'pixel_squid_stats',
  WALLET: 'pixel_squid_wallet',
  NFT: 'pixel_squid_nft',
  TOURNAMENTS: 'pixel_squid_tournaments_v2',
  TOURNAMENT_TEMPLATES: 'pixel_squid_tournament_templates',
  TOURNAMENT_LOCKS: 'pixel_squid_tournament_locks',
  STARS_PAYMENTS: 'pixel_squid_stars_payments',
  PENDING_PAYOUTS: 'pixel_squid_pending_payouts',
  GIFTS_RECEIVED: 'pixel_squid_gifts_received',
  GIFT_INBOX: 'pixel_gift_inbox',
  REFUND_OUTBOX: 'pixel_refund_outbox',
  ECONOMY_LEDGER: 'pixel_economy_ledger',
  BOT_STARS_BALANCE: 'pixel_squid_bot_stars',
  INVENTORY: 'pixel_inventory',
  LOADOUTS: 'pixel_loadouts',
  SHOP_STATE: 'pixel_shop_state',
  TRANSACTIONS: 'pixel_vault_transactions',
  SETTINGS: 'pixel_squid_settings',
  SENT_GIFTS: 'pixel_sent_gifts',
  MOCK_INBOX: 'pixel_mock_inbox',
  ADMIN_SETTINGS: 'admin_settings',
  AUCTIONS: 'pixel_auctions_v1',
  NUMBER_OWNERSHIP: 'pixel_number_ownership',
  ADMIN_AUDIT: 'pixel_admin_audit',
  ADMIN_BUCKETS: 'pixel_admin_buckets',
  FEATURE_FLAGS: 'pixel_feature_flags',
  ADMIN_WITHDRAWALS: 'pixel_admin_withdrawals',
  FIRST_TIMER_COUNT: 'pixel_first_timer_tournaments',
  SUPPORT_TICKETS: 'pixel_support_tickets',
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
