/**
 * InventoryScreen.js — Full Inventory & Loadout manager.
 *
 * Tabs: BODY | MASK | ACCESSORY | TRAIL | EMOTES (6 sub-filters) | BANNERS | WISHLIST
 * Features:
 *   - Top 8x animated character preview with equipped loadout & active set glow
 *   - On EMOTES tab, previews the currently selected/equipped emote live
 *   - Pixel grid: owned items first, then locked items with lock icon + Stars price
 *   - Rarity frames with corner pips & dither tint
 *   - [LOADOUTS] modal for 3 saved presets (save / apply / rename / delete)
 *   - [DISMANTLE] on duplicates (+5/+10/+15/+20 $CLICK by rarity)
 *   - Live sync to CharacterEngine config & GameState
 */

import {
  DISMANTLE_VALUES,
  EMOTE_CONTEXTS,
  getAllBanners,
  getAllEmotes,
  getItemById,
  getItemsBySlot,
  getRarityMeta,
} from '../data/items.js';
import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { bakeEmoteFrame } from '../engine/EmotePlayer.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { startEmotePreviewLoop } from '../ui/EmotePreview.js';
import { openItemDetailModal } from '../ui/ItemDetailModal.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { getRarityClass, renderBannerBar, renderRarityBadge, renderRarityCornerPips } from '../ui/RarityFrame.js';
import { showToast } from '../ui/Toast.js';

const INV_TABS = [
  { id: 'body', label: 'BODY' },
  { id: 'mask', label: 'MASK' },
  { id: 'accessory', label: 'ACCESSORY' },
  { id: 'trail', label: 'TRAIL' },
  { id: 'number_plate', label: 'NUMBER PLATE' },
  { id: 'emotes', label: 'EMOTES' },
  { id: 'banner', label: 'BANNERS' },
  { id: 'wishlist', label: 'WISHLIST' },
];

