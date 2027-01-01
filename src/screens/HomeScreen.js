/**
 * HomeScreen.js — High-energy, thumb-friendly mobile-first arcade hub for PIXEL SQUID.
 * Features an animated 16-bit geometric Squid Game backdrop, glowing spotlight
 * stage pedestal with interactive PlayerSprite (tap to jump/wave), quick loadout
 * slot cycling (01–06), zero-scroll 100dvh mobile layout with fixed 5-tab bottom
 * dock, and balanced flanking live tournament/season cards on desktop.
 */

import { DAILY_SPIN_REWARD, SEASON_ROUNDS } from '../config/constants.js';
import {
  AuctionsIcon,
  CustomizeIcon,
  DailySpinIcon,
  PlayerSprite,
  ProfileIcon,
  RanksIcon,
  ShopIcon,
  WalletIcon,
} from '../components/PixelAssets.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { PerfConfig } from '../state/PerfConfig.js';
import { ShopState } from '../state/ShopState.js';
import { getJson, setJson } from '../state/Storage.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createShopInvoiceLink, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { startCountdownTimer } from '../ui/CountdownTimer.js';
import { renderPixelIcon } from '../ui/PixelIcons.js';
import { renderRarityBadge } from '../ui/RarityFrame.js';
import { showToast } from '../ui/Toast.js';

const EXTRA_SLOTS_KEY = 'pixel_home_extra_loadouts';
const TOTAL_QUICK_SLOTS = 6;

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getExtraLoadouts() {
  const saved = getJson(EXTRA_SLOTS_KEY, null);
  if (Array.isArray(saved) && saved.length === 3) return saved;
  return [
    { id: 3, name: 'Slot 04', equipped: null, savedAt: 0 },
    { id: 4, name: 'Slot 05', equipped: null, savedAt: 0 },
    { id: 5, name: 'Slot 06', equipped: null, savedAt: 0 },
  ];
}

function saveExtraLoadout(extraIdx) {
  const extras = getExtraLoadouts();
  const inv = Inventory.getState();
  extras[extraIdx] = {
    id: 3 + extraIdx,
    name: `Slot 0${4 + extraIdx}`,
    equipped: { ...inv.equipped },
    equippedNumber: inv.equippedNumber || 42,
    equippedNumberCode: inv.equippedNumberCode || null,
    savedAt: Date.now(),
  };
  setJson(EXTRA_SLOTS_KEY, extras);
  return extras[extraIdx];
}

function getAllSixLoadouts() {
  const core = Inventory.getLoadouts().slice(0, 3);
  const extras = getExtraLoadouts();
  return [...core, ...extras];
}

function applyQuickSlot(slotIdx) {
  if (slotIdx < 3) {
    return Inventory.applyLoadoutPreset(slotIdx);
  }
  const extra = getExtraLoadouts()[slotIdx - 3];
  if (!extra || !extra.equipped) return { ok: false, reason: 'empty' };
  const inv = Inventory.getState();
  for (const [slotKey, itemId] of Object.entries(extra.equipped)) {
    if (itemId && inv.owned.includes(itemId)) {
      Inventory.equipItem(itemId);
    } else if (itemId === null) {
      Inventory.unequipSlot(slotKey);
    }
  }
  if (typeof extra.equippedNumber === 'number') {
    Inventory.setEquippedNumber(extra.equippedNumber, extra.equippedNumberCode || null);
  }
  return { ok: true, preset: extra };
}

function computeLevelProgress(xp = 0) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  const xpPerLevel = 250;
  const level = Math.floor(safeXp / xpPerLevel) + 1;
  const currentXp = safeXp % xpPerLevel;
  const segments = Math.max(1, Math.min(10, Math.round((currentXp / xpPerLevel) * 10)));
  return { level, currentXp, xpPerLevel, segments, totalXp: safeXp };
}

function renderPixelTriangleSvg(color = '#00B86B', size = 28) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="7" y="1" width="2" height="2" fill="${color}"/>
    <rect x="6" y="3" width="1" height="2" fill="${color}"/>
    <rect x="9" y="3" width="1" height="2" fill="${color}"/>
    <rect x="5" y="5" width="1" height="2" fill="${color}"/>
    <rect x="10" y="5" width="1" height="2" fill="${color}"/>
    <rect x="4" y="7" width="1" height="2" fill="${color}"/>
    <rect x="11" y="7" width="1" height="2" fill="${color}"/>
    <rect x="3" y="9" width="1" height="2" fill="${color}"/>
    <rect x="12" y="9" width="1" height="2" fill="${color}"/>
    <rect x="2" y="11" width="12" height="2" fill="${color}"/>
  </svg>`;
}

function renderPixelCircleSvg(color = '#FF2D7A', size = 28) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="5" y="1" width="6" height="2" fill="${color}"/>
    <rect x="3" y="3" width="2" height="2" fill="${color}"/>
    <rect x="11" y="3" width="2" height="2" fill="${color}"/>
    <rect x="1" y="5" width="2" height="6" fill="${color}"/>
    <rect x="13" y="5" width="2" height="6" fill="${color}"/>
    <rect x="3" y="11" width="2" height="2" fill="${color}"/>
    <rect x="11" y="11" width="2" height="2" fill="${color}"/>
    <rect x="5" y="13" width="6" height="2" fill="${color}"/>
  </svg>`;
}

