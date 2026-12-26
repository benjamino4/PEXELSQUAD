/**
 * items.js — Unified cosmetic catalog & constants for PIXEL SQUID Inventory,
 * Loadouts, Sets, Banners, and expanded Stars Shop.
 *
 * Strictly enforces:
 *   - Player purchases & gift-from-store (+20% surcharge) in Telegram Stars (XTR)
 *   - $CLICK reserved for earned/admin flows (dismantle duplicates, set bonuses,
 *     admin official tournaments, weekly missions, season pass free track)
 */

import { EMOTES } from './emotes.js';
import { ALL_NUMBER_AND_PLATE_ITEMS } from './numbers.js';

export const RARITIES = {
  common: { id: 'common', label: 'COMMON', color: '#8F9BBF', bg: '#161B26', dismantleClick: 5, emotePrice: 15 },
  rare: { id: 'rare', label: 'RARE', color: '#3F8EFF', bg: '#121E36', dismantleClick: 10, emotePrice: 30 },
  epic: { id: 'epic', label: 'EPIC', color: '#9B4DFF', bg: '#1F1536', dismantleClick: 15, emotePrice: 50 },
  legendary: { id: 'legendary', label: 'LEGENDARY', color: '#FFB800', bg: '#2B2008', dismantleClick: 20, emotePrice: 100 },
};

export const DISMANTLE_VALUES = {
  common: 5,
  rare: 10,
  epic: 15,
  legendary: 20,
};

export const GIFT_SURCHARGE_PCT = 20;

export const INVENTORY_SLOTS = [
  'body',
  'mask',
  'accessory',
  'trail',
  'emote_waiting',
  'emote_victory',
  'emote_elimination',
  'emote_taunt',
  'emote_gg',
  'emote_spectator',
  'banner',
  'number_plate',
];

export const EMOTE_CONTEXTS = [
  { id: 'emote_waiting', label: 'WAITING', short: 'WAIT', desc: 'Lobby idle loop' },
  { id: 'emote_victory', label: 'VICTORY', short: 'WIN', desc: 'Result screen win loop' },
  { id: 'emote_elimination', label: 'ELIM', short: 'ELIM', desc: 'Death card overlay' },
  { id: 'emote_taunt', label: 'TAUNT', short: 'TAUNT', desc: 'Lobby/spectator (5s CD)' },
  { id: 'emote_gg', label: 'GG', short: 'GG', desc: 'Lobby reaction bar (5s CD)' },
  { id: 'emote_spectator', label: 'SPECTATE', short: 'WATCH', desc: 'Spectator view (5s CD)' },
];

export const SETS = {
  green: {
    id: 'green',
    name: 'Emerald Classic',
    tag: 'green',
    glowColor: '#00B86B',
    rewardClick: 30,
    badgeLabel: 'EMERALD',
  },
  guard: {
    id: 'guard',
    name: 'Pink Guard',
    tag: 'guard',
    glowColor: '#FF2D7A',
    rewardClick: 30,
    badgeLabel: 'GUARD',
  },
  pirate: {
    id: 'pirate',
    name: 'Crimson Corsair',
    tag: 'pirate',
    glowColor: '#E63946',
    rewardClick: 30,
    badgeLabel: 'PIRATE',
  },
  neon: {
    id: 'neon',
    name: 'Neon Pulse',
    tag: 'neon',
    glowColor: '#00E5FF',
    rewardClick: 30,
    badgeLabel: 'NEON',
  },
  champion: {
    id: 'champion',
    name: 'Gold Champion',
    tag: 'champion',
    glowColor: '#FFB800',
    rewardClick: 30,
    badgeLabel: 'CHAMP',
  },
  admin: {
    id: 'admin',
    name: 'Admin Official',
    tag: 'admin',
    glowColor: '#9B4DFF',
    rewardClick: 30,
    badgeLabel: 'ADMIN',
  },
};

