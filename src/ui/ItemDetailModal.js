/**
 * ItemDetailModal.js — Chunky pixel Item Detail Modal with 8x animated preview,
 * rarity frame, slot/category/name/description, "How to get" line, Owned/Locked/Equipped
 * state, and action buttons:
 *   BUY FOR ⭐ X | EQUIP / UNEQUIP | GIFT TO FRIEND (⭐ X+20%) | DISMANTLE | PREVIEW | WISHLIST
 */

import {
  DISMANTLE_VALUES,
  getGiftPriceStars,
  getItemById,
  getRarityMeta,
  GIFT_SURCHARGE_PCT,
  SETS,
} from '../data/items.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { ShopState } from '../state/ShopState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import {
  createNumberInvoiceLink,
  createShopInvoiceLink,
  openStarsInvoiceModal,
} from '../tournament/TelegramStars.js';
import { startEmotePreviewLoop } from './EmotePreview.js';
import { openGiftItemModal } from './GiftItemModal.js';
import { renderPixelIcon } from './PixelIcons.js';
import { getRarityClass, renderBannerBar, renderRarityBadge, renderRarityCornerPips } from './RarityFrame.js';
import { showToast } from './Toast.js';

function getPreviewCharacterForItem(item) {
  const base = { ...GameState.character };
  if (item.slot === 'body') base.bodyColor = item.value;
  else if (item.slot === 'mask') base.mask = item.value;
  else if (item.slot === 'accessory') base.accessory = item.value;
  else if (item.slot === 'trail') base.trail = item.value;
  else if (item.slot === 'number_plate') base.plateStyle = item.plateStyle;
  else if (item.slot === 'number_unlock') {
    base.number = item.numberValue || base.number;
    base.numberCode = item.numberCode || null;
  }
  return base;
}

