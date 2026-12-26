/**
 * AdminRules.js — Single source of truth for ALL admin-configurable game rules,
 * tournament settings, auction rules, shop/economy config, lobby building posters,
 * feature flags, security policy, and Telegram /admin inline-keyboard callbacks.
 *
 * Persisted cleanly in localStorage under admin_settings & pixel_admin_ext_rules.
 * Every mutation logs an immutable AdminAudit entry.
 */

import { DEFAULT_TUNABLES, MOVEMENT_MODES, TEAM_COLOR_MODES, TEAM_SPLIT_MODES, ELIMINATE_RULES, sanitizeTunableValue } from '../config/tunables.js';
import { ENTRY_FEE_OPTIONS, GIFT_TIERS, TIER_ORDER, TOURNAMENT_TIERS } from '../config/tournamentConstants.js';
import { AdminTunables } from '../state/AdminTunables.js';
import { Economy } from '../state/Economy.js';
import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';
import { recordAudit } from './AdminAudit.js';
import { authorizeAdminAction, ADMIN_ROLES } from './AdminAuth.js';
import { AdminBridge, DEFAULT_FEATURE_FLAGS } from './AdminBridge.js';

const EXT_RULES_KEY = 'pixel_admin_ext_rules_v1';

// ── Parameter schema definitions for inline-button UI ──────────────────────────
export const GAME_RULE_GROUPS = {
  red_light: {
    id: 'red_light',
    title: 'RED LIGHT / GREEN LIGHT',
    shortTitle: 'RED LIGHT',
    fields: [
      { key: 'redLightTimerSec', label: 'Round Timer', unit: 's', type: 'number', min: 10, max: 180, step: 5 },
      { key: 'greenMinMs', label: 'Green Min', unit: 'ms', type: 'number', min: 500, max: 8000, step: 100 },
      { key: 'greenMaxMs', label: 'Green Max', unit: 'ms', type: 'number', min: 1000, max: 12000, step: 100 },
      { key: 'transitionMinMs', label: 'Transition Min', unit: 'ms', type: 'number', min: 100, max: 2000, step: 50 },
      { key: 'transitionMaxMs', label: 'Transition Max', unit: 'ms', type: 'number', min: 150, max: 3000, step: 50 },
      { key: 'redMinMs', label: 'Red Min', unit: 'ms', type: 'number', min: 500, max: 6000, step: 100 },
      { key: 'redMaxMs', label: 'Red Max', unit: 'ms', type: 'number', min: 1000, max: 10000, step: 100 },
      { key: 'graceMs', label: 'Grace Window', unit: 'ms', type: 'number', min: 0, max: 500, step: 10 },
      { key: 'aiDelayMinMs', label: 'AI Delay Min', unit: 'ms', type: 'number', min: 0, max: 500, step: 10 },
      { key: 'aiDelayMaxMs', label: 'AI Delay Max', unit: 'ms', type: 'number', min: 20, max: 1000, step: 20 },
      { key: 'aiFailRate', label: 'AI Fail Rate', unit: '', type: 'number', min: 0, max: 1, step: 0.05 },
      { key: 'fakeTurnChance', label: 'Fake Turn Chance', unit: '', type: 'number', min: 0, max: 1, step: 0.05 },
      { key: 'doubleTurnChance', label: 'Double Turn Chance', unit: '', type: 'number', min: 0, max: 1, step: 0.05 },
    ],
  },
  rhythm_sprint: {
    id: 'rhythm_sprint',
    title: 'RHYTHM SPRINT',
    shortTitle: 'RHYTHM',
    fields: [
      { key: 'rhythmPopMinMs', label: 'Cue Pop Min', unit: 'ms', type: 'number', min: 100, max: 1500, step: 50 },
      { key: 'rhythmPopMaxMs', label: 'Cue Pop Max', unit: 'ms', type: 'number', min: 200, max: 2500, step: 50 },
      { key: 'rhythmTimeoutMs', label: 'Cue Timeout', unit: 'ms', type: 'number', min: 200, max: 2000, step: 50 },
      { key: 'rhythmStumbleMs', label: 'Stumble Duration', unit: 'ms', type: 'number', min: 100, max: 1500, step: 50 },
    ],
  },
  tug_of_war: {
    id: 'tug_of_war',
    title: 'TUG OF WAR (MEDIUM 100-300)',
    shortTitle: 'TUG OF WAR',
    fields: [
      { key: 'pullCycles', label: 'Pull Cycles', unit: '', type: 'number', min: 3, max: 7, step: 1 },
      { key: 'pullWindowSec', label: 'Pull Window', unit: 's', type: 'number', min: 8, max: 25, step: 1 },
      { key: 'calcSec', label: 'Calc Delay', unit: 's', type: 'number', min: 1, max: 3, step: 0.5 },
      { key: 'dragAnimSec', label: 'Drag Anim', unit: 's', type: 'number', min: 1, max: 3, step: 0.5 },
      { key: 'resetSec', label: 'Reset Pause', unit: 's', type: 'number', min: 0.5, max: 2, step: 0.5 },
      { key: 'needleSpeedMin', label: 'Needle Min Speed', unit: 'x', type: 'number', min: 0.6, max: 3.0, step: 0.1 },
      { key: 'needleSpeedMax', label: 'Needle Max Speed', unit: 'x', type: 'number', min: 0.6, max: 3.0, step: 0.1 },
      { key: 'needleSpeedChangeChance', label: 'Speed Change Chance', unit: '%', type: 'number', min: 0, max: 100, step: 5 },
      { key: 'greenZonePct', label: 'Green Zone', unit: '%', type: 'number', min: 2, max: 10, step: 0.5 },
      { key: 'goldZonePct', label: 'Gold Crit Zone', unit: '%', type: 'number', min: 0.5, max: 3, step: 0.5 },
      { key: 'yellowZonePct', label: 'Yellow Zone', unit: '%', type: 'number', min: 10, max: 30, step: 1 },
      { key: 'pullScale', label: 'Pull Scale', unit: 'px', type: 'number', min: 1, max: 20, step: 1 },
      { key: 'fallDownMs', label: 'Fall Down Time', unit: 'ms', type: 'number', min: 500, max: 2500, step: 100 },
      { key: 'maxTapsPerSec', label: 'Max Taps/Sec', unit: '/s', type: 'number', min: 3, max: 10, step: 1 },
      { key: 'earlyWinTravelPct', label: 'Early Win Rope', unit: '%', type: 'number', min: 70, max: 100, step: 5 },
      { key: 'teamSplit', label: 'Team Split', type: 'option', options: TEAM_SPLIT_MODES },
      { key: 'eliminateRule', label: 'Elimination Rule', type: 'option', options: ELIMINATE_RULES, lockedNote: 'Default: full_losing_team' },
      { key: 'spectatorsCheer', label: 'Spectators Cheer', type: 'toggle' },
      { key: 'teamColors', label: 'Team Colors', type: 'option', options: TEAM_COLOR_MODES },
    ],
  },
  movement: {
    id: 'movement',
    title: 'MOVEMENT & PERFORMANCE',
    shortTitle: 'MOVEMENT',
    fields: [
      { key: 'preRoundCountdownSec', label: 'Pre-Round Countdown', unit: 's', type: 'number', min: 5, max: 20, step: 1 },
      { key: 'startLineY', label: 'Start Line Y', unit: 'px', type: 'number', min: 1200, max: 4400, step: 40 },
      { key: 'worldSize', label: 'World Size', unit: 'px', type: 'number', min: 800, max: 4800, step: 100 },
      { key: 'finishY', label: 'Finish Line Y', unit: 'px', type: 'number', min: 120, max: 800, step: 20 },
      { key: 'playerSpeed', label: 'Player Speed', unit: 'px/s', type: 'number', min: 60, max: 300, step: 5 },
      { key: 'movementMode', label: 'Movement Mode', type: 'option', options: MOVEMENT_MODES },
      { key: 'showLocalMarker', label: 'Local Marker (▼)', type: 'toggle' },
      { key: 'minimapHz', label: 'Minimap Refresh', unit: 'Hz', type: 'number', min: 1, max: 20, step: 1 },
      { key: 'adaptiveFpsThreshold', label: 'Adaptive FPS Floor', unit: 'fps', type: 'number', min: 15, max: 55, step: 1 },
    ],
  },
};