export function InventoryScreen(container, nav, params = {}) {
  let activeTab = INV_TABS.some((t) => t.id === params.tab) ? params.tab : 'body';
  let activeEmoteCtx = 'emote_waiting';
  let stopHeroLoop = null;

  const stopPreview = () => {
    if (stopHeroLoop) {
      stopHeroLoop();
      stopHeroLoop = null;
    }
  };

  const getTabItems = () => {
    if (activeTab === 'emotes') return getAllEmotes(activeEmoteCtx);
    if (activeTab === 'banner') return getAllBanners();
    if (activeTab === 'wishlist') {
      return Inventory.getWishlist().map((id) => getItemById(id)).filter(Boolean);
    }
    return getItemsBySlot(activeTab);
  };

  const openLoadoutsModal = () => {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;

    const paintModal = () => {
      const presets = Inventory.getLoadouts();
      modalRoot.hidden = false;
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card pixel-panel pixel-panel--gold gift-modal-card" role="dialog" aria-modal="true" data-testid="loadouts-modal">
            <div class="pixel-panel-header pixel-panel-header--gold">
              ${renderPixelIcon('backpack', '#0B0E14', 14)}
              <span>LOADOUT PRESETS (3)</span>
              <button type="button" class="px-btn-inline-x" id="btnCloseLoadouts" aria-label="Close">
                ${renderPixelIcon('cross', '#0B0E14', 12)}
              </button>
            </div>
            <div>
              ${presets
                .map((p, idx) => {
                  const hasSaved = Boolean(p.equipped);
                  const bodyItem = hasSaved ? getItemById(p.equipped.body) : null;
                  const plateItem = hasSaved ? getItemById(p.equipped.number_plate) : null;
                  const numBadge = hasSaved ? `#${formatPlayerNumber(p.equippedNumber || 42, p.equippedNumberCode || null)}` : '';
                  return `
                    <div class="loadout-row">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                        <input
                          type="text"
                          class="px-input"
                          maxlength="16"
                          value="${p.name}"
                          data-preset-name="${idx}"
                          style="padding:4px 6px;font-size:9px;min-height:32px;"
                        />
                        <span class="mono" style="font-size:7px;color:${hasSaved ? '#00B86B' : '#8F9BBF'};">
                          ${hasSaved ? 'SAVED' : 'EMPTY'}
                        </span>
                      </div>
                      <div class="mono" style="font-size:7px;color:#8F9BBF;">
                        ${hasSaved ? `${numBadge} · ${plateItem?.name || 'Plain'} · ${bodyItem?.name || 'Suit'}` : 'Tap SAVE to store current loadout'}
                      </div>
                      <div class="loadout-actions">
                        <button type="button" class="px-btn px-btn--green" data-save-preset="${idx}" style="min-height:36px;padding:4px;font-size:7px;">SAVE</button>
                        <button type="button" class="px-btn px-btn--gold" data-apply-preset="${idx}" style="min-height:36px;padding:4px;font-size:7px;" ${hasSaved ? '' : 'disabled'}>USE</button>
                        <button type="button" class="px-btn" data-rename-preset="${idx}" style="min-height:36px;padding:4px;font-size:7px;">NAME</button>
                        <button type="button" class="px-btn px-btn--pink" data-del-preset="${idx}" style="min-height:36px;padding:4px;font-size:7px;" ${hasSaved ? '' : 'disabled'}>DEL</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;

      modalRoot.querySelector('#btnCloseLoadouts').onclick = () => {
        modalRoot.hidden = true;
        modalRoot.innerHTML = '';
        renderUI();
      };

      modalRoot.querySelectorAll('[data-save-preset]').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.savePreset);
          const input = modalRoot.querySelector(`[data-preset-name="${idx}"]`);
          Inventory.saveLoadoutPreset(idx, input?.value);
          TelegramBridge.haptic('success');
          showToast(`PRESET ${idx + 1} SAVED`, 'success');
          paintModal();
        };
      });

      modalRoot.querySelectorAll('[data-apply-preset]').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.applyPreset);
          const res = Inventory.applyLoadoutPreset(idx);
          if (res.ok) {
            TelegramBridge.haptic('success');
            showToast(`APPLIED ${res.preset.name}`, 'gold');
            modalRoot.hidden = true;
            modalRoot.innerHTML = '';
            renderUI();
          }
        };
      });

      modalRoot.querySelectorAll('[data-rename-preset]').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.renamePreset);
          const input = modalRoot.querySelector(`[data-preset-name="${idx}"]`);
          Inventory.renameLoadoutPreset(idx, input?.value);
          TelegramBridge.haptic('light');
          showToast('PRESET RENAMED', 'info');
          paintModal();
        };
      });

      modalRoot.querySelectorAll('[data-del-preset]').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.delPreset);
          Inventory.deleteLoadoutPreset(idx);
          TelegramBridge.haptic('warning');
          showToast('PRESET CLEARED', 'info');
          paintModal();
        };
      });
    };

    paintModal();
  };

  const renderUI = () => {
    stopPreview();
    const inv = Inventory.getState();
    const activeSets = Inventory.getActiveSetBonuses();
    const equippedBanner = Inventory.getEquippedBanner();
    const vouchers = Inventory.getVouchers();
    const rawItems = getTabItems();

    // Sort: owned first, then equipped first within owned, then locked by price
    const items = [...rawItems].sort((a, b) => {
      const aOwned = inv.owned.includes(a.id) ? 1 : 0;
      const bOwned = inv.owned.includes(b.id) ? 1 : 0;
      if (aOwned !== bOwned) return bOwned - aOwned;
      const aEq = inv.equipped[a.slot] === a.id ? 1 : 0;
      const bEq = inv.equipped[b.slot] === b.id ? 1 : 0;
      if (aEq !== bEq) return bEq - aEq;
      return (a.priceStars || 0) - (b.priceStars || 0);
    });

    const previewEmote =
      activeTab === 'emotes' ? getItemById(inv.equipped[activeEmoteCtx]) : null;

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnInvBack">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">INVENTORY</h2>
        ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
      </div>

      <section class="pixel-panel pixel-panel--green inv-hero">
        <div class="pixel-avatar-frame" style="width:96px;height:96px;flex-shrink:0;">
          <canvas id="invHeroCanvas" class="pixelated" width="96" height="96"></canvas>
          <div class="pixel-pedestal" aria-hidden="true"></div>
        </div>
        <div class="inv-hero-meta">
          ${renderBannerBar(equippedBanner, GameState.playerName, GameState.character.number, { compact: true })}
          <div class="mono" style="font-size:8px;color:#8F9BBF;">
            OWNED: <strong style="color:#FFFFFF;">${inv.owned.length}</strong>
            ${vouchers > 0 ? ` · <span style="color:#FFB800;">${vouchers} VOUCHER</span>` : ''}
          </div>
          ${
            activeSets.length
              ? `<div class="set-badge-row">
                   ${activeSets.map((s) => `<span class="set-badge" style="color:${s.glowColor};border-color:${s.glowColor};">${renderPixelIcon('sparkle', s.glowColor, 10)} ${s.badgeLabel}</span>`).join('')}
                 </div>`
              : `<div class="mono" style="font-size:7px;color:#8F9BBF;">EQUIP 3+ SET ITEMS FOR GLOW</div>`
          }
          <div style="display:flex;gap:6px;">
            <button type="button" class="px-btn px-btn--gold" id="btnOpenLoadouts" data-testid="open-loadouts-btn" style="min-height:36px;padding:4px 8px;font-size:7px;">
              ${renderPixelIcon('backpack', '#0B0E14', 12)}
              <span>LOADOUTS</span>
            </button>
            <button type="button" class="px-btn" id="btnGoShopFromInv" style="min-height:36px;padding:4px 8px;font-size:7px;">
              ${renderPixelIcon('shop', '#FFB800', 12)}
              <span>SHOP</span>
            </button>
          </div>
        </div>
      </section>

      <div class="px-tab-strip" role="tablist" aria-label="Inventory Categories">
        ${INV_TABS.map(
          (t) => `<button type="button" class="px-tab-btn ${activeTab === t.id ? 'is-active' : ''}" data-inv-tab="${t.id}" data-testid="inv-tab-${t.id}">${t.label}</button>`
        ).join('')}
      </div>

      ${
        activeTab === 'emotes'
          ? `<div class="px-subtab-strip" aria-label="Emote Contexts">
               ${EMOTE_CONTEXTS.map(
                 (c) => `<button type="button" class="px-subtab-btn ${activeEmoteCtx === c.id ? 'is-active' : ''}" data-emote-ctx="${c.id}">${c.label}</button>`
               ).join('')}
             </div>`
          : activeTab === 'number_plate'
          ? (() => {
              const rangeUnlocked = Inventory.isCustomRangeUnlocked();
              const maxFree = rangeUnlocked ? 999 : 99;
              const unlockedCodes = Inventory.getUnlockedNumberCodes();
              const eqNum = Inventory.getEquippedNumber();
              return `
                <section class="pixel-panel" style="padding:10px;margin-bottom:8px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                    <span class="mono" style="font-size:8px;color:#FFFFFF;">ACTIVE # (1–${maxFree})</span>
                    ${
                      rangeUnlocked
                        ? `<span class="mono" style="font-size:7px;color:#00B86B;">100–999 UNLOCKED</span>`
                        : `<button type="button" class="px-btn px-btn--gold" id="btnBuyRange999" style="min-height:26px;padding:2px 6px;font-size:6px;">UNLOCK 100–999</button>`
                    }
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input type="number" id="invCustomNumInput" class="px-input" min="1" max="${maxFree}" value="${eqNum.number}" style="flex:1;min-height:36px;padding:4px 8px;" />
                    <button type="button" class="px-btn px-btn--green" id="btnApplyCustomNum" style="min-height:36px;padding:4px 12px;font-size:8px;">SET</button>
                  </div>
                  ${
                    unlockedCodes.length
                      ? `<div class="mono" style="font-size:7px;color:#8F9BBF;margin:8px 0 4px;">OWNED SPECIAL TAGS:</div>
                         <div style="display:flex;flex-wrap:wrap;gap:4px;">
                           ${unlockedCodes
                             .map(
                               (code) => `<button type="button" class="px-subtab-btn ${eqNum.numberCode === code ? 'is-active' : ''}" data-pick-numcode="${code}">#${code}</button>`
                             )
                             .join('')}
                         </div>`
                      : `<div class="mono" style="font-size:7px;color:#8F9BBF;margin-top:6px;">GET #001, #456, #007, #777 IN SHOP → NUMBERS</div>`
                  }
                </section>
              `;
            })()
          : ''
      }

      <div class="inv-grid" data-testid="inv-grid">
        ${
          items.length === 0
            ? `<div class="pixel-panel" style="grid-column:1 / -1;text-align:center;padding:16px;">
                 <div class="mono" style="font-size:9px;color:#8F9BBF;">
                   ${activeTab === 'wishlist' ? 'WISHLIST EMPTY — TAP ♥ IN SHOP' : 'NO ITEMS IN THIS TAB'}
                 </div>
               </div>`
            : items
                .map((item) => {
                  const owned = inv.owned.includes(item.id);
                  const equipped = inv.equipped[item.slot] === item.id;
                  const dupCount = inv.duplicates[item.id] || 0;
                  const wishlisted = inv.wishlist.includes(item.id);
                  const rarity = getRarityMeta(item.rarity);
                  const isEmote = item.slot.startsWith('emote_');
                  const isBanner = item.slot === 'banner';
                  return `
                    <div class="item-tile ${getRarityClass(item.rarity)} ${equipped ? 'is-equipped' : ''}" data-open-item="${item.id}" data-testid="inv-item-${item.id}">
                      ${renderRarityCornerPips()}
                      <div class="item-tile-top">
                        <span class="rarity-pill rarity-pill--${rarity.id}">${rarity.label.slice(0, 4)}</span>
                        <button type="button" class="item-tile-wish" data-wish-id="${item.id}" aria-label="Wishlist">
                          ${renderPixelIcon('heart', wishlisted ? '#FF2D7A' : '#2D3A54', 12)}
                        </button>
                      </div>
                      <div class="item-tile-preview">
                        ${
                          isBanner
                            ? renderBannerBar(item, 'PLAYER', 42, { compact: true })
                            : isEmote
                            ? `<canvas class="pixelated" width="48" height="48" data-inv-emote="${item.id}"></canvas>`
                            : `<canvas class="pixelated" width="48" height="48" data-tile-cv="${item.id}"></canvas>`
                        }
                        ${owned ? '' : `<span class="item-tile-lock">${renderPixelIcon('lock', '#FFB800', 10)}</span>`}
                      </div>
                      <div class="item-tile-name">${item.name}</div>
                      <div class="item-tile-foot">
                        ${
                          equipped
                            ? `<span style="color:#00B86B;">EQUIPPED</span>`
                            : owned
                            ? `<span style="color:#3F8EFF;">OWNED${dupCount > 0 ? ` x${dupCount + 1}` : ''}</span>`
                            : `<span style="color:#FFB800;display:inline-flex;align-items:center;gap:2px;">${renderPixelIcon('star', '#FFB800', 10)}${item.priceStars}</span>`
                        }
                        ${
                          dupCount > 0
                            ? `<button type="button" class="px-btn px-btn--gold" data-quick-dismantle="${item.id}" style="min-height:22px;padding:2px 4px;font-size:6px;">+${DISMANTLE_VALUES[item.rarity] || 5}</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    `;

    // Paint small item preview canvases
    container.querySelectorAll('[data-tile-cv]').forEach((cv) => {
      const item = getItemById(cv.dataset.tileCv);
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
      renderCharacter(ctx, cfg, 0, 0, 3, { facing: 'down', showNumber: true });
    });

    // Paint real baked pixel emote sprite previews on emote tiles
    container.querySelectorAll('[data-inv-emote]').forEach((cv) => {
      const item = getItemById(cv.dataset.invEmote);
      const ctx = cv.getContext('2d');
      if (!item || !ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const frame = bakeEmoteFrame(item, Math.min(1, (item.frames?.length || 1) - 1), GameState.character, 'down');
      if (frame) ctx.drawImage(frame, 0, 0, cv.width, cv.height);
    });

    // Animated hero preview (replay=true so non-looping emotes keep animating inside Inventory inspector)
    const heroCv = container.querySelector('#invHeroCanvas');
    if (heroCv) {
      stopHeroLoop = startEmotePreviewLoop(
        heroCv,
        () => GameState.character,
        previewEmote,
        {
          scale: 5,
          showNumber: true,
          replay: true,
          glowColor: () => Inventory.getPrimarySetGlowColor(),
        }
      );
    }

    const buyRangeBtn = container.querySelector('#btnBuyRange999');
    if (buyRangeBtn) {
      buyRangeBtn.onclick = () => nav.go('shop', { tab: 'numbers' });
    }
    const applyNumBtn = container.querySelector('#btnApplyCustomNum');
    if (applyNumBtn) {
      applyNumBtn.onclick = () => {
        const val = Number(container.querySelector('#invCustomNumInput')?.value);
        const res = Inventory.setEquippedNumber(val, null);
        if (!res.ok) {
          showToast(res.reason === 'locked_range' ? 'UNLOCK 100–999 IN SHOP' : 'INVALID NUMBER', 'error');
          return;
        }
        TelegramBridge.haptic('success');
        showToast(`NUMBER SET TO #${formatPlayerNumber(res.number, res.numberCode)}`, 'success');
        renderUI();
      };
    }
    container.querySelectorAll('[data-pick-numcode]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.dataset.pickNumcode;
        const res = Inventory.setEquippedNumber(1, code);
        if (res.ok) {
          TelegramBridge.haptic('success');
          showToast(`EQUIPPED #${code}`, 'gold');
          renderUI();
        }
      };
    });

    container.querySelector('#btnInvBack').onclick = () => nav.go('home');
    container.querySelector('#btnGoShopFromInv').onclick = () => nav.go('shop');
    container.querySelector('#btnOpenLoadouts').onclick = openLoadoutsModal;

    container.querySelectorAll('[data-inv-tab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.dataset.invTab;
        TelegramBridge.haptic('light');
        renderUI();
      };
    });

    container.querySelectorAll('[data-emote-ctx]').forEach((btn) => {
      btn.onclick = () => {
        activeEmoteCtx = btn.dataset.emoteCtx;
        TelegramBridge.haptic('light');
        renderUI();
      };
    });

    container.querySelectorAll('[data-wish-id]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const res = Inventory.toggleWishlist(btn.dataset.wishId);
        TelegramBridge.haptic('light');
        showToast(res.wishlisted ? 'WISHLIST SAVED' : 'WISHLIST REMOVED', 'info');
        renderUI();
      };
    });

    container.querySelectorAll('[data-quick-dismantle]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const res = Inventory.dismantleItem(btn.dataset.quickDismantle);
        if (res.ok) {
          TelegramBridge.haptic('success');
          showToast(`DISMANTLED +${res.clickReward} $CLICK`, 'gold');
          renderUI();
        }
      };
    });

    container.querySelectorAll('[data-open-item]').forEach((tile) => {
      tile.onclick = () => {
        openItemDetailModal(tile.dataset.openItem, {
          onChange: () => renderUI(),
        });
      };
    });
  };

  return {
    mount() {
      renderUI();
    },
    unmount() {
      stopPreview();
    },
  };
}