export function openItemDetailModal(itemOrId, options = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const item = typeof itemOrId === 'string' ? getItemById(itemOrId) : itemOrId;
  if (!item) return;

  let stopLoop = null;
  let previewMode = true; // toggles between item preview and current equipped

  const cleanupLoop = () => {
    if (stopLoop) {
      stopLoop();
      stopLoop = null;
    }
  };

  const render = () => {
    cleanupLoop();
    const owned = Inventory.isOwned(item.id);
    const invEqNum = Inventory.getEquippedNumber();
    const equipped =
      item.slot === 'number_unlock'
        ? item.isRangeUnlock
          ? Inventory.isCustomRangeUnlocked()
          : invEqNum.numberCode === item.numberCode
        : Inventory.getEquippedId(item.slot) === item.id;
    const dupCount = Inventory.getDuplicateCount(item.id);
    const wishlisted = Inventory.isWishlisted(item.id);
    const rarity = getRarityMeta(item.rarity);
    const isEmote = item.slot.startsWith('emote_');
    const isBanner = item.slot === 'banner';
    const priceStars =
      options.priceOverride !== undefined && options.priceOverride !== null
        ? Number(options.priceOverride)
        : item.priceStars;
    const originalPrice = item.priceStars;
    const hasDiscount = priceStars < originalPrice && originalPrice > 0;
    const giftTotal = getGiftPriceStars(originalPrice, GIFT_SURCHARGE_PCT);
    const dismantleVal = DISMANTLE_VALUES[item.rarity] || 5;
    const setDef = item.setTag ? SETS[item.setTag] : null;
    const stateLabel = equipped ? 'EQUIPPED' : owned ? 'OWNED' : 'LOCKED';
    const stateColor = equipped ? '#00B86B' : owned ? '#3F8EFF' : '#FF2D7A';

    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="itemDetailBackdrop">
        <div class="modal-card pixel-panel item-detail-card ${getRarityClass(item.rarity)}" role="dialog" aria-modal="true" aria-label="${item.name}" data-testid="item-detail-modal">
          ${renderRarityCornerPips()}
          <div class="item-detail-top">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${renderRarityBadge(item.rarity)}
              <span class="state-chip" style="color:${stateColor};border-color:${stateColor};">${stateLabel}</span>
              ${dupCount > 0 ? `<span class="state-chip" style="color:#FFB800;border-color:#FFB800;">x${dupCount + 1}</span>` : ''}
            </div>
            <button type="button" class="px-btn-inline-x" id="btnCloseDetail" aria-label="Close">
              ${renderPixelIcon('cross', '#FFFFFF', 12)}
            </button>
          </div>

          <div class="item-detail-stage">
            ${
              isBanner
                ? `<div class="banner-preview-stage">
                     ${renderBannerBar(item, GameState.playerName, GameState.character.number, { subText: rarity.label })}
                   </div>`
                : `<canvas id="detailPreviewCanvas" class="pixelated" width="128" height="128" aria-label="${item.name} preview"></canvas>`
            }
          </div>

          <div class="item-detail-meta">
            <div class="item-detail-name">${item.name}</div>
            <div class="mono" style="font-size:8px;color:${rarity.color};">
              ${item.slot.replace('_', ' ').toUpperCase()}${setDef ? ` · ${setDef.name.toUpperCase()} SET` : ''}
            </div>
            <div class="item-detail-desc">${item.desc || ''}</div>
            <div class="item-how-row mono">
              <span>HOW TO GET:</span>
              <span style="color:#FFFFFF;">${item.source || 'Stars Shop'}</span>
            </div>
          </div>

          <div class="item-detail-price-bar">
            <span class="mono" style="font-size:8px;color:var(--text-muted);">PRICE</span>
            <span class="item-price-val">
              ${
                item.eventOnly
                  ? '<span style="color:#9B4DFF;">EVENT ONLY</span>'
                  : originalPrice === 0
                  ? 'FREE'
                  : hasDiscount
                  ? `<span class="price-strike">${originalPrice}</span> ${renderPixelIcon('star', '#FFB800', 14)} <span>${priceStars}</span>`
                  : `${renderPixelIcon('star', '#FFB800', 14)} <span>${priceStars}</span>`
              }
            </span>
          </div>

          <div class="item-detail-actions">
            ${
              !owned && priceStars > 0
                ? `<button type="button" class="px-btn px-btn--gold px-btn--full" id="btnDetailBuy" data-testid="detail-buy-btn">
                     ${renderPixelIcon('shop', '#0B0E14', 14)}
                     <span>BUY FOR ${priceStars} STARS</span>
                   </button>`
                : ''
            }

            ${
              owned
                ? `<button type="button" class="px-btn ${equipped ? '' : 'px-btn--green'} px-btn--full" id="btnDetailEquip" data-testid="detail-equip-btn">
                     ${renderPixelIcon(equipped ? 'cross' : 'check', '#FFFFFF', 14)}
                     <span>${equipped ? 'UNEQUIP' : 'EQUIP'}</span>
                   </button>`
                : ''
            }

            <div class="item-detail-grid2">
              ${
                item.giftable && originalPrice > 0
                  ? `<button type="button" class="px-btn px-btn--pink" id="btnDetailGift" data-testid="detail-gift-btn">
                       ${renderPixelIcon('gift', '#FFFFFF', 12)}
                       <span>GIFT ${giftTotal}</span>
                     </button>`
                  : `<button type="button" class="px-btn" disabled>
                       ${renderPixelIcon('gift', '#8F9BBF', 12)}
                       <span>NO GIFT</span>
                     </button>`
              }
              <button type="button" class="px-btn ${wishlisted ? 'px-btn--pink' : ''}" id="btnDetailWishlist" data-testid="detail-wishlist-btn">
                ${renderPixelIcon('heart', wishlisted ? '#FFFFFF' : '#FF2D7A', 12)}
                <span>${wishlisted ? 'SAVED' : 'WISHLIST'}</span>
              </button>
            </div>

            <div class="item-detail-grid2">
              <button type="button" class="px-btn" id="btnDetailPreview">
                ${renderPixelIcon('eye', '#00E5FF', 12)}
                <span>${previewMode ? 'PREVIEWING' : 'PREVIEW'}</span>
              </button>
              <button
                type="button"
                class="px-btn ${dupCount > 0 ? 'px-btn--gold' : ''}"
                id="btnDetailDismantle"
                data-testid="detail-dismantle-btn"
                ${dupCount > 0 ? '' : 'disabled'}
              >
                ${renderPixelIcon('recycle', dupCount > 0 ? '#0B0E14' : '#8F9BBF', 12)}
                <span>DISMANTLE +${dismantleVal}</span>
              </button>
            </div>
            <div class="mono" style="font-size:6px;color:#8F9BBF;text-align:center;margin-top:4px;">
              DIRECT XTR PAYMENT · NON-REFUNDABLE ONCE DELIVERED · NO PARTIAL REFUNDS
            </div>
          </div>
        </div>
      </div>
    `;

    // Start animated 8x preview canvas (replay=true for emotes so users see the real animation repeat)
    const cv = modalRoot.querySelector('#detailPreviewCanvas');
    if (cv) {
      stopLoop = startEmotePreviewLoop(
        cv,
        () => (previewMode ? getPreviewCharacterForItem(item) : GameState.character),
        isEmote && previewMode ? item : null,
        {
          scale: 7,
          showNumber: true,
          replay: isEmote,
          glowColor: setDef?.glowColor || null,
        }
      );
    }

    const close = () => {
      cleanupLoop();
      modalRoot.hidden = true;
      modalRoot.innerHTML = '';
      options.onClose?.();
    };

    modalRoot.querySelector('#btnCloseDetail').onclick = close;

    const buyBtn = modalRoot.querySelector('#btnDetailBuy');
    if (buyBtn) {
      buyBtn.onclick = async () => {
        const isNum = item.slot === 'number_unlock' || item.slot === 'number_plate';
        const inv = isNum
          ? createNumberInvoiceLink(item.id, priceStars)
          : createShopInvoiceLink(item.id, priceStars);
        const pay = await openStarsInvoiceModal({
          label: item.name,
          amountStars: priceStars,
          description: item.desc,
          invoiceUrl: inv.invoiceUrl,
          type: isNum ? 'number_purchase' : 'shop',
          targetId: item.id,
        });
        if (!pay.ok) {
          TelegramBridge.haptic('warning');
          showToast('PAYMENT CANCELLED', 'error');
          render();
          return;
        }
        const res = ShopState.buyItemWithStars(item.id, priceStars, pay.chargeId);
        if (!res.ok) {
          TelegramBridge.haptic('error');
          showToast('PURCHASE FAILED', 'error');
          render();
          return;
        }
        TelegramBridge.haptic('success');
        showToast(res.isDuplicate ? 'DUPLICATE ADDED (DISMANTLE)' : `BOUGHT ${item.name}!`, 'gold');
        if (res.completedSets?.length) {
          for (const s of res.completedSets) {
            showToast(`SET COMPLETE: ${s.name} (+${s.rewardClick} $CLICK)`, 'gold');
          }
        }
        options.onChange?.();
        render();
      };
    }

    const equipBtn = modalRoot.querySelector('#btnDetailEquip');
    if (equipBtn) {
      equipBtn.onclick = () => {
        if (equipped) {
          Inventory.unequipSlot(item.slot);
          showToast(`UNEQUIPPED ${item.name}`, 'info');
        } else {
          Inventory.equipItem(item.id);
          showToast(`EQUIPPED ${item.name}`, 'success');
        }
        TelegramBridge.haptic('light');
        options.onChange?.();
        render();
      };
    }

    const giftBtn = modalRoot.querySelector('#btnDetailGift');
    if (giftBtn) {
      giftBtn.onclick = () => {
        cleanupLoop();
        openGiftItemModal(item, {
          onSuccess: () => options.onChange?.(),
          onClose: () => options.onChange?.(),
        });
      };
    }

    modalRoot.querySelector('#btnDetailWishlist').onclick = () => {
      const res = Inventory.toggleWishlist(item.id);
      TelegramBridge.haptic('light');
      showToast(res.wishlisted ? 'ADDED TO WISHLIST' : 'REMOVED FROM WISHLIST', 'info');
      options.onChange?.();
      render();
    };

    modalRoot.querySelector('#btnDetailPreview').onclick = () => {
      previewMode = !previewMode;
      render();
    };

    const disBtn = modalRoot.querySelector('#btnDetailDismantle');
    if (disBtn && dupCount > 0) {
      disBtn.onclick = () => {
        const res = Inventory.dismantleItem(item.id);
        if (res.ok) {
          TelegramBridge.haptic('success');
          showToast(`DISMANTLED +${res.clickReward} $CLICK`, 'gold');
          options.onChange?.();
          render();
        }
      };
    }
  };

  render();
}