export const DEFAULT_EXT_RULES = {
  tournaments: {
    enabledTiers: TIER_ORDER.reduce((acc, tid) => ({ ...acc, [tid]: true }), {}),
    tierFeeOverrides: TIER_ORDER.reduce((acc, tid) => ({ ...acc, [tid]: TOURNAMENT_TIERS[tid].hostFeeStars }), {}),
    entryOptions: [...ENTRY_FEE_OPTIONS],
    presetsEnabled: { top1: true, top3: true, top5: true, top10: true, custom: true },
    registrationCutPct: 10, // locked read-only
    giftTiers: [...GIFT_TIERS],
    bestRatioEnabled: true,
    officialRewardClick: 250,
  },
  auctions: {
    minBidStars: 250,
    bidIncrementStars: 250,
    buyNowMultiplier: 1.6,
    durationHours: 24,
    antiSnipeWindowSec: 60,
    antiSnipeExtendMin: 5,
    seedBidEnabled: true,
    reauctionsEnabled: true,
    splitLabel: '90% ADMIN / 10% TREASURY', // locked read-only
  },
  shop: {
    featuredEnabled: true,
    dailyDealsEnabled: true,
    weekendOffersEnabled: true,
    starterOfferEnabled: true,
    bundlesEnabled: true,
    giftSurchargePct: 20,
    dismantleValues: { common: 5, rare: 10, epic: 15, legendary: 20 },
    setBonusClick: 30,
    dailySpinClick: 20,
  },
  lobby: {
    postersEnabled: true,
    posterRotationSec: 8,
    spawnPadCount: 6,
    guardCount: 6,
    lampFlicker: true,
    hidePostersDefault: false,
    posters: [
      {
        id: 'poster_season',
        title: 'PIXEL SQUID S01',
        tagline: 'SURVIVE 6 ROUNDS',
        color: '#00B86B',
        action: 'none',
      },
      {
        id: 'poster_rhythm',
        title: 'RHYTHM SPRINT LIVE',
        tagline: 'TAP FAST TO QUALIFY',
        color: '#00E5FF',
        action: 'tournaments',
      },
      {
        id: 'poster_gold',
        title: 'GOLD CHAMPION PACK',
        tagline: 'CROWN + EMOTE BUNDLE',
        color: '#FFB800',
        action: 'shop',
      },
      {
        id: 'poster_host',
        title: 'HOST YOUR ARENA',
        tagline: 'CUSTOM STARS CUPS',
        color: '#FF2D7A',
        action: 'tournaments',
      },
      {
        id: 'poster_comm',
        title: '△○□ COMMUNITY',
        tagline: 'SHARE & CLIMB RANKS',
        color: '#A855F7',
        action: 'auctions',
      },
    ],
  },
  flags: {
    ...DEFAULT_FEATURE_FLAGS,
    posters: true,
    emotes: true,
  },
  security: {
    whitelistIds: ['admin_preview', '100001', '100002', '100003'],
    roleMap: {
      admin_preview: ADMIN_ROLES.SUPER_ADMIN,
      '100001': ADMIN_ROLES.SUPER_ADMIN,
      '100002': ADMIN_ROLES.OPS_ADMIN,
      '100003': ADMIN_ROLES.SUPPORT,
    },
    withdrawalCooldownHours: 24,
    withdrawalDailyCapStars: 5000,
    minBotBalanceStars: 200,
    twoStepConfirmEnabled: true,
    dailySummaryDmEnabled: true,
  },
  users: {
    flaggedIds: [],
    bannedIds: [],
  },
};

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadExtRules() {
  const saved = getJson(EXT_RULES_KEY, null);
  const base = deepClone(DEFAULT_EXT_RULES);
  if (!saved || typeof saved !== 'object') return base;
  for (const section of Object.keys(base)) {
    if (saved[section] && typeof saved[section] === 'object') {
      if (section === 'lobby' && Array.isArray(saved.lobby.posters)) {
        base.lobby = { ...base.lobby, ...saved.lobby, posters: saved.lobby.posters };
      } else if (section === 'security' && Array.isArray(saved.security.whitelistIds)) {
        base.security = {
          ...base.security,
          ...saved.security,
          whitelistIds: saved.security.whitelistIds,
          roleMap: { ...base.security.roleMap, ...(saved.security.roleMap || {}) },
        };
      } else if (section === 'tournaments') {
        base.tournaments = {
          ...base.tournaments,
          ...saved.tournaments,
          registrationCutPct: 10, // enforce locked 10%
          enabledTiers: { ...base.tournaments.enabledTiers, ...(saved.tournaments.enabledTiers || {}) },
          tierFeeOverrides: { ...base.tournaments.tierFeeOverrides, ...(saved.tournaments.tierFeeOverrides || {}) },
          presetsEnabled: { ...base.tournaments.presetsEnabled, ...(saved.tournaments.presetsEnabled || {}) },
        };
      } else if (section === 'shop') {
        base.shop = {
          ...base.shop,
          ...saved.shop,
          dismantleValues: { ...base.shop.dismantleValues, ...(saved.shop.dismantleValues || {}) },
        };
      } else if (section === 'auctions') {
        base.auctions = {
          ...base.auctions,
          ...saved.auctions,
          splitLabel: '90% ADMIN / 10% TREASURY', // enforce locked split
        };
      } else {
        base[section] = { ...base[section], ...saved[section] };
      }
    }
  }
  return base;
}

