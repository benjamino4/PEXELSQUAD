/**
 * Economy.js — Manages $CLICK balance, lobby entry fees, survivor pool payouts,
 * daily +20 $CLICK spin rewards, shop item unlocks, mock wallet connection,
 * and pixel_squid_nft minting (#0001).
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

  addClick(amount) {
    const next = this.getBalance() + Math.max(0, Math.floor(amount));
    return this.setBalance(next);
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
    return { ok: true, balance: next };
  },

  computeSurvivorShare(totalPool, survivorCount) {
    const safeSurvivors = Math.max(1, Math.floor(survivorCount));
    return Math.max(1, Math.floor(totalPool / safeSurvivors));
  },

  canSpinDaily(date = new Date()) {
    const last = getItem(STORAGE_KEYS.LAST_SPIN_DAY, '');
    return last !== getTodayKey(date);
  },

  claimDailySpin(date = new Date()) {
    if (!this.canSpinDaily(date)) {
      return { ok: false, reward: 0, balance: this.getBalance() };
    }
    setItem(STORAGE_KEYS.LAST_SPIN_DAY, getTodayKey(date));
    const balance = this.addClick(DAILY_SPIN_REWARD);
    return { ok: true, reward: DAILY_SPIN_REWARD, balance };
  },

  getUnlockedIds() {
    const saved = getJson(STORAGE_KEYS.UNLOCKED_SHOP, []);
    return Array.isArray(saved) ? saved : [];
  },

  isItemUnlocked(shopId) {
    if (!shopId) return true;
    return this.getUnlockedIds().includes(shopId);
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

  purchaseShopItem(shopId) {
    const item = SHOP_ITEMS.find((entry) => entry.id === shopId);
    if (!item) return { ok: false, reason: 'missing' };

    const unlocked = this.getUnlockedIds();
    if (unlocked.includes(shopId)) {
      return { ok: true, alreadyOwned: true, item, balance: this.getBalance() };
    }

    const bal = this.getBalance();
    if (bal < item.price) {
      return { ok: false, reason: 'insufficient', needed: item.price - bal, balance: bal };
    }

    const balance = this.setBalance(bal - item.price);
    unlocked.push(shopId);
    setJson(STORAGE_KEYS.UNLOCKED_SHOP, unlocked);
    return { ok: true, alreadyOwned: false, item, balance };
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
