/**
 * Inventory.js — Persistent inventory, all 11 equipment slots, 3 loadout presets,
 * wishlist, duplicate dismantling (+$CLICK), set completion bonuses (+30 $CLICK),
 * tournament vouchers, Vault transaction log, and Hide-Emotes accessibility setting.
 *
 * Persisted in:
 *   - localStorage "pixel_inventory" (schemaVersion: 1)
 *   - localStorage "pixel_loadouts" (3 preset slots)
 *   - localStorage "pixel_vault_transactions"
 *   - localStorage "pixel_squid_settings"
 */

import {
  DISMANTLE_VALUES,
  findItemByCharacterSlotValue,
  getBannerById,
  getItemById,
  getSetMembers,
  INVENTORY_SLOTS,
  SETS,
  STARTER_EQUIPPED,
  STARTER_ITEM_IDS,
} from '../data/items.js';
import { getNumberItemByCode } from '../data/numbers.js';
import { Economy } from './Economy.js';
import { GameState } from './GameState.js';
import { getJson, setJson, STORAGE_KEYS } from './Storage.js';

const SCHEMA_VERSION = 2;
const MAX_LOADOUTS = 3;
const MAX_TRANSACTIONS = 80;

function makeDefaultInventory() {
  return {
    schemaVersion: SCHEMA_VERSION,
    owned: [...STARTER_ITEM_IDS],
    duplicates: {}, // { [itemId]: count }
    equipped: { ...STARTER_EQUIPPED },
    equippedNumber: 42,
    equippedNumberCode: null,
    unlockedNumbers: [], // e.g. ['001', '456', 'S01']
    customRangeUnlocked: false, // 100-999 custom unlock
    wishlist: [],
    completedSets: [],
    vouchers: 0, // Free small tournament vouchers (10⭐)
  };
}

function makeDefaultLoadouts() {
  return [
    { id: 0, name: 'Preset 1', equipped: null, savedAt: 0 },
    { id: 1, name: 'Preset 2', equipped: null, savedAt: 0 },
    { id: 2, name: 'Preset 3', equipped: null, savedAt: 0 },
  ];
}

