/**
 * GiftItemModal.js — Gift-From-Store modal (+20% surcharge in Stars XTR).
 * Lets the player pick a mock Telegram friend or enter a @username,
 * shows exact itemized cost (base + 20% surcharge = total Stars),
 * pays via TelegramStars.createShopInvoiceLink(itemId, totalWithSurcharge),
 * records receiver mock inbox + Vault transaction, and plays pixel gift reveal.
 *
 * Note: Owned-item gifting (+5 Stars fee) is deferred per spec.
 */

import { getGiftPriceStars, getRarityMeta, GIFT_SURCHARGE_PCT } from '../data/items.js';
import { MOCK_FRIENDS, ShopState } from '../state/ShopState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createGiftInvoiceLink, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { renderPixelIcon } from './PixelIcons.js';
import { renderRarityBadge } from './RarityFrame.js';
import { showToast } from './Toast.js';

export function openGiftItemModal(item, options = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot || !item) return;

  const basePrice = Math.max(0, Math.floor(Number(item.priceStars) || 0));
  if (!item.giftable || basePrice <= 0) {
    showToast('THIS ITEM CANNOT BE GIFTED', 'error');
    return;
  }

  const totalStars = getGiftPriceStars(basePrice, GIFT_SURCHARGE_PCT);
  const surchargeStars = totalStars - basePrice;
  const rarity = getRarityMeta(item.rarity);

  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="giftItemBackdrop">
      <div class="modal-card pixel-panel pixel-panel--gold gift-modal-card" role="dialog" aria-modal="true" aria-label="Gift Item" data-testid="gift-item-modal">
        <div class="pixel-panel-header pixel-panel-header--gold">
          ${renderPixelIcon('gift', '#0B0E14', 14)}
          <span>GIFT FROM STORE</span>
          <button type="button" class="px-btn-inline-x" id="btnCloseGiftItem" aria-label="Close">
            ${renderPixelIcon('cross', '#0B0E14', 12)}
          </button>
        </div>

        <div class="gift-item-summary">
          <div>
            <div style="font-family:var(--font-display);font-size:10px;color:#FFFFFF;">${item.name}</div>
            <div style="margin-top:4px;display:flex;gap:4px;align-items:center;">
              ${renderRarityBadge(item.rarity)}
              <span class="mono" style="font-size:7px;color:${rarity.color};">${item.slot.replace('_', ' ').toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div class="gift-section">
          <div class="section-label"><span>PICK FRIEND (MOCK)</span></div>
          <div class="gift-friend-chips">
            ${MOCK_FRIENDS.map(
              (f, i) => `<button type="button" class="chip-btn gift-friend-chip ${i === 0 ? 'is-selected' : ''}" data-handle="${f.handle}">${f.handle}</button>`
            ).join('')}
          </div>
          <input
            type="text"
            id="giftHandleInput"
            class="px-input"
            maxlength="24"
            value="${MOCK_FRIENDS[0].handle}"
            placeholder="@username"
            data-testid="gift-handle-input"
          />
        </div>

        <div class="pixel-panel pixel-panel--dark gift-breakdown">
          <div class="gift-row">
            <span>BASE PRICE</span>
            <span class="gift-val">${renderPixelIcon('star', '#FFB800', 10)} ${basePrice}</span>
          </div>
          <div class="gift-row">
            <span>GIFT SURCHARGE (+${GIFT_SURCHARGE_PCT}%)</span>
            <span class="gift-val" style="color:#FF8C42;">+${surchargeStars}</span>
          </div>
          <div class="gift-row gift-row--total">
            <span>TOTAL STARS</span>
            <span class="gift-val" style="color:#FFB800;">${renderPixelIcon('star', '#FFB800', 12)} ${totalStars}</span>
          </div>
        </div>

        <div class="mono" style="font-size:7px;color:var(--text-muted);text-align:center;">
          DIRECT XTR CHARGE · NON-REFUNDABLE ONCE SENT · NO PARTIAL REFUNDS
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="px-btn" id="btnGiftCancel">CANCEL</button>
          <button
            type="button"
            class="px-btn px-btn--gold"
            id="btnGiftConfirm"
            data-testid="gift-confirm-btn"
          >
            ${renderPixelIcon('gift', '#0B0E14', 12)}
            <span>SEND ${totalStars}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  const input = modalRoot.querySelector('#giftHandleInput');
  modalRoot.querySelectorAll('.gift-friend-chip').forEach((chip) => {
    chip.onclick = () => {
      modalRoot.querySelectorAll('.gift-friend-chip').forEach((c) => c.classList.remove('is-selected'));
      chip.classList.add('is-selected');
      if (input) input.value = chip.dataset.handle;
    };
  });

  const close = () => {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
    options.onClose?.();
  };

  modalRoot.querySelector('#btnCloseGiftItem').onclick = close;
  modalRoot.querySelector('#btnGiftCancel').onclick = close;

  modalRoot.querySelector('#btnGiftConfirm').onclick = async () => {
    const recipient = input?.value?.trim() || '';
    if (!recipient) {
      showToast('ENTER A @USERNAME', 'error');
      return;
    }

    const inv = createGiftInvoiceLink(item.id, totalStars);
    const pay = await openStarsInvoiceModal({
      label: `Gift ${item.name} → ${recipient.startsWith('@') ? recipient : '@' + recipient}`,
      amountStars: totalStars,
      description: `Base ${basePrice}⭐ + ${GIFT_SURCHARGE_PCT}% gift surcharge (+${surchargeStars}⭐)`,
      invoiceUrl: inv.invoiceUrl,
      type: 'gift_purchase',
      targetId: item.id,
    });

    if (!pay.ok) {
      TelegramBridge.haptic('warning');
      showToast('GIFT CANCELLED', 'error');
      return;
    }

    const res = ShopState.giftItemToFriend(item.id, recipient, pay.chargeId);
    if (!res.ok) {
      TelegramBridge.haptic('error');
      showToast('GIFT FAILED', 'error');
      return;
    }

    TelegramBridge.haptic('success');
    showToast(`GIFT SENT TO ${res.handle} (mock)`, 'gold');

    // Pixel gift box reveal animation
    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card pixel-panel pixel-panel--green gift-reveal-card" role="dialog" aria-modal="true">
          <div class="pixel-panel-header pixel-panel-header--green">
            ${renderPixelIcon('gift', '#FFFFFF', 14)}
            <span>GIFT DELIVERED!</span>
          </div>
          <div class="gift-reveal-body">
            <div class="gift-box-pop">
              ${renderPixelIcon('gift', '#FFB800', 48, 'px-svg--float')}
            </div>
            <div style="font-family:var(--font-display);font-size:10px;color:#FFFFFF;">
              ${item.name}
            </div>
            <div class="mono" style="font-size:9px;color:#00B86B;">
              SENT TO ${res.handle} (MOCK)
            </div>
            <div class="mono" style="font-size:8px;color:#8F9BBF;">
              CHARGED ${res.totalStars} STARS · LOGGED IN VAULT
            </div>
            <button type="button" class="px-btn px-btn--gold px-btn--full" id="btnGiftDone">
              ${renderPixelIcon('check', '#0B0E14', 14)}
              <span>AWESOME</span>
            </button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#btnGiftDone').onclick = () => {
      options.onSuccess?.(res);
      close();
    };
  };
}