export const COSMETIC_ITEMS = [
  // ===== BODIES =====
  {
    id: 'body_green',
    slot: 'body',
    category: 'body',
    name: 'Emerald Tracksuit',
    desc: 'Classic #00B86B contestant uniform.',
    rarity: 'common',
    priceStars: 0,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#00B86B',
    previewColor: '#00B86B',
    setTag: 'green',
    giftable: false,
    source: 'Starter Default',
    starter: true,
  },
  {
    id: 'body_pink',
    slot: 'body',
    category: 'body',
    name: 'Pink Guard Suit',
    desc: 'Enforcer pink arena uniform.',
    rarity: 'common',
    priceStars: 15,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FF2D7A',
    previewColor: '#FF2D7A',
    setTag: 'guard',
    giftable: true,
    source: 'Stars Shop (15⭐)',
  },
  {
    id: 'body_blue',
    slot: 'body',
    category: 'body',
    name: 'Arena Cobalt Suit',
    desc: 'Cool electric blue runner kit.',
    rarity: 'common',
    priceStars: 15,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#3F8EFF',
    previewColor: '#3F8EFF',
    setTag: 'neon',
    giftable: true,
    source: 'Stars Shop (15⭐)',
  },
  {
    id: 'body_red',
    slot: 'body',
    category: 'body',
    name: 'Corsair Red Coat',
    desc: 'Bold pirate captain tracksuit.',
    rarity: 'rare',
    priceStars: 25,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#E63946',
    previewColor: '#E63946',
    setTag: 'pirate',
    giftable: true,
    source: 'Stars Shop (25⭐)',
  },
  {
    id: 'body_orange',
    slot: 'body',
    category: 'body',
    name: 'Solar Flare Suit',
    desc: 'High-vis orange sprint jersey.',
    rarity: 'rare',
    priceStars: 25,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FF8C42',
    previewColor: '#FF8C42',
    setTag: null,
    giftable: true,
    source: 'Stars Shop (25⭐)',
  },
  {
    id: 'suit_purple',
    slot: 'body',
    category: 'body',
    name: 'Front Violet Suit',
    desc: 'Royal #9B4DFF stealth tracksuit.',
    rarity: 'epic',
    priceStars: 35,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#9B4DFF',
    previewColor: '#9B4DFF',
    setTag: 'admin',
    giftable: true,
    source: 'Stars Shop (35⭐) · Admin Official',
  },
  {
    id: 'body_black',
    slot: 'body',
    category: 'body',
    name: 'Shadow Ops Suit',
    desc: 'Matte #0B0E14 night runner suit.',
    rarity: 'epic',
    priceStars: 40,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#0B0E14',
    previewColor: '#2D3A54',
    setTag: 'pirate',
    giftable: true,
    source: 'Stars Shop (40⭐)',
  },
  {
    id: 'suit_gold',
    slot: 'body',
    category: 'body',
    name: 'Gold Champion Suit',
    desc: 'Legendary #FFB800 trophy tracksuit.',
    rarity: 'legendary',
    priceStars: 80,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FFB800',
    previewColor: '#FFB800',
    setTag: 'champion',
    giftable: true,
    source: 'Stars Shop (80⭐) · Champion Pack',
  },

  // ===== MASKS =====
  {
    id: 'mask_face',
    slot: 'mask',
    category: 'mask',
    name: 'Open Face',
    desc: 'Show your pixel eyes and hairstyle.',
    rarity: 'common',
    priceStars: 0,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: null,
    previewColor: '#F5C6A0',
    setTag: 'green',
    giftable: false,
    source: 'Starter Default',
    starter: true,
  },
  {
    id: 'mask_circle',
    slot: 'mask',
    category: 'mask',
    name: 'Guard Circle ○',
    desc: 'Worker hood with crisp white circle.',
    rarity: 'rare',
    priceStars: 25,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'circle',
    previewColor: '#FF2D7A',
    setTag: 'guard',
    giftable: true,
    source: 'Stars Shop (25⭐)',
  },
  {
    id: 'mask_triangle',
    slot: 'mask',
    category: 'mask',
    name: 'Champion Triangle △',
    desc: 'Soldier hood with sharp white triangle.',
    rarity: 'epic',
    priceStars: 45,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'triangle',
    previewColor: '#FFB800',
    setTag: 'champion',
    giftable: true,
    source: 'Stars Shop (45⭐) · Champion Pack',
  },
  {
    id: 'mask_square',
    slot: 'mask',
    category: 'mask',
    name: 'Commander Square □',
    desc: 'Boss hood with iconic white square.',
    rarity: 'legendary',
    priceStars: 70,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'square',
    previewColor: '#FF2D7A',
    setTag: 'guard',
    giftable: true,
    source: 'Stars Shop (70⭐)',
  },

  // ===== ACCESSORIES =====
  {
    id: 'acc_none',
    slot: 'accessory',
    category: 'accessory',
    name: 'No Accessory',
    desc: 'Clean silhouette for fast sprints.',
    rarity: 'common',
    priceStars: 0,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'none',
    previewColor: '#2D3A54',
    setTag: null,
    giftable: false,
    source: 'Starter Default',
    starter: true,
  },
  {
    id: 'acc_backpack',
    slot: 'accessory',
    category: 'accessory',
    name: 'Corsair Pack',
    desc: 'Sturdy loot pack for long runs.',
    rarity: 'common',
    priceStars: 20,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'backpack',
    previewColor: '#B4842E',
    setTag: 'pirate',
    giftable: true,
    source: 'Stars Shop (20⭐)',
  },
  {
    id: 'acc_hat',
    slot: 'accessory',
    category: 'accessory',
    name: 'Captain Cap',
    desc: 'Gold-rimmed arena cap.',
    rarity: 'rare',
    priceStars: 35,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'hat',
    previewColor: '#FFB800',
    setTag: 'pirate',
    giftable: true,
    source: 'Stars Shop (35⭐)',
  },
  {
    id: 'acc_glasses',
    slot: 'accessory',
    category: 'accessory',
    name: 'Cyber Visor Glasses',
    desc: 'Crisp #00E5FF neon pixel shades.',
    rarity: 'epic',
    priceStars: 45,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'glasses',
    previewColor: '#00E5FF',
    setTag: 'neon',
    giftable: true,
    source: 'Stars Shop (45⭐)',
  },
  {
    id: 'acc_crown',
    slot: 'accessory',
    category: 'accessory',
    name: 'Gold Winner Crown',
    desc: 'Solid gold champion pixel crown.',
    rarity: 'legendary',
    priceStars: 90,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: 'crown',
    previewColor: '#FFB800',
    setTag: 'champion',
    giftable: true,
    source: 'Stars Shop (90⭐) · Champion Pack',
  },

  // ===== TRAILS =====
  {
    id: 'trail_gold',
    slot: 'trail',
    category: 'trail',
    name: 'Classic Spark Trail',
    desc: 'Standard warm gold sprint dust.',
    rarity: 'common',
    priceStars: 0,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FFD700',
    previewColor: '#FFD700',
    setTag: null,
    giftable: false,
    source: 'Starter Default',
    starter: true,
  },
  {
    id: 'trail_green',
    slot: 'trail',
    category: 'trail',
    name: 'Emerald Wake Trail',
    desc: 'Bright #00B86B pixel footstep sparks.',
    rarity: 'common',
    priceStars: 15,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#00B86B',
    previewColor: '#00B86B',
    setTag: 'green',
    giftable: true,
    source: 'Stars Shop (15⭐)',
  },
  {
    id: 'trail_pink',
    slot: 'trail',
    category: 'trail',
    name: 'Guard Pink Trail',
    desc: 'High-contrast pink laser sparks.',
    rarity: 'rare',
    priceStars: 25,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FF2D7A',
    previewColor: '#FF2D7A',
    setTag: 'guard',
    giftable: true,
    source: 'Stars Shop (25⭐)',
  },
  {
    id: 'trail_cyan',
    slot: 'trail',
    category: 'trail',
    name: 'Ion Cyan Trail',
    desc: 'Electric #00E5FF sprint wake.',
    rarity: 'rare',
    priceStars: 20,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#00E5FF',
    previewColor: '#00E5FF',
    setTag: 'neon',
    giftable: true,
    source: 'Stars Shop (20⭐)',
  },
  {
    id: 'trail_violet',
    slot: 'trail',
    category: 'trail',
    name: 'Admin Pulse Trail',
    desc: 'Royal violet official wake.',
    rarity: 'epic',
    priceStars: 40,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#9B4DFF',
    previewColor: '#9B4DFF',
    setTag: 'admin',
    giftable: true,
    source: 'Admin Official Tournament / Shop',
  },
  {
    id: 'trail_rainbow',
    slot: 'trail',
    category: 'trail',
    name: 'Rainbow Prism Trail',
    desc: 'Shimmering multi-hue champion wake.',
    rarity: 'legendary',
    priceStars: 85,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    value: '#FFFFFF',
    previewColor: '#FFB800',
    isRainbow: true,
    setTag: 'champion',
    giftable: true,
    source: 'Champion Pack · Stars Shop (85⭐)',
  },

  // ===== BANNERS / NAMEPLATES =====
  {
    id: 'banner_none',
    slot: 'banner',
    category: 'banner',
    name: 'No Banner',
    desc: 'Default plain dark nameplate.',
    rarity: 'common',
    style: 'plain',
    priceStars: 0,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#1A1F2C',
    setTag: null,
    giftable: false,
    source: 'Starter Default',
    unlockedBy: 'Starter Default',
    starter: true,
  },
  {
    id: 'banner_striped_green',
    slot: 'banner',
    category: 'banner',
    name: 'Track Striped',
    desc: 'Chunky diagonal emerald stripes.',
    rarity: 'common',
    style: 'striped',
    priceStars: 15,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#00B86B',
    setTag: 'green',
    giftable: true,
    source: 'Stars Shop (15⭐)',
    unlockedBy: 'Stars Shop (15⭐)',
  },
  {
    id: 'banner_star_neon',
    slot: 'banner',
    category: 'banner',
    name: 'Star Grid Plate',
    desc: 'Electric cyan pixel star pattern.',
    rarity: 'rare',
    style: 'star',
    priceStars: 30,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#3F8EFF',
    setTag: 'neon',
    giftable: true,
    source: 'Stars Shop (30⭐)',
    unlockedBy: 'Stars Shop (30⭐)',
  },
  {
    id: 'banner_flame_guard',
    slot: 'banner',
    category: 'banner',
    name: 'Crimson Flame Plate',
    desc: 'Blazing red-pink pixel flames.',
    rarity: 'epic',
    style: 'flame',
    priceStars: 55,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#FF2D7A',
    setTag: 'guard',
    giftable: true,
    source: 'Stars Shop (55⭐) · Set Milestone',
    unlockedBy: 'Stars Shop (55⭐)',
  },
  {
    id: 'banner_champion',
    slot: 'banner',
    category: 'banner',
    name: 'Champion Gold Plate',
    desc: 'Solid gold stepped champion trim.',
    rarity: 'legendary',
    style: 'champion',
    priceStars: 85,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#FFB800',
    setTag: 'champion',
    giftable: true,
    source: 'Stars Shop (85⭐) · Season Reward',
    unlockedBy: 'Stars Shop / Season Champion',
  },
  {
    id: 'banner_mythic',
    slot: 'banner',
    category: 'banner',
    name: 'Mythic Animated Plate',
    desc: 'Animated stepped prism nameplate.',
    rarity: 'legendary',
    style: 'mythic',
    priceStars: 100,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    previewColor: '#9B4DFF',
    setTag: 'admin',
    giftable: true,
    source: 'Admin Official Tournament / Shop (100⭐)',
    unlockedBy: 'Admin Official / 100⭐',
    adminExclusive: true,
  },
];