function saveExtRules(next) {
  next.tournaments.registrationCutPct = 10;
  next.auctions.splitLabel = '90% ADMIN / 10% TREASURY';
  setJson(EXT_RULES_KEY, next);
  return next;
}

export function getExtRules() {
  return loadExtRules();
}

export function getTugOfWarRules() {
  const t = AdminTunables.getTunables();
  return {
    pullCycles: t.pullCycles,
    pullWindowSec: t.pullWindowSec,
    calcSec: t.calcSec,
    dragAnimSec: t.dragAnimSec,
    resetSec: t.resetSec,
    needleSpeedMin: Math.min(t.needleSpeedMin, t.needleSpeedMax),
    needleSpeedMax: Math.max(t.needleSpeedMin, t.needleSpeedMax),
    needleSpeedChangeChance: t.needleSpeedChangeChance,
    greenZonePct: t.greenZonePct,
    goldZonePct: t.goldZonePct,
    yellowZonePct: t.yellowZonePct,
    pullScale: t.pullScale,
    fallDownMs: t.fallDownMs,
    maxTapsPerSec: t.maxTapsPerSec,
    earlyWinTravelPct: t.earlyWinTravelPct,
    teamSplit: t.teamSplit,
    eliminateRule: t.eliminateRule,
    eliminateBottomPct: t.eliminateBottomPct,
    spectatorsCheer: t.spectatorsCheer,
    teamColors: t.teamColors,
    customTeamAColor: t.customTeamAColor,
    customTeamBColor: t.customTeamBColor,
  };
}

