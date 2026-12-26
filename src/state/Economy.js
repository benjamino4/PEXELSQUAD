/**
 * Economy.js — Part 2 hard currency rules:
 *   - NO stored Stars balance. NEVER create an in-game Stars wallet/ledger.
 *   - Telegram Stars (XTR) are charged DIRECTLY per action via TelegramStars openInvoice(XTR).
 *   - $CLICK is the ONLY in-game currency: earned/admin-only, NEVER buys shop items.
 *   - $CLICK earned sources (Part 2): dismantle duplicates, set completion (+30), daily spin (+20 once/day).
 *   - Transaction history [{ type, currency, amount, desc, ts }], gift inbox placeholder, refund queue placeholder.
 */

import {
  DAILY_SPIN_REWARD,
  ENTRY_FEE_CLICK,
  STARTING_CLICK,
} from '../config/constants.js';
import { SHOP_ITEMS } from '../config/palette.js';
import { getItem, getJson, setItem, setJson, STORAGE_KEYS } from './Storage.js';

function getTodayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export const Economy = {
  // ===== ADMIN MODE ($CLICK visibility & official tournaments) =====
  isAdmin() {
    if (typeof window !== 'undefined') {
      try {
        const qs = new URLSearchParams(window.location.search);
        if (qs.get('admin') === '1') {
          setItem(STORAGE_KEYS.ADMIN_MODE, '1');
          return true;
        }
        if (qs.get('admin') === '0') {
          setItem(STORAGE_KEYS.ADMIN_MODE, '0');
          return false;
        }
      } catch {
        // Ignore URL parsing issues
      }
    }
    return getItem(STORAGE_KEYS.ADMIN_MODE, '0') === '1';
  },

  setAdmin(enabled) {
    const flag = Boolean(enabled);
    setItem(STORAGE_KEYS.ADMIN_MODE, flag ? '1' : '0');
    return flag;
  },

  // ===== TRANSACTION LEDGER [{type, currency, amount, desc, ts}] =====
  getTransactions() {
    const list = getJson(STORAGE_KEYS.ECONOMY_LEDGER, []);
    return Array.isArray(list) ? list : [];
  },

  recordTransaction({ type = 'info', currency = 'CLICK', amount = 0, desc = '', ts = Date.now() }) {
    const list = this.getTransactions();
    const entry = {
      type,
      currency: String(currency).toUpperCase(),
      amount: Math.floor(Number(amount) || 0),
      desc: String(desc || ''),
      ts,
    };
    list.unshift(entry);
    setJson(STORAGE_KEYS.ECONOMY_LEDGER, list.slice(0, 120));
    return entry;
  },

  // ===== GIFT INBOX & REFUND QUEUE PLACEHOLDERS =====
  getGiftInbox() {
    const list = getJson(STORAGE_KEYS.GIFT_INBOX, []);
    return Array.isArray(list) ? list : [];
  },

  addGiftInboxEntry(entry) {
    const list = this.getGiftInbox();
    const rec = {
      id: entry?.id || `gbox_${Date.now().toString(36)}`,
      ...entry,
      ts: entry?.ts || Date.now(),
    };
    list.unshift(rec);
    setJson(STORAGE_KEYS.GIFT_INBOX, list.slice(0, 60));
    return rec;
  },

  getRefundQueue() {
    const list = getJson(STORAGE_KEYS.REFUND_OUTBOX, []);
    return Array.isArray(list) ? list : [];
  },

  queueRefund(entry) {
    const list = this.getRefundQueue();
    const rec = {
      id: entry?.id || `rfd_${Date.now().toString(36)}`,
      status: entry?.status || 'queued',
      partialAllowed: false,
      ...entry,
      ts: entry?.ts || Date.now(),
    };
    list.unshift(rec);
    setJson(STORAGE_KEYS.REFUND_OUTBOX, list.slice(0, 60));
    return rec;
  },

  // ===== $CLICK (ONLY IN-GAME CURRENCY — EARNED / ADMIN-ONLY) =====
  getBalance() {
    const raw = getItem(STORAGE_KEYS.CLICK_BALANCE, null);
    if (raw === null) {
      setItem(STORAGE_KEYS.CLICK_BALANCE, String(STARTING_CLICK));
      return STARTING_CLICK;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : STARTING_CLICK;
  },

  setBalance(amount) {
    const safe = Math.max(0, Math.floor(Number(amount) || 0));
    setItem(STORAGE_KEYS.CLICK_BALANCE, String(safe));
    return safe;
  },

  addClick(amount, desc = '$CLICK earned', type = 'earned') {
    const delta = Math.max(0, Math.floor(Number(amount) || 0));
    const next = this.setBalance(this.getBalance() + delta);
    if (delta > 0) {
      this.recordTransaction({ type, currency: 'CLICK', amount: delta, desc });
    }
    return next;
  },

  canAfford(amount) {
    return this.getBalance() >= amount;
  },

  deductEntryFee(fee = ENTRY_FEE_CLICK) {
    const bal = this.getBalance();
    if (bal < fee) {
      return { ok: false, balance: bal };
    }
    const next = this.setBalance(bal - fee);
    if (fee > 0) {
      this.recordTransaction({ type: 'entry_fee', currency: 'CLICK', amount: -fee, desc: 'Admin entry fee' });
    }
    return { ok: true, balance: next };
  },

  computeSurvivorShare(totalPool, survivorCount) {
    const safeSurvivors = Math.max(1, Math.floor(survivorCount));
    return Math.max(1, Math.floor(totalPool / safeSurvivors));
  },

  // ===== DAILY SPIN (+20 $CLICK earned path, once/day — NEVER Stars) =====
  canSpinDaily(date = new Date()) {
    const last = getItem(STORAGE_KEYS.LAST_SPIN_DAY, '');
    return last !== getTodayKey(date);
  },

  claimDailySpin(date = new Date()) {
    if (!this.canSpinDaily(date)) {
      return {
        ok: false,
        reward: 0,
        currency: 'CLICK',
        balance: this.getBalance(),
      };
    }
    setItem(STORAGE_KEYS.LAST_SPIN_DAY, getTodayKey(date));
    const clickBalance = this.addClick(DAILY_SPIN_REWARD, 'Daily Spin reward', 'daily_spin');
    return {
      ok: true,
      reward: DAILY_SPIN_REWARD,
      currency: 'CLICK',
      balance: clickBalance,
    };
  },

  // ===== SHOP COSMETIC UNLOCKS (STARS INVOICE ONLY — NEVER $CLICK) =====
  getUnlockedIds() {
    const saved = getJson(STORAGE_KEYS.UNLOCKED_SHOP, []);
    return Array.isArray(saved) ? saved : [];
  },

  isItemUnlocked(shopId) {
    if (!shopId) return true;
    return this.getUnlockedIds().includes(shopId);
  },

  unlockItem(shopId) {
    const unlocked = this.getUnlockedIds();
    if (!unlocked.includes(shopId)) {
      unlocked.push(shopId);
      setJson(STORAGE_KEYS.UNLOCKED_SHOP, unlocked);
    }
    return unlocked;
  },

  getShopItemBySlotValue(slot, value) {
    const norm = typeof value === 'string' ? value.toUpperCase() : value;
    return (
      SHOP_ITEMS.find((item) => {
        const itemVal =
          typeof item.value === 'string' ? item.value.toUpperCase() : item.value;
        return item.slot === slot && itemVal === norm;
      }) || null
    );
  },

  isCosmeticUnlocked(slot, value) {
    const shopItem = this.getShopItemBySlotValue(slot, value);
    if (!shopItem) return true;
    return this.isItemUnlocked(shopItem.id);
  },

  // $CLICK can NEVER buy shop items. Direct XTR invoices only via TelegramStars.
  purchaseShopItem() {
    return { ok: false, reason: 'stars_invoice_required' };
  },

  getWallet() {
    return getItem(STORAGE_KEYS.WALLET, '');
  },

  connectMockWallet() {
    const existing = this.getWallet();
    if (existing) return existing;
    const addr = '0xABC...123';
    setItem(STORAGE_KEYS.WALLET, addr);
    return addr;
  },

  getMintedNft() {
    return getJson(STORAGE_KEYS.NFT, null);
  },

  mintNft(characterConfig, ownerName = 'Player 42') {
    const nft = {
      tokenId: '#0001',
      collection: 'PIXEL SQUID GENESIS',
      owner: ownerName,
      wallet: this.getWallet() || '0xABC...123',
      mintedAt: new Date().toISOString(),
      config: { ...characterConfig },
    };
    setJson(STORAGE_KEYS.NFT, nft);
    return nft;
  },
};