// Unified catalog including all 6 emote contexts + number unlocks + plate styles
export const ALL_ITEMS = [
  ...COSMETIC_ITEMS,
  ...EMOTES.map((e) => ({
    ...e,
    category: e.slot,
    giftSurchargePct: GIFT_SURCHARGE_PCT,
    giftable: e.priceStars > 0,
  })),
  ...ALL_NUMBER_AND_PLATE_ITEMS,
];

const ITEM_MAP = new Map(ALL_ITEMS.map((item) => [item.id, item]));

export const STARTER_ITEM_IDS = ALL_ITEMS.filter((i) => i.starter).map((i) => i.id);

export const STARTER_EQUIPPED = {
  body: 'body_green',
  mask: 'mask_face',
  accessory: 'acc_none',
  trail: 'trail_gold',
  emote_waiting: 'emote_wait_wave',
  emote_victory: 'emote_vic_fist',
  emote_elimination: null,
  emote_taunt: null,
  emote_gg: null,
  emote_spectator: null,
  banner: 'banner_none',
  number_plate: 'plate_plain',
};

export function getItemById(id) {
  if (!id) return null;
  return ITEM_MAP.get(id) || null;
}

export function getItemsBySlot(slot) {
  return ALL_ITEMS.filter((item) => item.slot === slot);
}