export function getExtendedFeatureFlags() {
  const bridgeFlags = AdminBridge.getFeatureFlags();
  const ext = loadExtRules().flags;
  return {
    auctions: bridgeFlags.auctions,
    tournaments: bridgeFlags.tournaments,
    shop: bridgeFlags.shop,
    tonHybrid: bridgeFlags.tonHybrid,
    forceLowEnd: bridgeFlags.forceLowEnd,
    posters: Boolean(ext.posters),
    emotes: Boolean(ext.emotes),
  };
}

export function setGameTunable(key, rawValue, userId = null) {
  const auth = authorizeAdminAction('edit_tunables', userId);
  if (!auth.ok) return auth;
  const beforeAll = AdminTunables.getTunables();
  const before = beforeAll[key];
  const sanitized = sanitizeTunableValue(key, rawValue);
  if (sanitized === undefined) return { ok: false, reason: 'unknown_tunable' };
  const afterAll = AdminTunables.setTunable(key, sanitized);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'edit_rule',
    target: key,
    before,
    after: afterAll[key],
  });
  return { ok: true, key, value: afterAll[key], before, tunables: afterAll };
}

export function resetGameGroupDefaults(groupId, userId = null) {
  const auth = authorizeAdminAction('edit_tunables', userId);
  if (!auth.ok) return auth;
  const group = GAME_RULE_GROUPS[groupId];
  if (!group) return { ok: false, reason: 'unknown_group' };
  const before = {};
  const after = {};
  const cur = AdminTunables.getTunables();
  for (const field of group.fields) {
    before[field.key] = cur[field.key];
    const defVal = DEFAULT_TUNABLES[field.key];
    AdminTunables.setTunable(field.key, defVal);
    after[field.key] = defVal;
  }
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'reset_game_defaults',
    target: groupId,
    before,
    after,
  });
  return { ok: true, groupId, after };
}

