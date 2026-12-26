/**
 * HomeScreen.js — Main hub for PIXEL SQUID: Stars header (with secondary
 * $CLICK counter visible strictly to admins), Daily Spin (+20 Stars / +20 $CLICK admin),
 * 6-round roadmap, avatar stage, and navigation.
 */

import { DAILY_SPIN_REWARD, SEASON_ROUNDS } from '../config/constants.js';
import { formatPlayerNumber, IDLE_POSES, renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { ShopState } from '../state/ShopState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { createShopInvoiceLink, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { startCountdownTimer } from '../ui/CountdownTimer.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { renderBannerBar, renderRarityBadge } from '../ui/RarityFrame.js';
import { showToast } from '../ui/Toast.js';

export function HomeScreen(container, nav) {
  let rafId = null;
  let stopStarterTimer = null;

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
          <div style="font-family:var(--font-display);font-size:11px;color:#FFFFFF;">${b.name}</div>
          <div class="mono" style="font-size:8px;color:#CBD5E1;">${b.desc}</div>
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
      const spinLabel = `+${spinAmount} $CLICK`;
      const currentRound = GameState.season.active
        ? GameState.season.roundIndex + 1
        : 1;
      const openTourneys = TournamentManager.getPublicTournaments().length;

      container.innerHTML = `
        <header class="home-header">
          <div class="brand-lockup">
            <h1 class="brand-title">
              <span class="brand-pixel">PIXEL</span>
              <span class="brand-squid">SQUID</span>
            </h1>
            <div class="brand-sub">
              <span class="motif-row">
                <span class="motif-triangle">△</span>
                <span class="motif-circle">○</span>
                <span class="motif-square">□</span>
              </span>
              SEASON 01 · 500 PLAYERS
            </div>
          </div>
          <div id="homeBalanceSlot">
            ${renderCurrencyHeader(isAdmin, clickBal, 'home-balance')}
          </div>
        </header>

        <section class="pixel-panel pixel-panel--green hero-stage">
          <div class="pixel-avatar-frame hero-canvas-wrap">
            <canvas
              id="homePreviewCanvas"
              class="pixelated"
              width="96"
              height="96"
              aria-label="Your pixel avatar"
            ></canvas>
            <div class="pixel-pedestal" aria-hidden="true"></div>
          </div>
          <div style="width:100%;max-width:260px;">
            ${renderBannerBar(Inventory.getEquippedBanner(), GameState.playerName, GameState.character.number, { compact: true })}
          </div>
          <div class="hero-meta">
            XP ${GameState.stats.xp} · WINS ${GameState.stats.seasonsWon} · BEST #${GameState.stats.bestRank}
          </div>
          <div class="season-track" aria-label="6-Round Season Progress">
            ${SEASON_ROUNDS.map((r) => {
              const cls =
                r.round < currentRound
                  ? 'is-done'
                  : r.round === currentRound
                  ? 'is-current'
                  : '';
              const iconName = r.gameId === 'red_light' ? 'doll' : 'rhythm';
              const iconColor =
                r.round === currentRound
                  ? '#0B0E14'
                  : r.round < currentRound
                  ? '#FFFFFF'
                  : '#FF2D7A';
              const label = r.gameId === 'red_light' ? `R${r.round} RL` : `R${r.round} RS`;
              return `<div class="season-pip ${cls}">${renderPixelIcon(iconName, iconColor, 14)}<span>${label}</span></div>`;
            }).join('')}
          </div>
        </section>

        <div class="home-actions">
          <button
            type="button"
            class="px-btn px-btn--green px-btn--full"
            id="btnEnterArena"
            data-testid="enter-arena-btn"
          >
            ${renderPixelIcon('play', '#FFFFFF', 16)}
            <span>ENTER ARENA</span>
          </button>

          <button
            type="button"
            class="px-btn px-btn--gold px-btn--full"
            id="btnTournaments"
            data-testid="tournaments-nav-btn"
          >
            ${renderPixelIcon('trophy', '#0B0E14', 16)}
            <span>TOURNAMENTS (${openTourneys} LIVE)</span>
          </button>

          <div class="home-grid">
            <button type="button" class="px-btn" id="btnCustomize" data-testid="customize-nav-btn">
              ${renderPixelIcon('customize', '#FFFFFF', 16)}
              <span>CUSTOMIZE</span>
            </button>
            <button type="button" class="px-btn" id="btnShop" data-testid="shop-nav-btn">
              ${renderPixelIcon('shop', '#FFB800', 16)}
              <span>SHOP</span>
            </button>
            <button type="button" class="px-btn" id="btnLeaderboard" data-testid="leaderboard-nav-btn">
              ${renderPixelIcon('leaderboard', '#00B86B', 16)}
              <span>RANKS</span>
            </button>
            <button type="button" class="px-btn" id="btnProfile" data-testid="profile-nav-btn">
              ${renderPixelIcon('profile', '#00E5FF', 16)}
              <span>PROFILE</span>
            </button>
            <button type="button" class="px-btn" id="btnAuctions" data-testid="auctions-nav-btn">
              ${renderPixelIcon('star', '#FFB800', 16)}
              <span>AUCTIONS</span>
            </button>
            <button type="button" class="px-btn" id="btnWallet" data-testid="wallet-nav-btn">
              ${renderPixelIcon('coin', '#00E5FF', 16)}
              <span>WALLET</span>
            </button>
          </div>
          <button
            type="button"
            class="px-btn px-btn--pink px-btn--full"
            id="btnInventory"
            data-testid="inventory-nav-btn"
          >
            ${renderPixelIcon('backpack', '#FFFFFF', 16)}
            <span>INVENTORY &amp; LOADOUTS</span>
          </button>
          ${
            isAdmin
              ? `<button type="button" class="px-btn px-btn--full" id="btnAdminHidden" data-testid="admin-nav-btn" style="border-color:#FF2D7A;color:#FF2D7A;">
                   ${renderPixelIcon('shield', '#FF2D7A', 14)}
                   <span>ADMIN CONSOLE</span>
                 </button>`
              : ''
          }
        </div>

        <div class="pixel-panel pixel-panel--dashed spin-strip">
          <div class="spin-strip-info">
            ${renderPixelIcon('gift', '#FFB800', 22, canSpin ? 'px-svg--float' : '')}
            <div>
              <div class="spin-title">DAILY SPIN</div>
              <div class="spin-sub">${spinLabel}</div>
            </div>
          </div>
          <div id="spinActionSlot">
            ${
              canSpin
                ? `<button type="button" class="px-btn px-btn--gold" id="btnDailySpin" data-testid="daily-spin-btn">
                     ${renderPixelIcon(isAdmin ? 'coin' : 'star', '#0B0E14', 14)}
                     <span>+${spinAmount}</span>
                   </button>`
                : `<span class="pixel-stamp" data-testid="daily-spin-btn">
                     ${renderPixelIcon('check', '#8F9BBF', 12)}
                     <span>CLAIMED</span>
                   </span>`
            }
          </div>
        </div>
      `;

      const canvas = container.querySelector('#homePreviewCanvas');
      const ctx = canvas?.getContext('2d');

      const animate = (now) => {
        if (ctx) {
          const blink = (now % 3200) > 3040;
          const idlePose = IDLE_POSES[Math.floor(now / 520) % 2];
          ctx.clearRect(0, 0, 96, 96);
          const setGlow = Inventory.getPrimarySetGlowColor();
          if (setGlow) {
            ctx.fillStyle = setGlow;
            ctx.globalAlpha = 0.22;
            ctx.fillRect(4, 6, 88, 84);
            ctx.globalAlpha = 1;
          }
          renderCharacter(ctx, GameState.character, 0, 0, 6, {
            facing: 'down',
            blink,
            showNumber: true,
            pose: idlePose,
          });
        }
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);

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
      container.querySelector('#btnCustomize').onclick = () => nav.go('customize');
      container.querySelector('#btnShop').onclick = () => nav.go('shop');
      container.querySelector('#btnInventory').onclick = () => nav.go('inventory');
      container.querySelector('#btnAuctions').onclick = () => nav.go('auctions');
      container.querySelector('#btnWallet').onclick = () => nav.go('wallet');
      container.querySelector('#btnLeaderboard').onclick = () => nav.go('leaderboard');
      container.querySelector('#btnProfile').onclick = () => nav.go('profile');
      const adminBtn = container.querySelector('#btnAdminHidden');
      if (adminBtn) adminBtn.onclick = () => nav.go('admin');

      // Show one-time 24h Starter Offer popup for new players
      openStarterOfferPopup();

      const spinBtn = container.querySelector('#btnDailySpin');
      const balSlot = container.querySelector('#homeBalanceSlot');
      const spinSlot = container.querySelector('#spinActionSlot');
      if (spinBtn) {
        spinBtn.onclick = () => {
          const res = Economy.claimDailySpin();
          if (res.ok) {
            TelegramBridge.haptic('success');
            if (balSlot) {
              balSlot.innerHTML = renderCurrencyHeader(
                Economy.isAdmin(),
                Economy.getBalance(),
                'home-balance'
              );
            }
            if (spinSlot) {
              spinSlot.innerHTML = `<span class="pixel-stamp" data-testid="daily-spin-btn">${renderPixelIcon('check', '#8F9BBF', 12)}<span>CLAIMED</span></span>`;
            }
            showToast(`+${res.reward} $CLICK CLAIMED`, 'gold');
          } else {
            showToast('DAILY SPIN ALREADY CLAIMED', 'info');
          }
        };
      }
    },

    unmount() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      if (stopStarterTimer) {
        stopStarterTimer();
        stopStarterTimer = null;
      }
    },
  };
}