export function getAllEmotes(contextSlot = null) {
  if (!contextSlot) return ALL_ITEMS.filter((item) => item.slot.startsWith('emote_'));
  return ALL_ITEMS.filter((item) => item.slot === contextSlot);
}

export function getAllBanners() {
  return ALL_ITEMS.filter((item) => item.slot === 'banner');
}

export function getBannerById(id) {
  const found = getItemById(id);
  if (found && found.slot === 'banner') return found;
  return getItemById('banner_none');
}

export function getRarityColor(rarity) {
  return RARITIES[rarity]?.color || RARITIES.common.color;
}

export function getRarityMeta(rarity) {
  return RARITIES[rarity] || RARITIES.common;
}

export function getGiftPriceStars(basePriceStars, surchargePct = GIFT_SURCHARGE_PCT) {
  const base = Math.max(0, Math.floor(Number(basePriceStars) || 0));
  if (base === 0) return 0;
  return Math.ceil(base * (1 + surchargePct / 100));
}

export function getSetMembers(setTag) {
  if (!setTag) return [];
  return ALL_ITEMS.filter((item) => item.setTag === setTag);
}

export function findItemByCharacterSlotValue(charSlot, value) {
  const slotMap = {
    bodyColor: 'body',
    mask: 'mask',
    accessory: 'accessory',
    trail: 'trail',
  };
  const invSlot = slotMap[charSlot] || charSlot;
  if (invSlot === 'mask' && value === null) return getItemById('mask_face');
  const norm = typeof value === 'string' ? value.toUpperCase() : value;
  return (
    ALL_ITEMS.find((item) => {
      if (item.slot !== invSlot) return false;
      const itemVal = typeof item.value === 'string' ? item.value.toUpperCase() : item.value;
      return itemVal === norm;
    }) || null
  );
}