export function updateExtSectionField(section, pathKey, value, userId = null) {
  const requiredPerm = section === 'flags' ? 'edit_flags' : section === 'auctions' ? 'manage_auctions' : section === 'tournaments' ? 'manage_tournaments' : 'edit_tunables';
  const auth = authorizeAdminAction(requiredPerm, userId);
  if (!auth.ok) return auth;

  if (section === 'flags' && Object.prototype.hasOwnProperty.call(DEFAULT_FEATURE_FLAGS, pathKey)) {
    return AdminBridge.setFeatureFlag(pathKey, Boolean(value), userId);
  }

  const ext = loadExtRules();
  if (!ext[section]) return { ok: false, reason: 'unknown_section' };

  // Hard-locked rules cannot be mutated
  if (section === 'tournaments' && pathKey === 'registrationCutPct') {
    return { ok: false, reason: 'locked_read_only' };
  }
  if (section === 'auctions' && pathKey === 'splitLabel') {
    return { ok: false, reason: 'locked_read_only' };
  }

  const parts = String(pathKey).split('.');
  let target = ext[section];
  for (let i = 0; i < parts.length - 1; i++) {
    if (!target[parts[i]] || typeof target[parts[i]] !== 'object') {
      target[parts[i]] = {};
    }
    target = target[parts[i]];
  }
  const leaf = parts[parts.length - 1];
  const before = target[leaf];
  target[leaf] = value;
  saveExtRules(ext);

  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: `edit_${section}`,
    target: `${section}.${pathKey}`,
    before,
    after: value,
  });
  return { ok: true, section, key: pathKey, before, after: value, rules: ext };
}

export function upsertLobbyPoster(poster, userId = null) {
  const auth = authorizeAdminAction('edit_tunables', userId);
  if (!auth.ok) return auth;
  const ext = loadExtRules();
  const clean = {
    id: poster.id || `poster_${Date.now().toString(36)}`,
    title: String(poster.title || 'ARENA EVENT').trim().toUpperCase().slice(0, 24),
    tagline: String(poster.tagline || 'PLAY NOW').trim().toUpperCase().slice(0, 32),
    color: /^#[0-9a-fA-F]{6}$/.test(String(poster.color || '').trim())
      ? String(poster.color).trim().toUpperCase()
      : '#FFB800',
    action: ['none', 'tournaments', 'auctions', 'shop', 'customize'].includes(poster.action)
      ? poster.action
      : 'none',
  };
  const idx = ext.lobby.posters.findIndex((p) => p.id === clean.id);
  const before = idx >= 0 ? { ...ext.lobby.posters[idx] } : null;
  if (idx >= 0) ext.lobby.posters[idx] = clean;
  else ext.lobby.posters.push(clean);
  saveExtRules(ext);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: idx >= 0 ? 'edit_poster' : 'add_poster',
    target: clean.id,
    before,
    after: clean,
  });
  return { ok: true, poster: clean, posters: ext.lobby.posters };
}

export function removeLobbyPoster(posterId, userId = null) {
  const auth = authorizeAdminAction('edit_tunables', userId);
  if (!auth.ok) return auth;
  const ext = loadExtRules();
  const before = ext.lobby.posters.find((p) => p.id === posterId) || null;
  if (!before) return { ok: false, reason: 'not_found' };
  ext.lobby.posters = ext.lobby.posters.filter((p) => p.id !== posterId);
  saveExtRules(ext);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'remove_poster',
    target: posterId,
    before,
    after: null,
  });
  return { ok: true, posters: ext.lobby.posters };
}

export function grantGoodwillClick(targetUserId, amountClick, reason = 'Goodwill', userId = null) {
  const auth = authorizeAdminAction('process_refund', userId);
  if (!auth.ok) return auth;
  const amount = Math.max(1, Math.min(5000, Math.round(Number(amountClick) || 0)));
  // In local preview mode, credit Economy balance directly
  const newBalance = Economy.addClick(amount, `Admin Goodwill (${targetUserId}): ${reason}`);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'grant_goodwill_click',
    target: String(targetUserId || 'local'),
    before: newBalance - amount,
    after: newBalance,
  });
  return { ok: true, amount, newBalance, targetUserId };
}

