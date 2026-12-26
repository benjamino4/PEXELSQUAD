/**
 * ShopScreen.js — Cosmetic shop priced 15–60 $CLICK. Unlocks tracksuits,
 * masks, shoes, accessories, and trails saved to localStorage and immediately
 * equippable inside the Character Creator.
 */

import { SHOP_ITEMS } from '../config/palette.js';
import { renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { showToast } from '../ui/Toast.js';

export function ShopScreen(container, nav) {
  const renderShop = () => {
    const balance = Economy.getBalance();
    const unlocked = Economy.getUnlockedIds();

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnShopBack">
          ← HOME
        </button>
        <h2 class="topbar-title">COSMETIC SHOP</h2>
        <div class="balance-badge" data-testid="shop-balance">🪙 ${balance}</div>
      </div>

      <div class="shop-list" data-testid="shop-list">
        ${SHOP_ITEMS.map((item) => {
          const owned = unlocked.includes(item.id);
          return `
            <div class="shop-item">
              <canvas
                class="shop-preview pixelated"
                width="48"
                height="48"
                data-shop-id="${item.id}"
              ></canvas>
              <div class="shop-info">
                <div class="shop-title">${item.title}</div>
                <div class="shop-desc">${item.desc}</div>
              </div>
              <button
                type="button"
                class="px-btn ${owned ? '' : 'px-btn--gold'}"
                data-buy-id="${item.id}"
                data-testid="buy-${item.id}"
                ${owned ? 'disabled' : ''}
              >
                ${owned ? 'OWNED' : `${item.price} $CLICK`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    container.querySelector('#btnShopBack').onclick = () => nav.go('home');

    // Render live preview of each cosmetic item onto player's character
    container.querySelectorAll('[data-shop-id]').forEach((cv) => {
      const item = SHOP_ITEMS.find((entry) => entry.id === cv.dataset.shopId);
      const ctx = cv.getContext('2d');
      if (!item || !ctx) return;
      const previewCfg = { ...GameState.character, [item.slot]: item.value };
      renderCharacter(ctx, previewCfg, 0, 0, 4, { facing: 'down', showNumber: true });
    });

    container.querySelectorAll('[data-buy-id]').forEach((btn) => {
      btn.onclick = () => {
        const res = Economy.purchaseShopItem(btn.dataset.buyId);
        if (res.ok && !res.alreadyOwned) {
          TelegramBridge.haptic('success');
          // Auto-equip newly unlocked cosmetic
          GameState.setCharacter(
            { ...GameState.character, [res.item.slot]: res.item.value },
            true
          );
          showToast(`Unlocked & equipped ${res.item.title}!`, 'gold');
          renderShop();
        } else if (!res.ok) {
          TelegramBridge.haptic('error');
          showToast(`Need ${res.needed} more $CLICK!`, 'error');
        }
      };
    });
  };

  return {
    mount() {
      renderShop();
    },
  };
}
