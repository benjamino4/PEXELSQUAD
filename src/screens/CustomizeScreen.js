/**
 * CustomizeScreen.js — Live 12x12 pixel Character Creator with 8x animated preview,
 * facing controls, tracksuit/skin/hair/shoes/mask/accessory/trail customization,
 * Shop unlock awareness, Randomize, Save, and PNG export.
 */

import {
  ACCESSORY_TYPES,
  FACING_DIRECTIONS,
  HAIR_STYLES,
  MASK_TYPES,
  PALETTE,
} from '../config/palette.js';
import {
  clampPlayerNumber,
  exportCharacterPng,
  formatPlayerNumber,
  randomizeCharacter,
  renderCharacter,
} from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { showToast } from '../ui/Toast.js';

export function CustomizeScreen(container, nav) {
  let draft = { ...GameState.character };
  let facing = 'down';
  let rafId = null;

  const ensureOwnedPick = (slot, value) => {
    if (Economy.isCosmeticUnlocked(slot, value)) return true;
    const item = Economy.getShopItemBySlotValue(slot, value);
    showToast(
      item ? `Unlock "${item.title}" in Shop (${item.price} $CLICK)` : 'Unlock item in Shop',
      'error'
    );
    return false;
  };

  const renderUI = () => {
    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnBackHome" data-testid="custom-back-btn">
          ← HOME
        </button>
        <h2 class="topbar-title">CUSTOMIZE</h2>
        <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
      </div>

      <section class="px-card creator-stage">
        <div class="creator-preview-box">
          <canvas
            id="creatorPreview"
            class="pixelated"
            width="96"
            height="96"
            aria-label="Live pixel avatar preview"
          ></canvas>
        </div>
        <div class="creator-meta">
          <div class="mono" style="font-size:13px;font-weight:800;">
            PLAYER #${formatPlayerNumber(draft.number)}
          </div>
          <div class="facing-row">
            ${FACING_DIRECTIONS.map((dir) => {
              const arrows = { down: '↓', up: '↑', left: '←', right: '→' };
              return `<button type="button" class="facing-btn ${
                facing === dir ? 'is-active' : ''
              }" data-facing="${dir}">${arrows[dir]}</button>`;
            }).join('')}
          </div>
          <div style="font-size:11px;color:var(--text-muted);">
            12×12 SPRITE · TRAIL <span style="color:${draft.trail};font-weight:800;">■</span>
          </div>
        </div>
      </section>

      <div class="creator-sections">
        <section class="px-card">
          <div class="section-label">
            <span>Tracksuit Color</span>
            <span class="section-value">${draft.bodyColor}</span>
          </div>
          <div class="swatch-grid">
            ${PALETTE.bodyColors
              .map((sw) => {
                const locked = !Economy.isCosmeticUnlocked('bodyColor', sw.hex);
                const selected = draft.bodyColor.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:${
                  sw.hex === '#FFFFFF' || sw.hex === '#FFB800' ? '#0B0E14' : '#FFFFFF'
                }" data-slot="bodyColor" data-val="${sw.hex}" title="${sw.label}">${
                  locked ? '🔒' : selected ? '✓' : ''
                }</button>`;
              })
              .join('')}
          </div>
        </section>

        <section class="px-card">
          <div class="section-label">
            <span>Skin Tone & Number (1–99)</span>
            <span class="section-value">#${formatPlayerNumber(draft.number)}</span>
          </div>
          <div class="swatch-grid" style="margin-bottom:10px;">
            ${PALETTE.skinTones
              .map((sw) => {
                const selected = draft.skinTone.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                }" style="background:${sw.hex};color:#0B0E14" data-slot="skinTone" data-val="${
                  sw.hex
                }" title="${sw.label}">${selected ? '✓' : ''}</button>`;
              })
              .join('')}
          </div>
          <div class="number-row">
            <input type="range" min="1" max="99" value="${draft.number}" id="numRange" class="number-slider" />
            <input type="number" min="1" max="99" value="${draft.number}" id="numInput" class="number-input" />
          </div>
        </section>

        <section class="px-card">
          <div class="section-label">
            <span>Hair Style & Color</span>
            <span class="section-value">${draft.hairStyle}</span>
          </div>
          <div class="chip-grid" style="margin-bottom:10px;">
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
                }" title="${sw.label}">${selected ? '✓' : ''}</button>`;
              })
              .join('')}
          </div>
        </section>

        <section class="px-card">
          <div class="section-label">
            <span>Mask (Face / △ / ○ / □)</span>
            <span class="section-value">${draft.mask || 'Face'}</span>
          </div>
          <div class="chip-grid" style="grid-template-columns:repeat(4,1fr);">
            ${MASK_TYPES.map((m) => {
              const label = m === null ? 'Face' : m === 'triangle' ? '△' : m === 'circle' ? '○' : '□';
              const val = m === null ? 'null' : m;
              const locked = m !== null && !Economy.isCosmeticUnlocked('mask', m);
              return `<button type="button" class="chip-btn ${
                draft.mask === m ? 'is-selected' : ''
              } ${locked ? 'is-locked' : ''}" data-slot="mask" data-val="${val}">${
                locked ? `🔒 ${label}` : label
              }</button>`;
            }).join('')}
          </div>
        </section>

        <section class="px-card">
          <div class="section-label">
            <span>Accessory</span>
            <span class="section-value">${draft.accessory}</span>
          </div>
          <div class="chip-grid">
            ${ACCESSORY_TYPES.map((acc) => {
              const locked = !Economy.isCosmeticUnlocked('accessory', acc);
              return `<button type="button" class="chip-btn ${
                draft.accessory === acc ? 'is-selected' : ''
              } ${locked ? 'is-locked' : ''}" data-slot="accessory" data-val="${acc}">${
                locked ? `🔒 ${acc}` : acc
              }</button>`;
            }).join('')}
          </div>
        </section>

        <section class="px-card">
          <div class="section-label">
            <span>Shoes & Sprint Trail</span>
          </div>
          <div class="swatch-grid" style="grid-template-columns:repeat(5,1fr);margin-bottom:8px;">
            ${PALETTE.shoes
              .map((sw) => {
                const locked = !Economy.isCosmeticUnlocked('shoes', sw.hex);
                const selected = draft.shoes.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:${
                  sw.hex === '#FFFFFF' || sw.hex === '#FFB800' ? '#0B0E14' : '#FFFFFF'
                }" data-slot="shoes" data-val="${sw.hex}">${locked ? '🔒' : selected ? '✓' : ''}</button>`;
              })
              .join('')}
          </div>
          <div class="swatch-grid" style="grid-template-columns:repeat(6,1fr);">
            ${PALETTE.trails
              .map((sw) => {
                const locked = !Economy.isCosmeticUnlocked('trail', sw.hex);
                const selected = draft.trail.toUpperCase() === sw.hex.toUpperCase();
                return `<button type="button" class="swatch-btn ${
                  selected ? 'is-selected' : ''
                } ${locked ? 'is-locked' : ''}" style="background:${sw.hex};color:#0B0E14" data-slot="trail" data-val="${
                  sw.hex
                }">${locked ? '🔒' : selected ? '✓' : ''}</button>`;
              })
              .join('')}
          </div>
        </section>
      </div>

      <div class="creator-footer">
        <button type="button" class="px-btn" id="btnRandom" data-testid="custom-random-btn">
          🎲 RANDOM
        </button>
        <button type="button" class="px-btn px-btn--green" id="btnSave" data-testid="custom-save-btn">
          💾 SAVE
        </button>
        <button type="button" class="px-btn px-btn--gold" id="btnExport" data-testid="custom-export-btn">
          ⬇ PNG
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

    container.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.onclick = () => {
        const slot = btn.dataset.slot;
        const raw = btn.dataset.val;
        const val = slot === 'mask' && raw === 'null' ? null : raw;
        if (!ensureOwnedPick(slot, val)) return;
        draft = { ...draft, [slot]: val };
        TelegramBridge.haptic('light');
        renderUI();
      };
    });

    const numRange = container.querySelector('#numRange');
    const numInput = container.querySelector('#numInput');
    numRange.oninput = () => {
      draft.number = clampPlayerNumber(numRange.value);
      numInput.value = String(draft.number);
    };
    numInput.onchange = () => {
      draft.number = clampPlayerNumber(numInput.value);
      renderUI();
    };

    container.querySelector('#btnRandom').onclick = () => {
      let candidate = randomizeCharacter();
      // Guarantee randomized picks respect unlocked cosmetics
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
      draft = candidate;
      TelegramBridge.haptic('light');
      renderUI();
    };

    container.querySelector('#btnSave').onclick = () => {
      GameState.setCharacter(draft, true);
      TelegramBridge.haptic('success');
      showToast('Character saved!', 'success');
      nav.go('home');
    };

    container.querySelector('#btnExport').onclick = () => {
      GameState.setCharacter(draft, true);
      exportCharacterPng(draft, 8);
      showToast('Exported 96×96 PNG!', 'gold');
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
          const blink = (now % 3000) > 2860;
          ctx.clearRect(0, 0, 96, 96);
          renderCharacter(ctx, draft, 0, 0, 8, {
            facing,
            blink,
            showNumber: true,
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