export function toggleUserStatus(targetUserId, kind = 'flagged', userId = null) {
  const auth = authorizeAdminAction('edit_flags', userId);
  if (!auth.ok) return auth;
  const id = String(targetUserId || '').trim();
  if (!id) return { ok: false, reason: 'invalid_user' };
  const ext = loadExtRules();
  const listKey = kind === 'banned' ? 'bannedIds' : 'flaggedIds';
  const set = new Set(ext.users[listKey]);
  const wasOn = set.has(id);
  if (wasOn) set.delete(id);
  else set.add(id);
  ext.users[listKey] = Array.from(set);
  saveExtRules(ext);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: wasOn ? `un${kind === 'banned' ? 'ban' : 'flag'}_user` : `${kind === 'banned' ? 'ban' : 'flag'}_user`,
    target: id,
    before: wasOn,
    after: !wasOn,
  });
  return { ok: true, userId: id, [kind]: !wasOn };
}

export function manageWhitelist(targetId, role = ADMIN_ROLES.OPS_ADMIN, remove = false, userId = null) {
  const auth = authorizeAdminAction('edit_flags', userId);
  if (!auth.ok) return auth;
  const id = String(targetId || '').trim();
  if (!id) return { ok: false, reason: 'invalid_id' };
  const ext = loadExtRules();
  const before = { inList: ext.security.whitelistIds.includes(id), role: ext.security.roleMap[id] || null };
  if (remove) {
    ext.security.whitelistIds = ext.security.whitelistIds.filter((x) => x !== id);
    delete ext.security.roleMap[id];
  } else {
    if (!ext.security.whitelistIds.includes(id)) ext.security.whitelistIds.push(id);
    ext.security.roleMap[id] = [ADMIN_ROLES.SUPER_ADMIN, ADMIN_ROLES.OPS_ADMIN, ADMIN_ROLES.SUPPORT].includes(role)
      ? role
      : ADMIN_ROLES.OPS_ADMIN;
  }
  saveExtRules(ext);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: remove ? 'whitelist_remove' : 'whitelist_upsert',
    target: id,
    before,
    after: remove ? null : { inList: true, role: ext.security.roleMap[id] },
  });
  return { ok: true, security: ext.security };
}

export function resetAllExtRulesToDefault(userId = null) {
  const auth = authorizeAdminAction('edit_tunables', userId);
  if (!auth.ok) return auth;
  const fresh = deepClone(DEFAULT_EXT_RULES);
  saveExtRules(fresh);
  recordAudit({
    adminId: auth.adminId,
    role: auth.role,
    action: 'reset_all_ext_rules',
    target: 'ext_rules',
    before: null,
    after: 'defaults',
  });
  return { ok: true, rules: fresh };
}

// ── Telegram Bot /admin inline-keyboard specification & dispatcher ────────────
export const ADMIN_BOT_SECTIONS = [
  { id: 'DASHBOARD', label: 'DASHBOARD', icon: 'shield' },
  { id: 'GAME_RULES', label: 'GAME RULES', icon: 'play' },
  { id: 'TUG_OF_WAR', label: 'TUG OF WAR', icon: 'bolt' },
  { id: 'TOURNAMENTS', label: 'TOURNAMENTS', icon: 'trophy' },
  { id: 'AUCTIONS', label: 'AUCTIONS', icon: 'star' },
  { id: 'SHOP', label: 'SHOP & ECON', icon: 'shop' },
  { id: 'LOBBY', label: 'LOBBY BLDG', icon: 'home' },
  { id: 'FLAGS', label: 'FLAGS', icon: 'eye' },
  { id: 'USERS', label: 'USERS', icon: 'profile' },
  { id: 'REFUNDS', label: 'REFUNDS', icon: 'recycle' },
  { id: 'AUDIT', label: 'AUDIT LOG', icon: 'save' },
  { id: 'SECURITY', label: 'SECURITY', icon: 'lock' },
];