function renderPixelSquareSvg(color = '#FFB800', size = 28) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="2" y="2" width="12" height="2" fill="${color}"/>
    <rect x="2" y="12" width="12" height="2" fill="${color}"/>
    <rect x="2" y="4" width="2" height="8" fill="${color}"/>
    <rect x="12" y="4" width="2" height="8" fill="${color}"/>
  </svg>`;
}

function renderStagePedestalSvg() {
  return `
    <svg class="hub-pedestal-svg" viewBox="0 0 96 28" shape-rendering="crispEdges" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <!-- Deep pixel drop shadow -->
      <rect x="10" y="20" width="76" height="6" fill="#000000" opacity="0.65"/>
      <rect x="16" y="24" width="64" height="3" fill="#000000" opacity="0.45"/>
      <!-- Outer silhouette -->
      <rect x="8" y="6" width="80" height="16" fill="#06080D"/>
      <rect x="4" y="8" width="88" height="12" fill="#06080D"/>
      <!-- Checkered top deck -->
      <rect x="8" y="7" width="80" height="8" fill="#172233"/>
      <rect x="12" y="7" width="12" height="4" fill="#21324A"/>
      <rect x="36" y="7" width="12" height="4" fill="#21324A"/>
      <rect x="60" y="7" width="12" height="4" fill="#21324A"/>
      <rect x="24" y="11" width="12" height="4" fill="#21324A"/>
      <rect x="48" y="11" width="12" height="4" fill="#21324A"/>
      <rect x="72" y="11" width="12" height="4" fill="#21324A"/>
      <!-- Glowing inner spotlight tile -->
      <rect x="22" y="8" width="52" height="5" fill="#00B86B" opacity="0.28"/>
      <rect x="28" y="9" width="40" height="3" fill="#36E299" opacity="0.34"/>
      <rect x="34" y="10" width="28" height="1" fill="#FFE066" opacity="0.65"/>
      <!-- Glowing emerald + gold rim stripe -->
      <rect x="6" y="15" width="84" height="2" fill="#00B86B"/>
      <rect x="14" y="15" width="68" height="1" fill="#36E299"/>
      <rect x="34" y="15" width="28" height="2" fill="#FFB800"/>
      <rect x="40" y="15" width="16" height="1" fill="#FFE066"/>
      <!-- Metallic base bevel & gold corner rivets -->
      <rect x="6" y="17" width="84" height="4" fill="#121826"/>
      <rect x="6" y="20" width="84" height="2" fill="#090C14"/>
      <rect x="10" y="18" width="3" height="2" fill="#FFB800"/>
      <rect x="83" y="18" width="3" height="2" fill="#FFB800"/>
      <rect x="36" y="18" width="24" height="1" fill="#2D3A54"/>
    </svg>
  `;
}

function renderHeroBackdrop() {
  return `
    <div class="hub-bg" aria-hidden="true">
      <div class="hub-bg-grid"></div>
      <div class="hub-bg-scan"></div>
      <div class="hub-shape hub-shape--1">${renderPixelTriangleSvg('#00B86B', 42)}</div>
      <div class="hub-shape hub-shape--2">${renderPixelCircleSvg('#FF2D7A', 36)}</div>
      <div class="hub-shape hub-shape--3">${renderPixelSquareSvg('#FFB800', 34)}</div>
      <div class="hub-shape hub-shape--4">${renderPixelTriangleSvg('#00E5FF', 26)}</div>
      <div class="hub-shape hub-shape--5">${renderPixelCircleSvg('#FF2D7A', 28)}</div>
      <div class="hub-shape hub-shape--6">${renderPixelSquareSvg('#00B86B', 30)}</div>
      <div class="hub-shape hub-shape--7">${renderPixelTriangleSvg('#FFB800', 22)}</div>
      <div class="hub-shape hub-shape--8">${renderPixelCircleSvg('#36E299', 24)}</div>
    </div>
  `;
}

function renderPlayerSvgFromState(animState = 'idle', frame = 0) {
  const cfg = Inventory.applyEquippedToCharacter(GameState.character);
  return PlayerSprite({
    tracksuitColor: cfg.bodyColor || '#00B86B',
    skinTone: cfg.skinTone || '#F5C6A0',
    playerNumber: cfg.number || 42,
    numberCode: cfg.numberCode || null,
    hairStyle: cfg.hair || 'short',
    hairColor: cfg.hairColor || '#1F2937',
    mask: cfg.mask || 'none',
    accessory: cfg.accessory || 'none',
    jacket: cfg.jacket || 'none',
    shoes: cfg.shoes || '#FFFFFF',
    plateStyle: cfg.plateStyle || 'plain',
    direction: 'front',
    state: animState,
    frame,
    size: 168,
  });
}

function renderArrowSvg(dir = 'left') {
  if (dir === 'left') {
    return `<svg width="14" height="14" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
      <rect x="7" y="1" width="2" height="2" fill="currentColor"/>
      <rect x="5" y="3" width="2" height="2" fill="currentColor"/>
      <rect x="3" y="5" width="2" height="2" fill="currentColor"/>
      <rect x="5" y="7" width="2" height="2" fill="currentColor"/>
      <rect x="7" y="9" width="2" height="2" fill="currentColor"/>
    </svg>`;
  }
  return `<svg width="14" height="14" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="3" y="1" width="2" height="2" fill="currentColor"/>
    <rect x="5" y="3" width="2" height="2" fill="currentColor"/>
    <rect x="7" y="5" width="2" height="2" fill="currentColor"/>
    <rect x="5" y="7" width="2" height="2" fill="currentColor"/>
    <rect x="3" y="9" width="2" height="2" fill="currentColor"/>
  </svg>`;
}

export function HomeScreen(container, nav) {
  let idleTimerId = null;
  let reactionTimerId = null;
  let stopStarterTimer = null;
  let unsubPerf = null;
  let currentSlotIdx = 0;
  let idleFrame = 0;
  let isReacting = false;

  const openStarterOfferPopup = () => {
    const status = ShopState.getStarterOfferStatus();
    if (!status.shouldShowPopup || !status.bundle) return;
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot || !modalRoot.hidden) return;
    const b = status.bundle;
    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card pixel-panel pixel-panel--gold gift-modal-card" role="dialog" aria-modal="true" data-testid="starter-offer-modal">
          <div class="pixel-panel-header pixel-panel-header--gold">
            ${renderPixelIcon('gift', '#0B0E14', 14)}
            <span>24H STARTER OFFER</span>
            <button type="button" class="px-btn-inline-x" id="btnCloseStarter" aria-label="Close">
              ${renderPixelIcon('cross', '#0B0E14', 12)}
            </button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            ${renderRarityBadge(b.rarity)}
            <span class="deal-countdown" id="starterCountdown">--:--:--</span>
          </div>
          <div style="font-family:var(--font-display);font-size:11px;color:#FFFFFF;">${escapeHtml(b.name)}</div>
          <div class="mono" style="font-size:8px;color:#CBD5E1;">${escapeHtml(b.desc)}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px;background:#0B0E14;border:2px solid #000;">
            <span class="discount-badge">${b.discountPct}% OFF</span>
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="price-strike">${b.originalStars}</span>
              <span style="font-family:var(--font-display);font-size:12px;color:#FFB800;display:inline-flex;align-items:center;gap:3px;">
                ${renderPixelIcon('star', '#FFB800', 14)}${b.priceStars}
              </span>
            </span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="px-btn" id="btnStarterLater">LATER</button>
            <button type="button" class="px-btn px-btn--gold" id="btnStarterBuy">BUY ${b.priceStars}</button>
          </div>
        </div>
      </div>
    `;
    const timerEl = modalRoot.querySelector('#starterCountdown');
    stopStarterTimer = startCountdownTimer(timerEl, () => ShopState.getStarterOfferStatus().remainingMs, { prefix: '' });

    const close = () => {
      if (stopStarterTimer) { stopStarterTimer(); stopStarterTimer = null; }
      ShopState.dismissStarterPopup();
      modalRoot.hidden = true;
      modalRoot.innerHTML = '';
    };
    modalRoot.querySelector('#btnCloseStarter').onclick = close;
    modalRoot.querySelector('#btnStarterLater').onclick = close;
    modalRoot.querySelector('#btnStarterBuy').onclick = async () => {
      const inv = createShopInvoiceLink(b.id, b.priceStars);
      const pay = await openStarsInvoiceModal({
        label: b.name,
        amountStars: b.priceStars,
        description: b.desc,
        invoiceUrl: inv.invoiceUrl,
        type: 'bundle',
        targetId: b.id,
      });
      if (!pay.ok) {
        showToast('PAYMENT CANCELLED', 'error');
        return;
      }
      const res = ShopState.buyBundleWithStars(b.id, pay.chargeId);
      if (res.ok) {
        TelegramBridge.haptic('success');
        showToast('STARTER PACK UNLOCKED!', 'gold');
        close();
        nav.go('inventory');
      } else {
        showToast('PURCHASE FAILED', 'error');
      }
    };
  };

  return {
    mount() {
      const isAdmin = Economy.isAdmin();
      const clickBal = Economy.getBalance();
      const canSpin = Economy.canSpinDaily();
      const spinAmount = DAILY_SPIN_REWARD;
      const currentRound = GameState.season.active ? GameState.season.roundIndex + 1 : 1;
      const publicTourneys = TournamentManager.getPublicTournaments();
      const openTourneys = publicTourneys.length;
      const featuredTourneys = publicTourneys.slice(0, 3);
      const cfg = Inventory.applyEquippedToCharacter(GameState.character);
      const numLabel = cfg.numberCode || String(cfg.number || 42).padStart(2, '0');
      const playerName = String(GameState.playerName || `PLAYER ${numLabel}`).toUpperCase();
      const lvl = computeLevelProgress(GameState.stats.xp);
      const setGlow = Inventory.getPrimarySetGlowColor();
      const loadouts = getAllSixLoadouts();
      const activeSlot = loadouts[currentSlotIdx];
      const slotCode = String(currentSlotIdx + 1).padStart(2, '0');
      const slotText = activeSlot?.equipped
        ? `SLOT ${slotCode} · ${escapeHtml(activeSlot.name || 'SAVED')}`
        : `SLOT ${slotCode} · EMPTY`;

      container.innerHTML = `
        <div class="hub-screen">
          ${renderHeroBackdrop()}

          <!-- COMPACT TOP BAR -->
          <header class="hub-topbar">
            <div class="hub-brand">
              <div class="hub-logo-badge">
                <span class="hub-logo-pixel">PIXEL</span>
                <span class="hub-logo-squid">SQUID</span>
              </div>
              <span class="hub-logo-motif" aria-hidden="true">
                <span class="motif-triangle">△</span>
                <span class="motif-circle">○</span>
                <span class="motif-square">□</span>
              </span>
            </div>

            <div class="hub-topbar-right">
              <div class="hub-bal-pill" id="homeBalanceSlot" data-testid="home-balance" title="Earned $CLICK balance">
                ${renderPixelIcon('coin', '#FFB800', 14)}
                <span class="hub-bal-val mono">${clickBal}</span>
                <span class="hub-bal-unit mono">$CLICK</span>
                ${
                  isAdmin
                    ? `<span class="hub-admin-tag mono" data-testid="admin-click-balance">ADM</span>`
                    : ''
                }
              </div>

              <button
                type="button"
                class="hub-spin-btn ${canSpin ? 'is-unclaimed' : 'is-claimed'}"
                id="btnDailySpin"
                data-testid="daily-spin-btn"
                title="${canSpin ? `Claim +${spinAmount} $CLICK` : 'Daily spin claimed'}"
                aria-label="Daily Spin"
              >
                ${DailySpinIcon({ size: 22 })}
                ${canSpin ? '<span class="hub-spin-dot" aria-hidden="true"></span>' : ''}
              </button>

              <button
                type="button"
                class="px-btn"
                id="btnPerfToggle"
                data-testid="perf-toggle-btn"
                title="Performance Mode: Auto / Lite (2GB RAM) / High"
                aria-label="Toggle performance mode"
                style="min-height:30px;padding:2px 6px;font-size:8px;letter-spacing:0.04em;background:${PerfConfig.isLiteMode() ? '#2B1B0E' : '#121826'};color:${PerfConfig.isLiteMode() ? '#FFE066' : '#5AF0AE'};border:2px solid #000;"
              >
                <span id="perfToggleLabel">${PerfConfig.getLabel()}</span>
              </button>

              <button
                type="button"
                class="hub-profile-btn"
                id="btnProfile"
                data-testid="profile-nav-btn"
                aria-label="Profile"
                title="Player Profile"
              >
                ${ProfileIcon({ size: 22 })}
              </button>
            </div>
          </header>

          <!-- MAIN RESPONSIVE HUB BODY -->
          <div class="hub-body">
            <!-- DESKTOP LEFT RAIL: Season Progress & Stats -->
            <aside class="hub-rail hub-rail--left" aria-label="Season Progress">
              <div class="hub-rail-card">
                <div class="hub-rail-title">
                  <span>SEASON 01</span>
                  <span class="hub-rail-sub mono">ROUND ${currentRound}/6</span>
                </div>
                <div class="hub-season-list">
                  ${SEASON_ROUNDS.map((r) => {
                    const cls =
                      r.round < currentRound
                        ? 'is-done'
                        : r.round === currentRound
                        ? 'is-current'
                        : '';
                    const iconName =
                      r.gameId === 'red_light'
                        ? 'doll'
                        : r.gameId === 'dalgona'
                        ? 'star'
                        : r.gameId === 'glass_bridge'
                        ? 'shield'
                        : r.gameId === 'lights_out'
                        ? 'eye'
                        : r.gameId === 'squid_arena'
                        ? 'crown'
                        : 'rhythm';
                    const iconColor =
                      r.round === currentRound
                        ? '#0B0E14'
                        : r.round < currentRound
                        ? '#FFFFFF'
                        : '#FF2D7A';
                    return `
                      <div class="hub-season-item ${cls}">
                        ${renderPixelIcon(iconName, iconColor, 14)}
                        <span class="hub-season-name">${escapeHtml(r.name)}</span>
                        <span class="hub-season-r mono">R${r.round}</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>

              <div class="hub-rail-card hub-stats-card">
                <div class="hub-stat-cell">
                  <span class="hub-stat-label mono">WINS</span>
                  <span class="hub-stat-val mono">${GameState.stats.seasonsWon}</span>
                </div>
                <div class="hub-stat-cell">
                  <span class="hub-stat-label mono">BEST</span>
                  <span class="hub-stat-val mono">#${GameState.stats.bestRank}</span>
                </div>
                <div class="hub-stat-cell">
                  <span class="hub-stat-label mono">XP</span>
                  <span class="hub-stat-val mono">${lvl.totalXp}</span>
                </div>
              </div>
              ${
                isAdmin
                  ? `<button type="button" class="px-btn hub-admin-btn" id="btnAdminHidden" data-testid="admin-nav-btn">
                       ${renderPixelIcon('shield', '#FF2D7A', 14)}
                       <span>ADMIN CONSOLE</span>
                     </button>`
                  : ''
              }
            </aside>

            <!-- CENTER HERO SHOWCASE + PRIMARY ACTION ZONE -->
            <div class="hub-center">
              <section class="hub-hero" aria-label="Character Stage">
                <div class="hub-spotlight" aria-hidden="true"></div>
                <div class="hub-stage-glow" style="${setGlow ? `background: radial-gradient(ellipse at center, ${setGlow}55 0%, transparent 72%);` : ''}" aria-hidden="true"></div>

                <div class="hub-stage-row">
                  <button
                    type="button"
                    class="hub-arrow-btn"
                    id="btnLoadoutPrev"
                    aria-label="Previous loadout slot"
                    title="Previous Loadout"
                  >
                    ${renderArrowSvg('left')}
                  </button>

                  <div class="hub-sprite-stage">
                    <button
                      type="button"
                      class="hub-sprite-btn"
                      id="btnHeroSprite"
                      aria-label="Tap player to wave"
                      title="Tap to cheer!"
                    >
                      <span class="hub-emote-pop mono" id="hubEmotePop" hidden>HI!</span>
                      <span class="hub-sprite-wrap" id="hubSpriteWrap">
                        ${renderPlayerSvgFromState('idle', 0)}
                      </span>
                    </button>
                    ${renderStagePedestalSvg()}
                  </div>

                  <button
                    type="button"
                    class="hub-arrow-btn"
                    id="btnLoadoutNext"
                    aria-label="Next loadout slot"
                    title="Next Loadout"
                  >
                    ${renderArrowSvg('right')}
                  </button>
                </div>

                <div class="hub-hero-info">
                  <div class="hub-player-tag">
                    <span class="hub-player-num mono">#${escapeHtml(numLabel)}</span>
                    <span class="hub-player-name">${escapeHtml(playerName)}</span>
                  </div>

                  <div class="hub-xp-row" aria-label="Level ${lvl.level}, ${lvl.currentXp} of ${lvl.xpPerLevel} XP">
                    <span class="hub-lvl-badge mono">LV ${lvl.level}</span>
                    <div class="hub-xp-bar" aria-hidden="true">
                      ${Array.from({ length: 10 }, (_, i) =>
                        `<span class="hub-xp-seg ${i < lvl.segments ? 'is-on' : ''}"></span>`
                      ).join('')}
                    </div>
                    <span class="hub-xp-num mono">${lvl.currentXp}/${lvl.xpPerLevel}</span>
                  </div>

                  <div class="hub-under-stage">
                    <button
                      type="button"
                      class="hub-slot-chip mono"
                      id="btnSlotBadge"
                      title="Manage Loadout Slots"
                    >
                      <span id="hubSlotLabel">${slotText}</span>
                    </button>
                    <button
                      type="button"
                      class="hub-customize-btn"
                      id="btnCustomize"
                      data-testid="customize-nav-btn"
                    >
                      ${CustomizeIcon({ size: 16 })}
                      <span>CUSTOMIZE</span>
                    </button>
                  </div>
                </div>
              </section>

              <!-- PRIMARY ACTION ZONE (LOWER-MIDDLE) -->
              <section class="hub-cta-zone" aria-label="Play Actions">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;">
                  <button
                    type="button"
                    class="hub-tourney-btn"
                    id="btnTournaments"
                    data-testid="tournaments-nav-btn"
                    style="font-size:clamp(8px,2.2vw,10px);padding:8px 8px;"
                  >
                    ${renderPixelIcon('trophy', '#0B0E14', 16)}
                    <span>TOURNEYS (${openTourneys})</span>
                  </button>
                  <button
                    type="button"
                    class="px-btn px-btn--cyan"
                    id="btnPracticeModes"
                    data-testid="practice-modes-btn"
                    style="min-height:46px;font-family:var(--font-display);font-size:clamp(8px,2.2vw,10px);padding:8px 8px;"
                  >
                    ${renderPixelIcon('target', '#0B0E14', 16)}
                    <span>PRACTICE</span>
                  </button>
                </div>

                <button
                  type="button"
                  class="hub-play-btn"
                  id="btnEnterArena"
                  data-testid="enter-arena-btn"
                >
                  <span class="hub-play-shine" aria-hidden="true"></span>
                  ${renderPixelIcon('play', '#FFFFFF', 22)}
                  <span>ENTER ARENA</span>
                </button>
              </section>
            </div>

            <!-- DESKTOP RIGHT RAIL: Live Tournaments & Daily Spin Card -->
            <aside class="hub-rail hub-rail--right" aria-label="Live Tournaments">
              <div class="hub-rail-card">
                <div class="hub-rail-title">
                  <span>LIVE EVENTS</span>
                  <span class="hub-rail-sub mono">${openTourneys} OPEN</span>
                </div>
                <div class="hub-event-list">
                  ${
                    featuredTourneys.length > 0
                      ? featuredTourneys.map((t) => `
                          <button type="button" class="hub-event-row" data-tourney-id="${escapeHtml(t.id)}">
                            <div class="hub-event-meta">
                              <span class="hub-event-name">${escapeHtml(t.name)}</span>
                              <span class="hub-event-sub mono">${t.participants?.length || 0}/${t.maxPlayers} · ${t.currency === 'CLICK' ? `${t.prizePool} $CLICK` : `${t.prizePool} ★`}</span>
                            </div>
                            <span class="hub-event-go mono">${t.status === 'LIVE' ? 'LIVE' : 'JOIN'}</span>
                          </button>
                        `).join('')
                      : `<div class="hub-event-empty mono">NO OPEN ROOMS</div>`
                  }
                </div>
              </div>

              <div class="hub-rail-card hub-spin-card ${canSpin ? 'is-ready' : ''}">
                <div class="hub-spin-card-head">
                  ${DailySpinIcon({ size: 28 })}
                  <div>
                    <div class="hub-spin-card-title">DAILY SPIN</div>
                    <div class="hub-spin-card-sub mono">+${spinAmount} $CLICK</div>
                  </div>
                </div>
                <button
                  type="button"
                  class="px-btn ${canSpin ? 'px-btn--gold' : ''} hub-spin-card-btn"
                  id="btnDailySpinCard"
                  ${canSpin ? '' : 'disabled'}
                >
                  ${canSpin ? 'CLAIM REWARD' : 'CLAIMED TODAY'}
                </button>
              </div>
            </aside>
          </div>

          <!-- FIXED 5-TAB BOTTOM NAVIGATION DOCK (THUMB ZONE) -->
          <nav class="hub-dock" aria-label="Main navigation">
            <button type="button" class="hub-dock-tab" id="btnShop" data-testid="shop-nav-btn">
              ${ShopIcon({ size: 22 })}
              <span>SHOP</span>
            </button>
            <button type="button" class="hub-dock-tab" id="btnInventory" data-testid="inventory-nav-btn">
              ${CustomizeIcon({ size: 22 })}
              <span>LOADOUTS</span>
            </button>
            <button type="button" class="hub-dock-tab" id="btnAuctions" data-testid="auctions-nav-btn">
              ${AuctionsIcon({ size: 22 })}
              <span>AUCTIONS</span>
            </button>
            <button type="button" class="hub-dock-tab" id="btnLeaderboard" data-testid="leaderboard-nav-btn">
              ${RanksIcon({ size: 22 })}
              <span>RANKS</span>
            </button>
            <button type="button" class="hub-dock-tab" id="btnWallet" data-testid="wallet-nav-btn">
              ${WalletIcon({ size: 22 })}
              <span>WALLET</span>
            </button>
          </nav>
        </div>
      `;

      const spriteWrap = container.querySelector('#hubSpriteWrap');
      const spriteBtn = container.querySelector('#btnHeroSprite');
      const emotePop = container.querySelector('#hubEmotePop');
      const slotLabelEl = container.querySelector('#hubSlotLabel');
      const balSlot = container.querySelector('#homeBalanceSlot');
      const spinTopBtn = container.querySelector('#btnDailySpin');
      const spinCardBtn = container.querySelector('#btnDailySpinCard');

      const refreshSprite = (animState = 'idle') => {
        if (!spriteWrap) return;
        spriteWrap.innerHTML = renderPlayerSvgFromState(animState, idleFrame);
      };

      const refreshPlayerBadge = () => {
        const nextCfg = Inventory.applyEquippedToCharacter(GameState.character);
        const nextCode = nextCfg.numberCode || String(nextCfg.number || 42).padStart(2, '0');
        const numEl = container.querySelector('.hub-player-num');
        if (numEl) numEl.textContent = `#${nextCode}`;
      };

      // Crisp stepped 2-frame idle breathing animation
      idleTimerId = window.setInterval(() => {
        if (isReacting) return;
        idleFrame = (idleFrame + 1) % 2;
        refreshSprite('idle');
      }, 640);

      // Tap character stage for jump/wave celebration
      const cheers = ['HI!', 'GO!', 'GL!', 'GG!'];
      let cheerIdx = 0;
      if (spriteBtn) {
        spriteBtn.onclick = () => {
          TelegramBridge.haptic('light');
          isReacting = true;
          idleFrame = (idleFrame + 1) % 2;
          refreshSprite('running');
          spriteBtn.classList.remove('is-jumping');
          void spriteBtn.offsetWidth;
          spriteBtn.classList.add('is-jumping');
          if (emotePop) {
            emotePop.textContent = cheers[cheerIdx % cheers.length];
            cheerIdx += 1;
            emotePop.hidden = false;
            emotePop.classList.remove('is-popping');
            void emotePop.offsetWidth;
            emotePop.classList.add('is-popping');
          }
          if (reactionTimerId) clearTimeout(reactionTimerId);
          reactionTimerId = window.setTimeout(() => {
            isReacting = false;
            spriteBtn.classList.remove('is-jumping');
            if (emotePop) emotePop.hidden = true;
            refreshSprite('idle');
          }, 680);
        };
      }

      // Cycle Loadout Slots 01–06 via left/right pixel arrows
      const updateSlotDisplay = (idx, didApply = false) => {
        const slots = getAllSixLoadouts();
        const slot = slots[idx];
        const code = String(idx + 1).padStart(2, '0');
        if (slotLabelEl) {
          slotLabelEl.textContent = slot?.equipped
            ? `SLOT ${code} · ${String(slot.name || 'SAVED').toUpperCase()}`
            : `SLOT ${code} · EMPTY`;
        }
        if (didApply) {
          refreshSprite('idle');
          refreshPlayerBadge();
          showToast(`LOADED ${slot?.name || `SLOT ${code}`}`, 'info');
        }
      };

      const cycleLoadout = (delta) => {
        currentSlotIdx = (currentSlotIdx + delta + TOTAL_QUICK_SLOTS) % TOTAL_QUICK_SLOTS;
        TelegramBridge.haptic('light');
        const res = applyQuickSlot(currentSlotIdx);
        updateSlotDisplay(currentSlotIdx, res.ok);
        if (!res.ok) {
          const code = String(currentSlotIdx + 1).padStart(2, '0');
          showToast(`SLOT ${code} EMPTY · TAP TO SAVE`, 'info');
        }
      };

      container.querySelector('#btnLoadoutPrev').onclick = () => cycleLoadout(-1);
      container.querySelector('#btnLoadoutNext').onclick = () => cycleLoadout(1);
      container.querySelector('#btnSlotBadge').onclick = () => {
        const slots = getAllSixLoadouts();
        if (currentSlotIdx >= 3 && !slots[currentSlotIdx]?.equipped) {
          const saved = saveExtraLoadout(currentSlotIdx - 3);
          updateSlotDisplay(currentSlotIdx, true);
          showToast(`SAVED ${saved.name.toUpperCase()}`, 'success');
          TelegramBridge.haptic('success');
        } else {
          nav.go('inventory');
        }
      };

      // Claim Daily Spin (synced across topbar trigger & desktop card)
      const handleDailySpin = () => {
        const res = Economy.claimDailySpin();
        if (res.ok) {
          TelegramBridge.haptic('success');
          const nextBal = Economy.getBalance();
          if (balSlot) {
            const valEl = balSlot.querySelector('.hub-bal-val');
            if (valEl) valEl.textContent = String(nextBal);
          }
          if (spinTopBtn) {
            spinTopBtn.classList.remove('is-unclaimed');
            spinTopBtn.classList.add('is-claimed');
            spinTopBtn.title = 'Daily spin claimed';
            spinTopBtn.querySelector('.hub-spin-dot')?.remove();
          }
          if (spinCardBtn) {
            spinCardBtn.disabled = true;
            spinCardBtn.classList.remove('px-btn--gold');
            spinCardBtn.textContent = 'CLAIMED TODAY';
          }
          container.querySelector('.hub-spin-card')?.classList.remove('is-ready');
          showToast(`+${res.reward} $CLICK CLAIMED`, 'gold');
        } else {
          showToast('DAILY SPIN ALREADY CLAIMED', 'info');
        }
      };
      if (spinTopBtn) spinTopBtn.onclick = handleDailySpin;
      if (spinCardBtn) spinCardBtn.onclick = handleDailySpin;

      // Primary actions & navigation
      container.querySelector('#btnEnterArena').onclick = () => {
        TelegramBridge.haptic('medium');
        if (!GameState.season.active) {
          GameState.startNewSeason();
        }
        nav.go('lobby');
      };
      container.querySelector('#btnTournaments').onclick = () => {
        TelegramBridge.haptic('light');
        nav.go('tournaments');
      };
      container.querySelector('#btnPracticeModes').onclick = () => {
        TelegramBridge.haptic('light');
        const modalRoot = document.getElementById('modal-root');
        if (!modalRoot) return;
        const modes = [
          {
            id: 'red_light',
            round: 1,
            name: 'Red Light / Green Light',
            sub: 'R1 · STOP ON RED OR GET ELIMINATED',
            diff: 'HARD',
            color: '#00B86B',
            icon: 'doll',
            durationSec: 30,
          },
          {
            id: 'dalgona',
            round: 2,
            name: 'Dalgona Honeycomb',
            sub: 'R2 · NEEDLE HEAT · TREMOR · GUARD SHADOW',
            diff: 'EXTREME',
            color: '#FFB800',
            icon: 'star',
            durationSec: 45,
          },
          {
            id: 'lights_out',
            round: 3,
            name: 'Lights Out: Midnight Dormitory',
            sub: 'R3 · 01:30 PRACTICE · MIDNIGHT DECREES',
            diff: 'EXTREME',
            color: '#FF2A4B',
            icon: 'eye',
            durationSec: 90,
          },
          {
            id: 'glass_bridge',
            round: 4,
            name: 'Glass Stepping Stones',
            sub: 'R4 · 12 STEPS · LIGHTS-OUT MEMORY',
            diff: 'BRUTAL',
            color: '#00E5FF',
            icon: 'shield',
            durationSec: 55,
          },
          {
            id: 'squid_arena',
            round: 5,
            name: 'The Royal Betrayal: Apex Court',
            sub: 'FINALE · GAMBITS · 2D PHYSICS · LIGHTNING CAGE',
            diff: 'FINAL',
            color: '#FFB800',
            icon: 'crown',
            durationSec: 75,
          },
        ];
        modalRoot.hidden = false;
        modalRoot.innerHTML = `
          <div class="modal-backdrop">
            <div class="modal-card pixel-panel pixel-panel--cyan" role="dialog" aria-modal="true" data-testid="practice-modal" style="max-width:420px;width:100%;">
              <div class="pixel-panel-header pixel-panel-header--cyan">
                ${renderPixelIcon('target', '#0B0E14', 14)}
                <span>PRACTICE MODE SELECT</span>
                <button type="button" class="px-btn-inline-x" id="btnClosePractice" aria-label="Close">
                  ${renderPixelIcon('cross', '#0B0E14', 12)}
                </button>
              </div>
              <div class="mono" style="font-size:10px;color:#9FB0D4;margin-bottom:10px;">
                TRAIN FREE BEFORE RISKING STARS IN TOURNAMENTS
              </div>
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${modes
                  .map(
                    (m) => `
                  <button type="button" class="practice-mode-card" data-practice-game="${m.id}" data-testid="practice-${m.id}" style="border-color:#000;box-shadow:inset 0 0 0 2px ${m.color}, 4px 4px 0 #000;">
                    <div class="practice-mode-icon" style="border-color:${m.color};">
                      ${renderPixelIcon(m.icon, m.color, 20)}
                    </div>
                    <div style="flex:1;text-align:left;min-width:0;">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                        <span style="font-family:var(--font-display);font-size:9px;color:#FFFFFF;">${m.name.toUpperCase()}</span>
                        <span class="mono" style="font-size:8px;font-weight:700;padding:2px 5px;background:${m.color};color:#0B0E14;border:1px solid #000;">${m.diff}</span>
                      </div>
                      <div class="mono" style="font-size:9px;color:#9FB0D4;margin-top:4px;">${m.sub}</div>
                    </div>
                  </button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>
        `;
        const closePractice = () => {
          modalRoot.hidden = true;
          modalRoot.innerHTML = '';
        };
        modalRoot.querySelector('#btnClosePractice').onclick = closePractice;
        modalRoot.querySelectorAll('[data-practice-game]').forEach((btn) => {
          btn.onclick = () => {
            const pick = modes.find((m) => m.id === btn.dataset.practiceGame);
            closePractice();
            if (!pick) return;
            TelegramBridge.haptic('medium');
            nav.go('arena', {
              roundSpec: {
                round: pick.round,
                totalRounds: 3,
                gameId: pick.id,
                name: pick.name,
                subtitle: `Practice · ${pick.diff}`,
                durationSec: pick.durationSec,
                practice: true,
              },
            });
          };
        });
      };
      container.querySelector('#btnCustomize').onclick = () => nav.go('customize');
      container.querySelector('#btnShop').onclick = () => nav.go('shop');
      container.querySelector('#btnInventory').onclick = () => nav.go('inventory');
      container.querySelector('#btnAuctions').onclick = () => nav.go('auctions');
      container.querySelector('#btnLeaderboard').onclick = () => nav.go('leaderboard');
      container.querySelector('#btnWallet').onclick = () => nav.go('wallet');
      container.querySelector('#btnProfile').onclick = () => nav.go('profile');

      const adminBtn = container.querySelector('#btnAdminHidden');
      if (adminBtn) adminBtn.onclick = () => nav.go('admin');

      const perfBtn = container.querySelector('#btnPerfToggle');
      const perfLabel = container.querySelector('#perfToggleLabel');
      const syncPerfBtn = () => {
        if (perfLabel) perfLabel.textContent = PerfConfig.getLabel();
        if (perfBtn) {
          perfBtn.style.background = PerfConfig.isLiteMode() ? '#2B1B0E' : '#121826';
          perfBtn.style.color = PerfConfig.isLiteMode() ? '#FFE066' : '#5AF0AE';
        }
      };
      if (perfBtn) {
        perfBtn.onclick = () => {
          TelegramBridge.haptic('light');
          const next = PerfConfig.cycleMode();
          syncPerfBtn();
          showToast(`PERF: ${next}${next === 'AUTO' ? ` (${PerfConfig.getEffectiveQuality()})` : ''}`, 'info');
        };
      }
      if (unsubPerf) unsubPerf();
      unsubPerf = PerfConfig.subscribe(syncPerfBtn);

      container.querySelectorAll('.hub-event-row[data-tourney-id]').forEach((row) => {
        row.onclick = () => {
          TelegramBridge.haptic('light');
          nav.go('tournaments');
        };
      });

      // Keep one-time 24h Starter Offer popup for new players
      openStarterOfferPopup();
    },

    unmount() {
      if (idleTimerId) { clearInterval(idleTimerId); idleTimerId = null; }
      if (reactionTimerId) { clearTimeout(reactionTimerId); reactionTimerId = null; }
      if (stopStarterTimer) { stopStarterTimer(); stopStarterTimer = null; }
      if (unsubPerf) { unsubPerf(); unsubPerf = null; }
    },
  };
}
