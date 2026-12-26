/**
 * inventory.test.js — Unit tests for Inventory, Loadouts, Paid Emotes,
 * Expanded Stars Shop, Gift-From-Store (+20%), Dismantle, Sets, and Reward Rules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BUNDLES,
  getDailyDeal,
  getDailyFeatured,
  getWeekendOffer,
} from '../src/data/bundles.js';
import {
  ALL_ITEMS,
  DISMANTLE_VALUES,
  EMOTE_CONTEXTS,
  getGiftPriceStars,
  getSetMembers,
  INVENTORY_SLOTS,
  STARTER_EQUIPPED,
} from '../src/data/items.js';
import { createEmotePlayer, MAX_CONCURRENT_EMOTES } from '../src/engine/EmotePlayer.js';
import { Economy } from '../src/state/Economy.js';
import { Inventory } from '../src/state/Inventory.js';
import { ShopState } from '../src/state/ShopState.js';
import { formatRemainingHMS } from '../src/ui/CountdownTimer.js';
import { TournamentManager } from '../src/tournament/TournamentManager.js';
import { TournamentStore } from '../src/tournament/TournamentStore.js';
import { setBotStarsBalance } from '../src/tournament/TelegramStars.js';

import { EMOTES } from '../src/data/emotes.js';
import { NUMBER_ITEMS, PLATE_STYLE_ITEMS } from '../src/data/numbers.js';
import { clampLobbyPos, getCountdownColorPhase, LOBBY_FLOOR_BOUNDS } from '../src/ui/InteractiveLobbyWorld.js';
import {
  formatPlayerNumber,
  getSpriteCacheKey,
  validateCharacterConfig,
} from '../src/engine/CharacterEngine.js';

test('Inventory initializes all 12 slots with starter defaults & schemaVersion 2', () => {
  const inv = Inventory.resetToStarter();
  assert.equal(inv.schemaVersion, 2);
  assert.equal(INVENTORY_SLOTS.length, 12);
  assert.equal(EMOTE_CONTEXTS.length, 6);
  assert.equal(inv.equipped.number_plate, 'plate_plain');
  assert.equal(inv.equippedNumber, 42);

  assert.equal(inv.equipped.body, STARTER_EQUIPPED.body);
  assert.equal(inv.equipped.mask, STARTER_EQUIPPED.mask);
  assert.equal(inv.equipped.accessory, STARTER_EQUIPPED.accessory);
  assert.equal(inv.equipped.trail, STARTER_EQUIPPED.trail);
  assert.equal(inv.equipped.emote_waiting, STARTER_EQUIPPED.emote_waiting);
  assert.equal(inv.equipped.emote_victory, STARTER_EQUIPPED.emote_victory);
  assert.equal(inv.equipped.banner, STARTER_EQUIPPED.banner);

  assert.equal(Inventory.isOwned('body_green'), true);
  assert.equal(Inventory.isOwned('suit_gold'), false);
  assert.ok(ALL_ITEMS.length >= 40);
});

test('Inventory supports 3 loadout presets (save, apply, rename, delete)', () => {
  Inventory.resetToStarter();
  Inventory.grantItem('body_pink', { allowDuplicate: false });
  Inventory.equipItem('body_pink');

  Inventory.saveLoadoutPreset(0, 'Guard Kit');
  assert.equal(Inventory.getLoadouts().length, 3);
  assert.equal(Inventory.getLoadouts()[0].name, 'Guard Kit');

  Inventory.equipItem('body_green');
  assert.equal(Inventory.getEquippedId('body'), 'body_green');

  const applied = Inventory.applyLoadoutPreset(0);
  assert.equal(applied.ok, true);
  assert.equal(Inventory.getEquippedId('body'), 'body_pink');

  Inventory.renameLoadoutPreset(0, 'Pink Ops');
  assert.equal(Inventory.getLoadouts()[0].name, 'Pink Ops');

  Inventory.deleteLoadoutPreset(0);
  assert.equal(Inventory.getLoadouts()[0].equipped, null);
});

test('Gift-From-Store charges exact +20% surcharge and logs Vault transactions', () => {
  Inventory.resetToStarter();
  assert.equal(getGiftPriceStars(30, 20), 36);
  assert.equal(getGiftPriceStars(15, 20), 18);

  const res = ShopState.giftItemToFriend('emote_wait_nervous', 'PixelViper', 'chg_gift_1'); // 30 + 20% = 36
  assert.equal(res.ok, true);
  assert.equal(res.basePrice, 30);
  assert.equal(res.surchargeStars, 6);
  assert.equal(res.totalStars, 36);
  assert.equal(res.handle, '@PixelViper');
  assert.equal(res.chargeId, 'chg_gift_1');

  const tx = Inventory.getTransactions()[0];
  assert.equal(tx.type, 'gift_purchase');
  assert.equal(tx.currency, 'stars');
  assert.equal(tx.amount, -36);
});

test('Duplicate dismantling awards $CLICK by rarity and set completion grants +30 $CLICK once', () => {
  Inventory.resetToStarter();
  Economy.setBalance(0);
  assert.deepEqual(DISMANTLE_VALUES, { common: 5, rare: 10, epic: 15, legendary: 20 });

  // Grant item twice -> duplicate stack = 1
  Inventory.grantItem('body_red', { allowDuplicate: true });
  const dup = Inventory.grantItem('body_red', { allowDuplicate: true });
  assert.equal(dup.isDuplicate, true);

  const dis = Inventory.dismantleItem('body_red');
  assert.equal(dis.ok, true);
  assert.equal(dis.clickReward, 10);
  assert.equal(Economy.getBalance(), 10);

  // Complete green set
  const greenMembers = getSetMembers('green');
  for (const m of greenMembers) {
    Inventory.grantItem(m.id, { allowDuplicate: false });
  }
  assert.equal(Inventory.getCompletedSets().includes('green'), true);
  assert.ok(Economy.getBalance() >= 40);
});

test('EmotePlayer enforces 5s cooldown, max 10 concurrent emotes, and hide-emotes filter', () => {
  Inventory.setHideEmotes(false);
  const ep = createEmotePlayer();
  const t0 = 1_000_000;

  // 5s cooldown on taunt
  assert.equal(ep.play('local', 'emote_taunt_point', { isLocal: true, now: t0, enforceCooldown: true }).ok, true);
  assert.equal(ep.play('local', 'emote_taunt_point', { isLocal: true, now: t0 + 2000, enforceCooldown: true }).reason, 'cooldown');
  assert.equal(ep.play('local', 'emote_taunt_point', { isLocal: true, now: t0 + 5100, enforceCooldown: true }).ok, true);

  // Max 10 concurrent cap
  for (let i = 0; i < 15; i++) {
    ep.play(`bot_${i}`, 'emote_wait_wave', { isLocal: false, now: t0 });
  }
  assert.ok(ep.getActiveCount(t0) <= MAX_CONCURRENT_EMOTES);

  // Hide emotes hides others but keeps local visible
  Inventory.setHideEmotes(true);
  assert.equal(ep.play('other_bot', 'emote_gg_basic', { isLocal: false, now: t0 }).reason, 'hidden_by_setting');
  assert.ok(ep.getActiveEntry('local', t0) !== null);
  Inventory.setHideEmotes(false);
});

test('Bundles, daily deals, weekend offers, and custom host zero-$CLICK reward rule work', () => {
  Inventory.resetToStarter();
  Economy.setBalance(0);
  assert.equal(BUNDLES.length, 5);

  const starter = ShopState.buyBundleWithStars('bundle_starter', 'chg_starter_1');
  assert.equal(starter.ok, true);
  assert.equal(starter.bonusClick, 50);
  assert.equal(Inventory.isOwned('body_red'), true);
  assert.equal(Inventory.isOwned('trail_cyan'), true);
  assert.equal(Inventory.isOwned('emote_gg_basic'), true);

  const champ = ShopState.buyBundleWithStars('bundle_champion');
  assert.equal(champ.ok, true);
  assert.equal(Inventory.getVouchers(), 1);

  assert.ok(getDailyFeatured(new Date('2026-12-26T12:00:00Z')).bundle);
  assert.equal(getDailyDeal(new Date('2026-12-26T12:00:00Z')).discountPct, 25);
  assert.ok(getWeekendOffer(new Date('2026-12-26T12:00:00Z')) !== null); // Saturday UTC
  assert.equal(getWeekendOffer(new Date('2026-12-22T12:00:00Z')), null); // Tuesday UTC
  assert.equal(formatRemainingHMS(3661000), '01:01:01');

  // Custom host tournament MUST NOT reward $CLICK
  TournamentStore.resetToSeed();
  Economy.setBalance(0);
  setBotStarsBalance(10000);
  TournamentManager.startTournament('SQD101');
  TournamentManager.handleArenaRoundComplete({ survived: true, rank: 1, survivorsCount: 8, survivedSeconds: 15 });
  const end = TournamentManager.handleArenaRoundComplete({ survived: true, rank: 1, survivorsCount: 4, survivedSeconds: 18 });
  assert.equal(end.finished, true);
  assert.equal(end.results.isAdminOfficial, false);
  assert.ok(end.results.localPrize > 0);
  assert.equal(Economy.getBalance(), 0); // ZERO $CLICK from custom host tournament
});

test('Real animated pixel emotes have multi-frame on-body poses, spriteSheetKey, and zero floating rects or text labels', () => {
  assert.ok(EMOTES.length >= 29);
  for (const em of EMOTES) {
    assert.ok(Array.isArray(em.frames) && em.frames.length >= 2, `${em.id} needs >=2 frames`);
    assert.equal(em.frameCount, em.frames.length);
    assert.ok(em.frameDurationMs >= 80);
    assert.ok(typeof em.spriteSheetKey === 'string' && em.spriteSheetKey.length > 0);
    assert.equal(em.label, undefined, `${em.id} must not be text-only`);
    for (const f of em.frames) {
      assert.equal(f.rects, undefined, `${em.id} must not have detached floating rects`);
      const hasPose = 'leftArm' in f || 'rightArm' in f || 'legs' in f || 'fallStage' in f;
      assert.equal(hasPose, true, `${em.id} frame must describe an on-body pose`);
    }
  }
  const waitWave = EMOTES.find((e) => e.id === 'emote_wait_wave');
  const vicCrown = EMOTES.find((e) => e.id === 'emote_vic_crown');
  assert.equal(waitWave.loop, true);
  assert.equal(vicCrown.loop, false);
});

test('Number & Number-Plate monetization, range unlock, bundle, dismantle, and loadouts', () => {
  Inventory.resetToStarter();
  Economy.setBalance(0);

  assert.equal(PLATE_STYLE_ITEMS.length, 6);
  assert.ok(NUMBER_ITEMS.some((n) => n.numberCode === '001' && n.priceStars === 100));
  assert.ok(NUMBER_ITEMS.some((n) => n.numberCode === '456' && n.priceStars === 80));
  assert.ok(NUMBER_ITEMS.some((n) => n.numberCode === 'S01' && n.eventOnly === true));

  // Free 1-99 allowed; 100-999 locked until num_range_999 owned
  assert.equal(Inventory.setEquippedNumber(77, null).ok, true);
  assert.equal(Inventory.setEquippedNumber(456, null).reason, 'locked_range');

  // Buy Champion Number Pack (#456 + Gold Plate + Crown Pose)
  const pack = ShopState.buyBundleWithStars('bundle_champ_number');
  assert.equal(pack.ok, true);
  assert.equal(Inventory.isNumberCodeOwned('456'), true);
  assert.equal(Inventory.isOwned('plate_gold'), true);
  assert.equal(Inventory.isOwned('emote_vic_crown'), true);

  // Equip #456 + Gold plate and save to preset 1
  Inventory.equipItem('num_456');
  Inventory.equipItem('plate_gold');
  Inventory.saveLoadoutPreset(1, 'Finalist');
  assert.equal(Inventory.getEquippedNumber().numberCode, '456');
  assert.equal(Inventory.getEquippedNumber().plateStyle, 'gold');

  // CharacterEngine validates & caches plateStyle + numberCode
  const cfg = validateCharacterConfig({ number: 456, numberCode: 'S01', plateStyle: 'mythic' });
  assert.equal(formatPlayerNumber(cfg.number, cfg.numberCode), 'S01');
  assert.notEqual(
    getSpriteCacheKey({ number: 42, plateStyle: 'plain' }),
    getSpriteCacheKey({ number: 42, plateStyle: 'gold' })
  );

  // Duplicate plate style dismantles into $CLICK
  Inventory.grantItem('plate_gold', { allowDuplicate: true });
  const dis = Inventory.dismantleItem('plate_gold');
  assert.equal(dis.ok, true);
  assert.equal(dis.clickReward, 20);

  // Reset to plain + #12, then restore preset 1
  Inventory.equipItem('plate_plain');
  Inventory.setEquippedNumber(12, null);
  Inventory.applyLoadoutPreset(1);
  assert.equal(Inventory.getEquippedNumber().numberCode, '456');
  assert.equal(Inventory.getEquippedNumber().plateStyle, 'gold');

  // Interactive lobby world pure helpers
  const clamped = clampLobbyPos(-50, 9999);
  assert.equal(clamped.x, LOBBY_FLOOR_BOUNDS.minX);
  assert.equal(clamped.y, LOBBY_FLOOR_BOUNDS.maxY);
  assert.equal(getCountdownColorPhase(14, 15).phase, 'green');
  assert.equal(getCountdownColorPhase(7, 15).phase, 'yellow');
  assert.equal(getCountdownColorPhase(3, 15).phase, 'red');
});