export function buildTelegramAdminMenu(section = 'HOME') {
  if (section === 'HOME') {
    const rows = [];
    for (let i = 0; i < ADMIN_BOT_SECTIONS.length; i += 2) {
      rows.push(
        ADMIN_BOT_SECTIONS.slice(i, i + 2).map((s) => ({
          text: s.label,
          callback_data: `adm:nav:${s.id}`,
        }))
      );
    }
    return { text: 'PIXEL SQUID /admin Menu', reply_markup: { inline_keyboard: rows } };
  }

  if (section === 'TUG_OF_WAR') {
    const tow = getTugOfWarRules();
    return {
      text: 'TUG OF WAR RULES (applies next round)',
      reply_markup: {
        inline_keyboard: [
          [
            { text: `Cycles: ${tow.pullCycles} (−1)`, callback_data: `adm:step:pullCycles:-1` },
            { text: `(+1)`, callback_data: `adm:step:pullCycles:1` },
          ],
          [
            { text: `Window: ${tow.pullWindowSec}s (−1)`, callback_data: `adm:step:pullWindowSec:-1` },
            { text: `(+1)`, callback_data: `adm:step:pullWindowSec:1` },
          ],
          [
            { text: `Green: ${tow.greenZonePct}% (−0.5)`, callback_data: `adm:step:greenZonePct:-0.5` },
            { text: `(+0.5)`, callback_data: `adm:step:greenZonePct:0.5` },
          ],
          [
            { text: `Gold: ${tow.goldZonePct}% (−0.5)`, callback_data: `adm:step:goldZonePct:-0.5` },
            { text: `(+0.5)`, callback_data: `adm:step:goldZonePct:0.5` },
          ],
          [
            { text: `Cheer: ${tow.spectatorsCheer ? 'ON' : 'OFF'}`, callback_data: `adm:toggle:spectatorsCheer` },
            { text: `Reset Defaults`, callback_data: `adm:reset:tug_of_war` },
          ],
          [{ text: '← Back', callback_data: 'adm:nav:HOME' }],
        ],
      },
    };
  }

  return {
    text: `ADMIN: ${section}`,
    reply_markup: {
      inline_keyboard: [[{ text: '← Back to /admin', callback_data: 'adm:nav:HOME' }]],
    },
  };
}

/**
 * Executes a Telegram inline-keyboard callback string using the exact same
 * AdminRules / AdminBridge actions as the WebApp AdminBotPanel.
 */
export function handleTelegramAdminCallback(callbackData, userId = null) {
  const parts = String(callbackData || '').split(':');
  if (parts[0] !== 'adm') return { ok: false, reason: 'invalid_prefix' };
  const cmd = parts[1];
  if (cmd === 'nav') {
    const section = parts[2] || 'HOME';
    return { ok: true, action: 'nav', section, menu: buildTelegramAdminMenu(section) };
  }
  if (cmd === 'step') {
    const key = parts[2];
    const delta = Number(parts[3]);
    if (!Number.isFinite(delta)) return { ok: false, reason: 'invalid_delta' };
    const cur = Number(AdminTunables.getTunables()[key]);
    if (!Number.isFinite(cur)) return { ok: false, reason: 'unknown_key' };
    return setGameTunable(key, cur + delta, userId);
  }
  if (cmd === 'toggle') {
    const key = parts[2];
    const cur = AdminTunables.getTunables()[key];
    if (typeof cur !== 'boolean') return { ok: false, reason: 'not_boolean' };
    return setGameTunable(key, !cur, userId);
  }
  if (cmd === 'flag') {
    const flag = parts[2];
    const flags = getExtendedFeatureFlags();
    return updateExtSectionField('flags', flag, !flags[flag], userId);
  }
  if (cmd === 'reset') {
    return resetGameGroupDefaults(parts[2], userId);
  }
  return { ok: false, reason: 'unknown_command' };
}

export const AdminRules = {
  GAME_RULE_GROUPS,
  DEFAULT_EXT_RULES,
  ADMIN_BOT_SECTIONS,
  getExtRules,
  getTugOfWarRules,
  getExtendedFeatureFlags,
  setGameTunable,
  resetGameGroupDefaults,
  updateExtSectionField,
  upsertLobbyPoster,
  removeLobbyPoster,
  grantGoodwillClick,
  toggleUserStatus,
  manageWhitelist,
  resetAllExtRulesToDefault,
  buildTelegramAdminMenu,
  handleTelegramAdminCallback,
};
