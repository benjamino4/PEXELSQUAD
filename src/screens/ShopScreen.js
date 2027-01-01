/**
 * ShopScreen.js — Expanded 8-Tab Telegram Stars (XTR) Shop:
 *   [ FEATURED ] [ BODIES ] [ MASKS ] [ ACCESSORIES ] [ TRAILS ] [ EMOTES ] [ BANNERS ] [ BUNDLES ]
 *
 * Features:
 *   - Daily rotating Featured (1 bundle + 2 discounted items) with UTC countdown
 *   - Daily Deal (1 random rare/epic at 25% off, 24h UTC)
 *   - Weekend Offer (1 legendary discounted, Fri-Sun UTC)
 *   - 6 Emote sub-filters (Waiting / Victory / Elimination / Taunt / GG / Spectator)
 *   - Wishlist heart icon on every item
 *   - Bundles with crossed-out original price + "% OFF" pixel badge
 *   - Tapping any item opens ItemDetailModal (Buy / Equip / Gift +20% / Dismantle / Wishlist)
 */

import { renderRefundRulesHtml } from '../config/tiers.js';
import {
  BUNDLES,
  getMsUntilNextUtcMidnight,
  resolveBundleItems,
} from '../data/bundles.js';
import {
  EMOTE_CONTEXTS,
  getAllBanners,
  getAllEmotes,
  getItemById,
  getItemsBySlot,
  getRarityMeta,
} from '../data/items.js';
import {
  NUMBER_ITEMS,
  NUMBER_SUB_FILTERS,
  PLATE_STYLE_ITEMS,
} from '../data/numbers.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { bakeEmoteFrame } from '../engine/EmotePlayer.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { ShopState } from '../state/ShopState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createShopInvoiceLink, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { startCountdownTimer } from '../ui/CountdownTimer.js';
import { openItemDetailModal } from '../ui/ItemDetailModal.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { getRarityClass, renderBannerBar, renderRarityBadge, renderRarityCornerPips } from '../ui/RarityFrame.js';
import { showToast } from '../ui/Toast.js';

const SHOP_TABS = [
  { id: 'featured', label: 'FEATURED', icon: 'sparkle' },
  { id: 'numbers', label: 'NUMBERS', icon: 'tag' },
  { id: 'body', label: 'BODIES', icon: 'shirt' },
  { id: 'mask', label: 'MASKS', icon: 'mask' },
  { id: 'accessory', label: 'ACCESSORIES', icon: 'crown' },
  { id: 'trail', label: 'TRAILS', icon: 'trail' },
  { id: 'emotes', label: 'EMOTES', icon: 'fire' },
  { id: 'banner', label: 'BANNERS', icon: 'banner' },
  { id: 'bundles', label: 'BUNDLES', icon: 'bundle' },
];