function normalizeInventory(raw) {
  const base = makeDefaultInventory();
  if (!raw || typeof raw !== 'object') return base;
  const ownedSet = new Set([
    ...STARTER_ITEM_IDS,
    ...(Array.isArray(raw.owned) ? raw.owned : []),
  ]);

  // Sync legacy Economy.getUnlockedIds() so previously purchased shop items carry over
  try {
    const legacy = Economy.getUnlockedIds();
    for (const id of legacy) {
      if (getItemById(id)) ownedSet.add(id);
    }
  } catch {
    // Safe fallback
  }

  const equipped = { ...STARTER_EQUIPPED };
  if (raw.equipped && typeof raw.equipped === 'object') {
    for (const slot of INVENTORY_SLOTS) {
      const id = raw.equipped[slot];
      if (id === null || id === undefined) {
        equipped[slot] = STARTER_EQUIPPED[slot] ?? null;
      } else if (ownedSet.has(id) && getItemById(id)?.slot === slot) {
        equipped[slot] = id;
      }
    }
  }

  const unlockedNumbers = new Set(Array.isArray(raw.unlockedNumbers) ? raw.unlockedNumbers : []);
  let customRangeUnlocked = Boolean(raw.customRangeUnlocked || ownedSet.has('num_range_999'));
  for (const id of ownedSet) {
    const it = getItemById(id);
    if (it?.slot === 'number_unlock') {
      if (it.isRangeUnlock) customRangeUnlocked = true;
      else if (it.numberCode) unlockedNumbers.add(it.numberCode);
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    owned: Array.from(ownedSet),
    duplicates: raw.duplicates && typeof raw.duplicates === 'object' ? { ...raw.duplicates } : {},
    equipped,
    equippedNumber:
      typeof raw.equippedNumber === 'number' && Number.isInteger(raw.equippedNumber)
        ? Math.max(1, Math.min(999, raw.equippedNumber))
        : 42,
    equippedNumberCode: typeof raw.equippedNumberCode === 'string' && raw.equippedNumberCode ? raw.equippedNumberCode : null,
    unlockedNumbers: Array.from(unlockedNumbers),
    customRangeUnlocked,
    wishlist: Array.isArray(raw.wishlist) ? raw.wishlist.filter((id) => Boolean(getItemById(id))) : [],
    completedSets: Array.isArray(raw.completedSets) ? [...raw.completedSets] : [],
    vouchers: Math.max(0, Math.floor(Number(raw.vouchers) || 0)),
  };
}

const listeners = new Set();

function loadInv() {
  const raw = getJson(STORAGE_KEYS.INVENTORY, null);
  const normalized = normalizeInventory(raw);
  if (!raw || raw.schemaVersion !== SCHEMA_VERSION) {
    setJson(STORAGE_KEYS.INVENTORY, normalized);
  }
  return normalized;
}

function saveInv(inv) {
  setJson(STORAGE_KEYS.INVENTORY, inv);
  for (const fn of listeners) {
    try {
      fn(inv);
    } catch {
      // Ignore listener errors
    }
  }
  return inv;
}

export const Inventory = {
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  getState() {
    return loadInv();
  },

  resetToStarter() {
    const inv = makeDefaultInventory();
    saveInv(inv);
    setJson(STORAGE_KEYS.LOADOUTS, makeDefaultLoadouts());
    return inv;
  },

  isOwned(itemId) {
    if (!itemId) return false;
    return loadInv().owned.includes(itemId);
  },

  getDuplicateCount(itemId) {
    return Math.max(0, Math.floor(Number(loadInv().duplicates[itemId]) || 0));
  },

  getEquippedId(slot) {
    return loadInv().equipped[slot] ?? null;
  },

  getEquippedAll() {
    return { ...loadInv().equipped };
  },

  getEquippedBanner() {
    const id = this.getEquippedId('banner');
    return getBannerById(id);
  },

  getVouchers() {
    return loadInv().vouchers || 0;
  },

  addVouchers(count = 1) {
    const inv = loadInv();
    inv.vouchers = Math.max(0, (inv.vouchers || 0) + Math.max(0, Math.floor(Number(count) || 0)));
    saveInv(inv);
    return inv.vouchers;
  },

  useVoucher() {
    const inv = loadInv();
    if ((inv.vouchers || 0) <= 0) return false;
    inv.vouchers -= 1;
    saveInv(inv);
    return true;
  },

  /**
   * Grants an item to inventory. If already owned and allowDuplicate is true,
   * increments duplicate stack so the player can dismantle it for $CLICK.
   */
  grantItem(itemId, { source = 'shop', allowDuplicate = true, autoCheckSets = true } = {}) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, reason: 'missing' };

    const inv = loadInv();
    let isDuplicate = false;

    if (inv.owned.includes(itemId)) {
      if (!allowDuplicate) {
        return { ok: true, alreadyOwned: true, isDuplicate: false, item };
      }
      isDuplicate = true;
      inv.duplicates[itemId] = (inv.duplicates[itemId] || 0) + 1;
    } else {
      inv.owned.push(itemId);
      // Mirror cosmetic unlock into legacy Economy list for backwards compat
      Economy.unlockItem(itemId);
    }

    if (item.slot === 'number_unlock') {
      if (item.isRangeUnlock) {
        inv.customRangeUnlocked = true;
      } else if (item.numberCode && !inv.unlockedNumbers.includes(item.numberCode)) {
        inv.unlockedNumbers.push(item.numberCode);
      }
    }

    saveInv(inv);
    const completedNow = autoCheckSets ? this.checkAndAwardCompletedSets() : [];
    return {
      ok: true,
      alreadyOwned: isDuplicate,
      isDuplicate,
      duplicateCount: inv.duplicates[itemId] || 0,
      source,
      item,
      completedSets: completedNow,
    };
  },

  isCustomRangeUnlocked() {
    const inv = loadInv();
    return Boolean(inv.customRangeUnlocked || inv.owned.includes('num_range_999'));
  },

  getUnlockedNumberCodes() {
    return [...loadInv().unlockedNumbers];
  },

  getEquippedNumber() {
    const inv = loadInv();
    return {
      number: inv.equippedNumber || 42,
      numberCode: inv.equippedNumberCode || null,
      plateStyle: getItemById(inv.equipped.number_plate)?.plateStyle || 'plain',
    };
  },

  isNumberCodeOwned(code) {
    const norm = String(code || '').trim().toUpperCase();
    const inv = loadInv();
    return inv.unlockedNumbers.includes(norm);
  },

  setEquippedNumber(numberVal, numberCode = null) {
    const inv = loadInv();
    const cleanCode = numberCode ? String(numberCode).trim().toUpperCase().slice(0, 3) : null;
    if (cleanCode) {
      if (!inv.unlockedNumbers.includes(cleanCode)) {
        return { ok: false, reason: 'locked_code', code: cleanCode };
      }
      const item = getNumberItemByCode(cleanCode);
      inv.equippedNumberCode = cleanCode;
      inv.equippedNumber = item?.numberValue || Math.max(1, Math.min(999, Math.round(Number(numberVal) || 1)));
    } else {
      const n = Math.round(Number(numberVal));
      if (!Number.isFinite(n) || n < 1 || n > 999) {
        return { ok: false, reason: 'out_of_range' };
      }
      if (n >= 100 && !inv.customRangeUnlocked) {
        // Allow exact owned iconic/lucky 3-digit codes even without full range
        const codeStr = String(n);
        if (!inv.unlockedNumbers.includes(codeStr)) {
          return { ok: false, reason: 'locked_range', maxFree: 99 };
        }
        inv.equippedNumber = n;
        inv.equippedNumberCode = codeStr;
      } else {
        inv.equippedNumber = n;
        inv.equippedNumberCode = null;
      }
    }
    saveInv(inv);
    this.syncCharacterFromEquipped();
    return {
      ok: true,
      number: inv.equippedNumber,
      numberCode: inv.equippedNumberCode,
    };
  },

  equipItem(itemId) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    const inv = loadInv();
    if (!inv.owned.includes(itemId)) {
      return { ok: false, reason: 'locked', item };
    }
    if (item.slot === 'number_unlock') {
      if (item.isRangeUnlock) {
        inv.customRangeUnlocked = true;
        saveInv(inv);
        return { ok: true, item, slot: item.slot };
      }
      inv.equippedNumber = item.numberValue || 1;
      inv.equippedNumberCode = item.numberCode || null;
      saveInv(inv);
      this.syncCharacterFromEquipped();
      return { ok: true, item, slot: item.slot };
    }
    inv.equipped[item.slot] = itemId;
    saveInv(inv);
    this.syncCharacterFromEquipped();
    return { ok: true, item, slot: item.slot };
  },

  unequipSlot(slot) {
    if (!INVENTORY_SLOTS.includes(slot)) return { ok: false, reason: 'bad_slot' };
    const inv = loadInv();
    inv.equipped[slot] = STARTER_EQUIPPED[slot] ?? null;
    saveInv(inv);
    this.syncCharacterFromEquipped();
    return { ok: true, slot, equippedId: inv.equipped[slot] };
  },

  /**
   * Builds a CharacterEngine config merged with currently equipped cosmetics, number, and plateStyle.
   */
  applyEquippedToCharacter(baseConfig = GameState.character) {
    const inv = loadInv();
    const next = { ...baseConfig };

    const bodyItem = getItemById(inv.equipped.body);
    if (bodyItem && typeof bodyItem.value === 'string') {
      next.bodyColor = bodyItem.value;
    }
    const maskItem = getItemById(inv.equipped.mask);
    if (maskItem) {
      next.mask = maskItem.value ?? null;
    }
    const accItem = getItemById(inv.equipped.accessory);
    if (accItem && typeof accItem.value === 'string') {
      next.accessory = accItem.value;
    }
    const trailItem = getItemById(inv.equipped.trail);
    if (trailItem && typeof trailItem.value === 'string') {
      next.trail = trailItem.value;
    }
    const plateItem = getItemById(inv.equipped.number_plate);
    next.plateStyle = plateItem?.plateStyle || 'plain';
    next.number = inv.equippedNumber || next.number || 42;
    next.numberCode = inv.equippedNumberCode || null;
    next.banner = inv.equipped.banner || null;
    next.emoteSlots = {
      waiting: inv.equipped.emote_waiting || null,
      victory: inv.equipped.emote_victory || null,
      elimination: inv.equipped.emote_elimination || null,
      taunt: inv.equipped.emote_taunt || null,
      gg: inv.equipped.emote_gg || null,
      spectator: inv.equipped.emote_spectator || null,
    };
    return next;
  },

  syncCharacterFromEquipped() {
    const merged = this.applyEquippedToCharacter(GameState.character);
    GameState.setCharacter(merged, true);
    return merged;
  },

  /**
   * Syncs character creator edits back to Inventory equipped slots when owned.
   */
  syncEquippedFromCharacter(config) {
    if (!config || typeof config !== 'object') return loadInv();
    const inv = loadInv();
    const pairs = [
      ['bodyColor', config.bodyColor],
      ['mask', config.mask],
      ['accessory', config.accessory],
      ['trail', config.trail],
    ];
    for (const [charSlot, val] of pairs) {
      const match = findItemByCharacterSlotValue(charSlot, val);
      if (match && inv.owned.includes(match.id)) {
        inv.equipped[match.slot] = match.id;
      }
    }
    saveInv(inv);
    return inv;
  },

  /**
   * Dismantles 1 duplicate (or unwanted non-starter item if no duplicate stack)
   * into earned $CLICK (common 5, rare 10, epic 15, legendary 20).
   */
  dismantleItem(itemId) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    if (item.starter) return { ok: false, reason: 'starter_protected' };

    const inv = loadInv();
    const dupCount = inv.duplicates[itemId] || 0;
    if (dupCount <= 0) {
      return { ok: false, reason: 'no_duplicates' };
    }

    inv.duplicates[itemId] = dupCount - 1;
    if (inv.duplicates[itemId] <= 0) delete inv.duplicates[itemId];
    saveInv(inv);

    const clickReward = DISMANTLE_VALUES[item.rarity] || 5;
    Economy.addClick(clickReward);
    this.logTransaction({
      type: 'dismantle',
      currency: 'click',
      amount: clickReward,
      desc: `Dismantled ${item.name}`,
    });

    return {
      ok: true,
      item,
      clickReward,
      remainingDuplicates: inv.duplicates[itemId] || 0,
    };
  },

  // ===== WISHLIST =====
  getWishlist() {
    return [...loadInv().wishlist];
  },

  isWishlisted(itemId) {
    return loadInv().wishlist.includes(itemId);
  },

  toggleWishlist(itemId) {
    const item = getItemById(itemId);
    if (!item) return { ok: false, wishlisted: false };
    const inv = loadInv();
    const idx = inv.wishlist.indexOf(itemId);
    let wishlisted = false;
    if (idx >= 0) {
      inv.wishlist.splice(idx, 1);
      wishlisted = false;
    } else {
      inv.wishlist.push(itemId);
      wishlisted = true;
    }
    saveInv(inv);
    return { ok: true, wishlisted, item };
  },

  // ===== SETS & BONUSES =====
  getCompletedSets() {
    return [...loadInv().completedSets];
  },

  /**
   * Returns active set bonuses based on equipped items (3+ matching setTag -> subtle glow).
   */
  getActiveSetBonuses() {
    const inv = loadInv();
    const counts = {};
    for (const slot of INVENTORY_SLOTS) {
      const itemId = inv.equipped[slot];
      const item = getItemById(itemId);
      if (item?.setTag && SETS[item.setTag]) {
        counts[item.setTag] = (counts[item.setTag] || 0) + 1;
      }
    }
    const active = [];
    for (const [tag, count] of Object.entries(counts)) {
      if (count >= 3 && SETS[tag]) {
        active.push({ ...SETS[tag], equippedCount: count });
      }
    }
    return active;
  },

  getPrimarySetGlowColor() {
    const active = this.getActiveSetBonuses();
    return active.length > 0 ? active[0].glowColor : null;
  },

  getSetProgress() {
    const inv = loadInv();
    const ownedSet = new Set(inv.owned);
    return Object.values(SETS).map((setDef) => {
      const members = getSetMembers(setDef.tag);
      const ownedCount = members.filter((m) => ownedSet.has(m.id)).length;
      return {
        ...setDef,
        ownedCount,
        totalCount: members.length,
        completed: inv.completedSets.includes(setDef.tag),
        members,
      };
    });
  },

  /**
   * Awards +30 $CLICK once when all items of a setTag are owned.
   */
  checkAndAwardCompletedSets() {
    const inv = loadInv();
    const ownedSet = new Set(inv.owned);
    const newlyCompleted = [];

    for (const setDef of Object.values(SETS)) {
      if (inv.completedSets.includes(setDef.tag)) continue;
      const members = getSetMembers(setDef.tag);
      if (members.length < 2) continue;
      const allOwned = members.every((m) => ownedSet.has(m.id));
      if (allOwned) {
        inv.completedSets.push(setDef.tag);
        Economy.addClick(setDef.rewardClick);
        this.logTransaction({
          type: 'set_bonus',
          currency: 'click',
          amount: setDef.rewardClick,
          desc: `Completed ${setDef.name} set`,
        });
        newlyCompleted.push(setDef);
      }
    }

    if (newlyCompleted.length > 0) {
      saveInv(inv);
    }
    return newlyCompleted;
  },

  // ===== 3 LOADOUT PRESETS ("pixel_loadouts") =====
  getLoadouts() {
    const saved = getJson(STORAGE_KEYS.LOADOUTS, null);
    if (!Array.isArray(saved) || saved.length !== MAX_LOADOUTS) {
      const defaults = makeDefaultLoadouts();
      setJson(STORAGE_KEYS.LOADOUTS, defaults);
      return defaults;
    }
    return saved;
  },

  saveLoadoutPreset(slotIdx, customName = null) {
    const idx = Math.max(0, Math.min(MAX_LOADOUTS - 1, Math.floor(Number(slotIdx) || 0)));
    const presets = this.getLoadouts();
    const inv = loadInv();
    presets[idx] = {
      id: idx,
      name: String(customName || presets[idx]?.name || `Preset ${idx + 1}`).trim().slice(0, 16) || `Preset ${idx + 1}`,
      equipped: { ...inv.equipped },
      equippedNumber: inv.equippedNumber || 42,
      equippedNumberCode: inv.equippedNumberCode || null,
      savedAt: Date.now(),
    };
    setJson(STORAGE_KEYS.LOADOUTS, presets);
    return presets[idx];
  },

  applyLoadoutPreset(slotIdx) {
    const idx = Math.max(0, Math.min(MAX_LOADOUTS - 1, Math.floor(Number(slotIdx) || 0)));
    const presets = this.getLoadouts();
    const preset = presets[idx];
    if (!preset || !preset.equipped) return { ok: false, reason: 'empty' };

    const inv = loadInv();
    for (const slot of INVENTORY_SLOTS) {
      const id = preset.equipped[slot];
      if (id === null || id === undefined) {
        inv.equipped[slot] = STARTER_EQUIPPED[slot] ?? null;
      } else if (inv.owned.includes(id)) {
        inv.equipped[slot] = id;
      }
    }
    if (typeof preset.equippedNumber === 'number' && preset.equippedNumber >= 1 && preset.equippedNumber <= 999) {
      inv.equippedNumber = preset.equippedNumber;
    }
    if (preset.equippedNumberCode && inv.unlockedNumbers.includes(preset.equippedNumberCode)) {
      inv.equippedNumberCode = preset.equippedNumberCode;
    } else if (preset.equippedNumberCode === null) {
      inv.equippedNumberCode = null;
    }
    saveInv(inv);
    this.syncCharacterFromEquipped();
    return { ok: true, preset };
  },

  renameLoadoutPreset(slotIdx, newName) {
    const idx = Math.max(0, Math.min(MAX_LOADOUTS - 1, Math.floor(Number(slotIdx) || 0)));
    const presets = this.getLoadouts();
    presets[idx] = {
      ...presets[idx],
      name: String(newName || '').trim().slice(0, 16) || `Preset ${idx + 1}`,
    };
    setJson(STORAGE_KEYS.LOADOUTS, presets);
    return presets[idx];
  },

  deleteLoadoutPreset(slotIdx) {
    const idx = Math.max(0, Math.min(MAX_LOADOUTS - 1, Math.floor(Number(slotIdx) || 0)));
    const presets = this.getLoadouts();
    presets[idx] = { id: idx, name: `Preset ${idx + 1}`, equipped: null, savedAt: 0 };
    setJson(STORAGE_KEYS.LOADOUTS, presets);
    return presets[idx];
  },

  // ===== VAULT TRANSACTIONS =====
  logTransaction({ type = 'shop', currency = 'stars', amount = 0, desc = '', ts = Date.now() }) {
    const list = this.getTransactions();
    const entry = {
      id: `tx_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      currency,
      amount: Math.round(Number(amount) || 0),
      desc: String(desc || '').slice(0, 80),
      ts,
    };
    list.unshift(entry);
    setJson(STORAGE_KEYS.TRANSACTIONS, list.slice(0, MAX_TRANSACTIONS));
    return entry;
  },

  getTransactions() {
    const list = getJson(STORAGE_KEYS.TRANSACTIONS, []);
    return Array.isArray(list) ? list : [];
  },

  // ===== SETTINGS (Hide-Emotes accessibility toggle) =====
  getSettings() {
    const saved = getJson(STORAGE_KEYS.SETTINGS, null);
    return {
      hideEmotes: false,
      ...(saved && typeof saved === 'object' ? saved : {}),
    };
  },

  isHideEmotes() {
    return Boolean(this.getSettings().hideEmotes);
  },

  setHideEmotes(flag) {
    const next = { ...this.getSettings(), hideEmotes: Boolean(flag) };
    setJson(STORAGE_KEYS.SETTINGS, next);
    return next.hideEmotes;
  },

  // Helper to resolve character cosmetic slot locks for CustomizeScreen
  isCosmeticValueOwned(charSlot, value) {
    const item = findItemByCharacterSlotValue(charSlot, value);
    if (!item) return true;
    return this.isOwned(item.id);
  },
};
