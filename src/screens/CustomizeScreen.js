/**
 * CustomizeScreen.js — Live 12x12 pixel Character Creator with 8x animated preview,
 * pixel avatar frame + pedestal, facing controls, cosmetic unlock checks,
 * Randomize, Save, and PNG export using crisp pixel SVG icons.
 */

import {
  ACCESSORY_TYPES,
  FACING_DIRECTIONS,
  HAIR_STYLES,
  JACKET_TYPES,
  MASK_TYPES,
  PALETTE,
} from '../config/palette.js';
import {
  clampPlayerNumber,
  exportCharacterPng,
  formatPlayerNumber,
  IDLE_POSES,
  randomizeCharacter,
  renderCharacter,
  WALK_POSES,
} from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

export function CustomizeScreen(container, nav) {
  let draft = { ...GameState.character };
  let facing = 'down';
  let previewMode = 'idle';
  let rafId = null;

  const isOwnedSlot = (slot, value) =>
    Inventory.isCosmeticValueOwned(slot, value) || Economy.isCosmeticUnlocked(slot, value);

  const ensureOwnedPick = (slot, value) => {
    if (isOwnedSlot(slot, value)) return true;
    const item = Economy.getShopItemBySlotValue(slot, value);
    showToast(
      item ? `UNLOCK "${item.title}" IN SHOP` : 'UNLOCK ITEM IN SHOP',
      'error'
    );
    return false;
  };

  const renderUI = () => {
    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnBackHome" data-testid="custom-back-btn">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">CUSTOMIZE</h2>
        ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
      </div>

      <section class="pixel-panel pixel-panel--green creator-stage">
        <div class="pixel-avatar-frame creator-preview-box">
          <canvas
            id="creatorPreview"
            class="pixelated"
            width="96"
            height="96"
            aria-label="Live pixel avatar preview"
          ></canvas>
          <div class="pixel-pedestal" aria-hidden="true"></div>
        </div>
        <div class="creator-meta">
          <div class="mono" style="font-size:11px;font-weight:700;color:#FFB800;">
            PLAYER #${formatPlayerNumber(draft.number, draft.numberCode)}
          </div>
          <div class="facing-row">
            ${FACING_DIRECTIONS.map((dir) => {
              const arrows = { down: 'D', up: 'U', left: 'L', right: 'R' };
              const glyphs = { down: '▼', up: '▲', left: '◀', right: '▶' };
              return `<button type="button" class="facing-btn ${
                facing === dir ? 'is-active' : ''
              }" data-facing="${dir}" aria-label="Face ${arrows[dir]}">${glyphs[dir]}</button>`;
            }).join('')}
            <button type="button" class="chip-btn ${previewMode === 'idle' ? 'is-selected' : ''}" data-preview-mode="idle" style="padding:4px 6px;font-size:7px;">IDLE</button>
            <button type="button" class="chip-btn ${previewMode === 'walk' ? 'is-selected' : ''}" data-preview-mode="walk" style="padding:4px 6px;font-size:7px;">WALK</button>
          </div>
          <div class="mono" style="font-size:8px;color:var(--text-muted);">
            16X16 · TRAIL <span style="color:${draft.trail};">■</span>
          </div>
        </div>
      </section>

      <div class="creator-sections">
        <section class="pixel-panel">
          <div class="section-label">
            <span>TRACKSUIT COLOR</span>
            <span class="section-value">${draft.bodyColor}</span>
          </div>
          <div class="swatch-grid">
            ${PALETTE.bodyColors
              .map((sw) => {
                const locked = !isOwnedSlot('bodyColor', sw.hex);
                const selected = draft.bodyColor.toUpperCase() === sw.hex.toUpperCase();
                const ink = sw.hex === '#FFFFFF' || sw.hex === '#FFB800' ? '#0B0E14' : '#FFFFFF';
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:${ink}" data-slot="bodyColor" data-val="${sw.hex}" title="${sw.label}">${
                  locked
                    ? renderPixelIcon('lock', '#FFB800', 14)
                    : selected
                    ? renderPixelIcon('check', ink, 14)
                    : ''
                }</button>`;
              })
              .join('')}
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>SKIN & NUMBER ${Inventory.isCustomRangeUnlocked() ? '(1–999)' : '(1–99 FREE)'}</span>
            <span class="section-value">#${formatPlayerNumber(draft.number, draft.numberCode)}</span>
          </div>
          <div class="swatch-grid" style="margin-bottom:8px;">
            ${PALETTE.skinTones
              .map((sw) => {
                const selected = draft.skinTone.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                }" style="background:${sw.hex};color:#0B0E14" data-slot="skinTone" data-val="${
                  sw.hex
                }" title="${sw.label}">${selected ? renderPixelIcon('check', '#0B0E14', 14) : ''}</button>`;
              })
              .join('')}
          </div>
          <div class="number-row">
            <input type="range" min="1" max="${Inventory.isCustomRangeUnlocked() ? 999 : 99}" value="${Math.min(draft.number, Inventory.isCustomRangeUnlocked() ? 999 : 99)}" id="numRange" class="number-slider" />
            <input type="number" min="1" max="${Inventory.isCustomRangeUnlocked() ? 999 : 99}" value="${draft.number}" id="numInput" class="number-input" />
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>HAIR STYLE & COLOR</span>
            <span class="section-value">${draft.hairStyle}</span>
          </div>
          <div class="chip-grid" style="margin-bottom:8px;">
            ${HAIR_STYLES.map(
              (hs) =>
                `<button type="button" class="chip-btn ${
                  draft.hairStyle === hs ? 'is-selected' : ''
                }" data-slot="hairStyle" data-val="${hs}">${hs}</button>`
            ).join('')}
          </div>
          <div class="swatch-grid" style="grid-template-columns:repeat(6,1fr);">
            ${PALETTE.hairColors
              .map((sw) => {
                const selected = draft.hairColor.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                }" style="background:${sw.hex};color:#FFFFFF" data-slot="hairColor" data-val="${
                  sw.hex
                }" title="${sw.label}">${selected ? renderPixelIcon('check', '#FFFFFF', 14) : ''}</button>`;
              })
              .join('')}
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>MASK (FACE/△/○/□)</span>
            <span class="section-value">${draft.mask || 'FACE'}</span>
          </div>
          <div class="chip-grid" style="grid-template-columns:repeat(4,1fr);">
            ${MASK_TYPES.map((m) => {
              const label = m === null ? 'FACE' : m === 'triangle' ? '△' : m === 'circle' ? '○' : '□';
              const val = m === null ? 'null' : m;
              const locked = m !== null && !isOwnedSlot('mask', m);
              return `<button type="button" class="chip-btn ${
                draft.mask === m ? 'is-selected' : ''
              } ${locked ? 'is-locked' : ''}" data-slot="mask" data-val="${val}">${
                locked ? `${renderPixelIcon('lock', '#FFB800', 12)}<span>${label}</span>` : label
              }</button>`;
            }).join('')}
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>ACCESSORY</span>
            <span class="section-value">${draft.accessory}</span>
          </div>
          <div class="chip-grid">
            ${ACCESSORY_TYPES.map((acc) => {
              const locked = !isOwnedSlot('accessory', acc);
              return `<button type="button" class="chip-btn ${
                draft.accessory === acc ? 'is-selected' : ''
              } ${locked ? 'is-locked' : ''}" data-slot="accessory" data-val="${acc}">${
                locked ? `${renderPixelIcon('lock', '#FFB800', 12)}<span>${acc}</span>` : acc
              }</button>`;
            }).join('')}
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>JACKET</span>
            <span class="section-value">${draft.jacket || 'none'}</span>
          </div>
          <div class="chip-grid" style="grid-template-columns:repeat(3,1fr);">
            ${JACKET_TYPES.map((jk) => {
              const selected = (draft.jacket || 'none') === jk;
              const label = jk === 'gold_trim' ? 'gold trim' : jk;
              return `<button type="button" class="chip-btn ${
                selected ? 'is-selected' : ''
              }" data-slot="jacket" data-val="${jk}">${label}</button>`;
            }).join('')}
          </div>
        </section>

        <section class="pixel-panel">
          <div class="section-label">
            <span>SHOES & TRAIL</span>
          </div>
          <div class="swatch-grid" style="grid-template-columns:repeat(5,1fr);margin-bottom:8px;">
            ${PALETTE.shoes
              .map((sw) => {
                const locked = !Economy.isCosmeticUnlocked('shoes', sw.hex);
                const selected = draft.shoes.toUpperCase() === sw.hex.toUpperCase();
                const ink = sw.hex === '#FFFFFF' || sw.hex === '#FFB800' ? '#0B0E14' : '#FFFFFF';
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:${ink}" data-slot="shoes" data-val="${sw.hex}">${
                  locked
                    ? renderPixelIcon('lock', '#FFB800', 14)
                    : selected
                    ? renderPixelIcon('check', ink, 14)
                    : ''
                }</button>`;
              })
              .join('')}
          </div>
          <div class="swatch-grid" style="grid-template-columns:repeat(6,1fr);">
            ${PALETTE.trails
              .map((sw) => {
                const locked = !isOwnedSlot('trail', sw.hex);
                const selected = draft.trail.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:#0B0E14" data-slot="trail" data-val="${
                  sw.hex
                }">${
                  locked
                    ? renderPixelIcon('lock', '#FFB800', 14)
                    : selected
                    ? renderPixelIcon('check', '#0B0E14', 14)
                    : ''
                }</button>`;
              })
              .join('')}
          </div>
        </section>
      </div>

      <div class="creator-footer">
        <button type="button" class="px-btn" id="btnRandom" data-testid="custom-random-btn">
          ${renderPixelIcon('dice', '#FFFFFF', 14)}
          <span>RAND</span>
        </button>
        <button type="button" class="px-btn px-btn--green" id="btnSave" data-testid="custom-save-btn">
          ${renderPixelIcon('save', '#FFFFFF', 14)}
          <span>SAVE</span>
        </button>
        <button type="button" class="px-btn px-btn--gold" id="btnExport" data-testid="custom-export-btn">
          ${renderPixelIcon('download', '#0B0E14', 14)}
          <span>PNG</span>
        </button>
      </div>
    `;

    // Wire events
    container.querySelector('#btnBackHome').onclick = () => nav.go('home');

    container.querySelectorAll('[data-facing]').forEach((btn) => {
      btn.onclick = () => {
        facing = btn.dataset.facing;
        renderUI();
      };
    });

    container.querySelectorAll('[data-preview-mode]').forEach((btn) => {
      btn.onclick = () => {
        previewMode = btn.dataset.previewMode;
        TelegramBridge.haptic('light');
        renderUI();
      };
    });

    container.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.onclick = () => {
        const slot = btn.dataset.slot;
        const raw = btn.dataset.val;
        const val = slot === 'mask' && raw === 'null' ? null : raw;
        if (slot !== 'jacket' && !ensureOwnedPick(slot, val)) return;
        draft = { ...draft, [slot]: val };
        TelegramBridge.haptic('light');
        renderUI();
      };
    });

    const maxNum = Inventory.isCustomRangeUnlocked() ? 999 : 99;
    const numRange = container.querySelector('#numRange');
    const numInput = container.querySelector('#numInput');
    numRange.oninput = () => {
      draft.number = clampPlayerNumber(numRange.value, maxNum);
      draft.numberCode = null;
      numInput.value = String(draft.number);
    };
    numInput.onchange = () => {
      draft.number = clampPlayerNumber(numInput.value, maxNum);
      draft.numberCode = null;
      renderUI();
    };

    container.querySelector('#btnRandom').onclick = () => {
      let candidate = randomizeCharacter();
      if (!Economy.isCosmeticUnlocked('bodyColor', candidate.bodyColor)) {
        candidate.bodyColor = '#00B86B';
      }
      if (!Economy.isCosmeticUnlocked('shoes', candidate.shoes)) {
        candidate.shoes = '#FFFFFF';
      }
      if (!Economy.isCosmeticUnlocked('trail', candidate.trail)) {
        candidate.trail = '#FFD700';
      }
      if (candidate.mask && !Economy.isCosmeticUnlocked('mask', candidate.mask)) {
        candidate.mask = null;
      }
      if (!Economy.isCosmeticUnlocked('accessory', candidate.accessory)) {
        candidate.accessory = 'none';
      }
      candidate.plateStyle = draft.plateStyle || 'plain';
      candidate.numberCode = draft.numberCode || null;
      candidate.jacket = draft.jacket || 'none';
      draft = candidate;
      TelegramBridge.haptic('light');
      renderUI();
    };

    container.querySelector('#btnSave').onclick = () => {
      GameState.setCharacter(draft, true);
      Inventory.setEquippedNumber(draft.number, draft.numberCode || null);
      Inventory.syncEquippedFromCharacter(draft);
      TelegramBridge.haptic('success');
      showToast('Character & loadout saved!', 'success');
      nav.go('home');
    };

    container.querySelector('#btnExport').onclick = () => {
      GameState.setCharacter(draft, true);
      Inventory.syncEquippedFromCharacter(draft);
      exportCharacterPng(draft, 6);
      showToast('Exported 96x96 PNG!', 'gold');
    };
  };

  return {
    mount() {
      draft = { ...GameState.character };
      renderUI();

      const tick = (now) => {
        const canvas = container.querySelector('#creatorPreview');
        const ctx = canvas?.getContext('2d');
        if (ctx) {
          const blink = previewMode === 'idle' && (now % 3000) > 2860;
          const pose =
            previewMode === 'walk'
              ? WALK_POSES[Math.floor(now / 120) % 4]
              : IDLE_POSES[Math.floor(now / 520) % 2];
          ctx.clearRect(0, 0, 96, 96);
          const setGlow = Inventory.getPrimarySetGlowColor();
          if (setGlow) {
            ctx.fillStyle = setGlow;
            ctx.globalAlpha = 0.22;
            ctx.fillRect(4, 6, 88, 84);
            ctx.globalAlpha = 1;
          }
          renderCharacter(ctx, draft, 0, 0, 6, {
            facing,
            blink,
            showNumber: true,
            pose,
          });
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    },

    unmount() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
    },
  };
}