export function ShopScreen(container, nav, params = {}) {
  let activeTab = SHOP_TABS.some((t) => t.id === params.tab) ? params.tab : 'featured';
  let activeEmoteCtx = 'emote_waiting';
  let activeNumSub = 'iconic';
  let stopTimer = null;

  const clearTimers = () => {
    if (stopTimer) {
      stopTimer();
      stopTimer = null;
    }
  };

  const buyBundle = async (bundle) => {
    const inv = createShopInvoiceLink(bundle.id, bundle.priceStars);
    const pay = await openStarsInvoiceModal({
      label: bundle.name,
      amountStars: bundle.priceStars,
      description: bundle.desc,
      invoiceUrl: inv.invoiceUrl,
      type: 'bundle',
      targetId: bundle.id,
    });
    if (!pay.ok) {
      TelegramBridge.haptic('warning');
      showToast('PAYMENT CANCELLED', 'error');
      return;
    }
    const res = ShopState.buyBundleWithStars(bundle.id, pay.chargeId);
    if (!res.ok) {
      TelegramBridge.haptic('error');
      showToast(
        res.reason === 'already_purchased' ? 'STARTER PACK ALREADY OWNED' : 'BUNDLE FAILED',
        'error'
      );
      return;
    }
    TelegramBridge.haptic('success');
    showToast(`UNLOCKED ${bundle.name}!`, 'gold');
    if (res.completedSets?.length) {
      for (const s of res.completedSets) {
        showToast(`SET COMPLETE: ${s.name} (+${s.rewardClick} $CLICK)`, 'gold');
      }
    }
    renderShop();
  };

  const renderTileHtml = (item, priceOverride = null, discountPct = 0) => {
    const owned = Inventory.isOwned(item.id);
    const invEqNum = Inventory.getEquippedNumber();
    const equipped =
      item.slot === 'number_unlock'
        ? item.isRangeUnlock
          ? Inventory.isCustomRangeUnlocked()
          : invEqNum.numberCode === item.numberCode
        : Inventory.getEquippedId(item.slot) === item.id;
    const wishlisted = Inventory.isWishlisted(item.id);
    const rarity = getRarityMeta(item.rarity);
    const isEmote = item.slot.startsWith('emote_');
    const isBanner = item.slot === 'banner';
    const price = priceOverride !== null ? priceOverride : item.priceStars;
    const hasDiscount = discountPct > 0 && price < item.priceStars;

    return `
      <div class="item-tile ${getRarityClass(item.rarity)} ${equipped ? 'is-equipped' : ''}" data-shop-open="${item.id}" data-price-override="${priceOverride ?? ''}" data-testid="buy-${item.id}">
        ${renderRarityCornerPips()}
        <div class="item-tile-top">
          ${hasDiscount ? `<span class="discount-badge">-${discountPct}%</span>` : `<span class="rarity-pill rarity-pill--${rarity.id}">${rarity.label}</span>`}
          <button type="button" class="item-tile-wish" data-shop-wish="${item.id}" aria-label="Wishlist">
            ${renderPixelIcon('heart', wishlisted ? '#FF2D7A' : '#4E5D80', 14)}
          </button>
        </div>
        <div class="item-tile-preview ${isBanner ? 'item-tile-preview--banner' : ''}">
          ${
            isBanner
              ? renderBannerBar(item, 'PLAYER', 42, { compact: true })
              : isEmote
              ? `<canvas class="pixelated" width="64" height="64" data-shop-emote="${item.id}"></canvas>`
              : `<canvas class="pixelated" width="64" height="64" data-shop-cv="${item.id}"></canvas>`
          }
          ${owned ? '' : `<span class="item-tile-lock">${renderPixelIcon('lock', '#FFB800', 12)}</span>`}
        </div>
        <div class="item-tile-name">${item.name}</div>
        <div class="item-tile-foot">
          ${
            equipped
              ? `<span class="item-tile-badge item-tile-badge--equipped">${item.isRangeUnlock ? 'UNLOCKED' : 'EQUIPPED'}</span>`
              : owned
              ? `<span class="item-tile-badge item-tile-badge--owned">OWNED</span>`
              : item.eventOnly
              ? `<span class="item-tile-badge" style="background:#2A164A;color:#D8B4FE;">EVENT ONLY</span>`
              : price === 0
              ? `<button type="button" class="px-btn px-btn--green item-tile-buybtn" style="width:100%;">FREE</button>`
              : `<span style="color:#FFE066;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;">
                   ${hasDiscount ? `<span class="price-strike">${item.priceStars}</span>` : ''}
                   ${renderPixelIcon('star', '#FFB800', 12)}${price}
                 </span>
                 <button type="button" class="px-btn px-btn--gold item-tile-buybtn">BUY</button>`
          }
        </div>
      </div>
    `;
  };

  const renderBundleCard = (bundle, testIdSuffix = '') => {
    const st = ShopState.getState();
    const lockedOut = bundle.oneTime && st.starterPurchased;
    const included = resolveBundleItems(bundle);
    const orig = bundle.displayOriginalStars || bundle.originalStars;
    return `
      <div class="bundle-card ${getRarityClass(bundle.rarity)}" data-testid="bundle-${bundle.id}${testIdSuffix}">
        ${renderRarityCornerPips()}
        <div class="bundle-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${renderRarityBadge(bundle.rarity)}
            <span class="discount-badge">${bundle.discountPct}% OFF</span>
          </div>
          <span class="mono" style="font-size:10px;font-weight:700;color:#FFE066;">${bundle.badge}</span>
        </div>
        <div class="bundle-title">${bundle.name}</div>
        <div class="bundle-desc">${bundle.desc}</div>
        <div class="bundle-items-row">
          ${included.map((it) => `<span class="bundle-chip">${it.name}</span>`).join('')}
          ${bundle.bonusClick > 0 ? `<span class="bundle-chip" style="color:#00E5FF;">+${bundle.bonusClick} $CLICK</span>` : ''}
          ${bundle.vouchers > 0 ? `<span class="bundle-chip" style="color:#FFE066;">+${bundle.vouchers} VOUCHER</span>` : ''}
        </div>
        <div class="bundle-foot">
          <div style="display:inline-flex;align-items:center;gap:8px;">
            <span class="price-strike">${orig}</span>
            <span class="bundle-price-big">
              ${renderPixelIcon('star', '#FFB800', 16)} ${bundle.priceStars}
            </span>
          </div>
          <button
            type="button"
            class="px-btn ${lockedOut ? '' : 'px-btn--gold'} bundle-buy-btn"
            data-buy-bundle="${bundle.id}"
            ${lockedOut ? 'disabled' : ''}
          >
            ${lockedOut ? 'CLAIMED' : 'BUY PACK'}
          </button>
        </div>
      </div>
    `;
  };

  const renderShop = () => {
    clearTimers();
    const featured = ShopState.getFeatured();
    const dailyDeal = ShopState.getDailyDeal();
    const weekend = ShopState.getWeekendOffer();

    let bodyHtml = '';
    if (activeTab === 'featured') {
      bodyHtml = `
        <div class="shop-rot-bar">
          <span class="shop-section-title">
            ${renderPixelIcon('sparkle', '#FFE066', 14)}
            <span>DAILY ROTATION</span>
          </span>
          <span class="deal-countdown" id="shopUtcCountdown">
            ${renderPixelIcon('clock', '#FFB800', 12)} <span id="shopUtcTime">ENDS IN --:--:--</span>
          </span>
        </div>
        ${renderBundleCard(featured.bundle, '-feat')}
        <div class="shop-section-head">
          <span class="shop-section-title">${renderPixelIcon('fire', '#FF2D7A', 14)} DAILY DEALS</span>
          <span class="shop-section-sub">25% OFF · ${dailyDeal.label}</span>
        </div>
        <div class="inv-grid inv-grid--deals">
          ${renderTileHtml(dailyDeal.item, dailyDeal.priceStars, dailyDeal.discountPct)}
          ${featured.items[0] ? renderTileHtml(featured.items[0].item, featured.items[0].priceStars, featured.items[0].discountPct) : ''}
        </div>
        ${
          weekend
            ? `<div class="shop-section-head">
                 <span class="shop-section-title">${renderPixelIcon('crown', '#FFB800', 14)} WEEKEND OFFER</span>
                 <span class="shop-section-sub">FRI–SUN · LEGENDARY</span>
               </div>
               <div class="inv-grid inv-grid--deals">
                 ${renderTileHtml(weekend.item, weekend.priceStars, weekend.discountPct)}
                 ${featured.items[1] ? renderTileHtml(featured.items[1].item, featured.items[1].priceStars, featured.items[1].discountPct) : ''}
               </div>`
            : featured.items[1]
            ? `<div class="shop-section-head">
                 <span class="shop-section-title">${renderPixelIcon('star', '#FFB800', 14)} FEATURED PICK</span>
                 <span class="shop-section-sub">20% OFF</span>
               </div>
               <div class="inv-grid inv-grid--deals">
                 ${renderTileHtml(featured.items[1].item, featured.items[1].priceStars, featured.items[1].discountPct)}
               </div>`
            : ''
        }
      `;
    } else if (activeTab === 'numbers') {
      const subTabs = `<div class="px-subtab-strip" aria-label="Number Filters">
        ${NUMBER_SUB_FILTERS.map(
          (f) => `<button type="button" class="px-subtab-btn ${activeNumSub === f.id ? 'is-active' : ''}" data-shop-num-sub="${f.id}" data-testid="shop-num-sub-${f.id}">${f.label}</button>`
        ).join('')}
      </div>`;

      if (activeNumSub === 'bundles') {
        const numBundles = BUNDLES.filter((b) => b.id === 'bundle_champ_number' || b.itemIds.some((id) => id.startsWith('num_') || id.startsWith('plate_')));
        bodyHtml = `${subTabs}${numBundles.map((b) => renderBundleCard(b)).join('')}`;
      } else {
        const list =
          activeNumSub === 'plate'
            ? PLATE_STYLE_ITEMS.filter((p) => p.priceStars > 0)
            : activeNumSub === 'iconic'
            ? NUMBER_ITEMS.filter((n) => n.subType === 'iconic' || n.subType === 'seasonal')
            : activeNumSub === 'lucky'
            ? NUMBER_ITEMS.filter((n) => n.subType === 'lucky')
            : NUMBER_ITEMS.filter((n) => n.subType === 'range');
        bodyHtml = `
          ${subTabs}
          <div class="inv-grid" data-testid="shop-list">
            ${list.map((it) => renderTileHtml(it)).join('')}
          </div>
          <div class="mono" style="font-size:10px;color:#8F9BBF;text-align:center;margin-top:6px;">
            FREE NUMBERS: 01–99 · DUPLICATE NUMBERS ALLOWED (PLATE = RARITY)
          </div>
        `;
      }
    } else if (activeTab === 'bundles') {
      bodyHtml = BUNDLES.map((b) => renderBundleCard(b)).join('');
    } else {
      const list =
        activeTab === 'emotes'
          ? getAllEmotes(activeEmoteCtx)
          : activeTab === 'banner'
          ? getAllBanners()
          : getItemsBySlot(activeTab);

      const subTabs =
        activeTab === 'emotes'
          ? `<div class="px-subtab-strip" aria-label="Emote Context Filters">
               ${EMOTE_CONTEXTS.map(
                 (c) => `<button type="button" class="px-subtab-btn ${activeEmoteCtx === c.id ? 'is-active' : ''}" data-shop-emote-ctx="${c.id}">${c.label}</button>`
               ).join('')}
             </div>`
          : '';

      bodyHtml = `
        ${subTabs}
        <div class="inv-grid" data-testid="shop-list">
          ${list.filter((it) => it.priceStars > 0).map((it) => renderTileHtml(it)).join('')}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="arcade-container">
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnShopBack">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">SHOP</h2>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="px-btn" id="btnShopToInv" style="min-height:40px;padding:6px 10px;" aria-label="Inventory">
              ${renderPixelIcon('backpack', '#00B86B', 16)}
            </button>
            ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance(), 'shop-balance')}
          </div>
        </div>

        <div class="px-tab-strip" role="tablist" aria-label="Shop Categories">
          ${SHOP_TABS.map((t) => {
            const isAct = activeTab === t.id;
            return `<button type="button" class="px-tab-btn ${isAct ? 'is-active' : ''}" data-shop-tab="${t.id}" data-testid="shop-tab-${t.id}">
              ${renderPixelIcon(t.icon, isAct ? '#0B0E14' : '#FFE066', 14)}
              <span>${t.label}</span>
            </button>`;
          }).join('')}
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">${bodyHtml}</div>

        <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
          ${renderRefundRulesHtml()}
          <button type="button" class="px-btn" id="btnShopReportIssue" style="min-height:44px;font-size:10px;">
            ${renderPixelIcon('warning', '#FFB800', 14)}
            <span>REPORT AN ISSUE</span>
          </button>
        </div>
      </div>
    `;

    // Countdown timer (single 1/sec interval)
    const timeEl = container.querySelector('#shopUtcTime');
    if (timeEl) {
      stopTimer = startCountdownTimer(timeEl, () => getMsUntilNextUtcMidnight(), {
        prefix: 'ENDS IN ',
        onExpire: () => renderShop(),
      });
    }

    // Paint preview canvases (character + number/plate styles)
    container.querySelectorAll('[data-shop-cv]').forEach((cv) => {
      const item = getItemById(cv.dataset.shopCv);
      const ctx = cv.getContext('2d');
      if (!item || !ctx) return;
      const cfg = { ...GameState.character };
      if (item.slot === 'body') cfg.bodyColor = item.value;
      else if (item.slot === 'mask') cfg.mask = item.value;
      else if (item.slot === 'accessory') cfg.accessory = item.value;
      else if (item.slot === 'trail') cfg.trail = item.value;
      else if (item.slot === 'number_plate') cfg.plateStyle = item.plateStyle;
      else if (item.slot === 'number_unlock') {
        cfg.number = item.numberValue || cfg.number;
        cfg.numberCode = item.numberCode || null;
      }
      ctx.clearRect(0, 0, cv.width, cv.height);
      renderCharacter(ctx, cfg, 0, 0, 4, { facing: 'down', showNumber: true });
    });

    // Paint real baked pixel emote sprite previews
    container.querySelectorAll('[data-shop-emote]').forEach((cv) => {
      const item = getItemById(cv.dataset.shopEmote);
      const ctx = cv.getContext('2d');
      if (!item || !ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const frame = bakeEmoteFrame(item, Math.min(1, (item.frames?.length || 1) - 1), GameState.character, 'down');
      if (frame) {
        ctx.drawImage(frame, 0, 0, cv.width, cv.height);
      }
    });

    container.querySelector('#btnShopBack').onclick = () => nav.go('home');
    container.querySelector('#btnShopToInv').onclick = () => nav.go('inventory');
    const reportBtn = container.querySelector('#btnShopReportIssue');
    if (reportBtn) {
      reportBtn.onclick = () => {
        const ticket = `tkt_${Date.now().toString(36)}`;
        Economy.recordTransaction({
          type: 'support_issue',
          currency: 'XTR',
          amount: 0,
          desc: `Shop issue reported (${ticket})`,
        });
        showToast(`TICKET ${ticket} LOGGED`, 'info');
      };
    }

    container.querySelectorAll('[data-shop-tab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.dataset.shopTab;
        TelegramBridge.haptic('light');
        renderShop();
      };
    });

    container.querySelectorAll('[data-shop-num-sub]').forEach((btn) => {
      btn.onclick = () => {
        activeNumSub = btn.dataset.shopNumSub;
        TelegramBridge.haptic('light');
        renderShop();
      };
    });

    container.querySelectorAll('[data-shop-emote-ctx]').forEach((btn) => {
      btn.onclick = () => {
        activeEmoteCtx = btn.dataset.shopEmoteCtx;
        TelegramBridge.haptic('light');
        renderShop();
      };
    });

    container.querySelectorAll('[data-shop-wish]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const res = Inventory.toggleWishlist(btn.dataset.shopWish);
        TelegramBridge.haptic('light');
        showToast(res.wishlisted ? 'ADDED TO WISHLIST' : 'REMOVED FROM WISHLIST', 'info');
        renderShop();
      };
    });

    container.querySelectorAll('[data-shop-open]').forEach((tile) => {
      tile.onclick = () => {
        const overrideStr = tile.dataset.priceOverride;
        const priceOverride = overrideStr !== '' ? Number(overrideStr) : null;
        openItemDetailModal(tile.dataset.shopOpen, {
          priceOverride,
          onChange: () => renderShop(),
        });
      };
    });

    container.querySelectorAll('[data-buy-bundle]').forEach((btn) => {
      btn.onclick = () => {
        const bundle = BUNDLES.find((b) => b.id === btn.dataset.buyBundle);
        if (bundle) buyBundle(bundle);
      };
    });
  };

  return {
    mount() {
      renderShop();
    },
    unmount() {
      clearTimers();
    },
  };
}
