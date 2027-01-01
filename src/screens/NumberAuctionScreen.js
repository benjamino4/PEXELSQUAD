/**
 * NumberAuctionScreen.js — Permanent player number auctions.
 * Tabs: LIVE / UPCOMING / ENDED / MY BIDS / MY NUMBERS
 * Features: giant number plate cards, direct XTR invoice modal, quick bid increments,
 * anti-snipe EXTENDED pixel flash, OUTBID refund notice, FOR SALE listing toggle,
 * FairPlayCard before bidding, and TON hybrid notice ONLY when admin flag is enabled.
 */

import { AuctionManager } from '../auction/AuctionManager.js';
import { NumberOwnership } from '../auction/NumberOwnership.js';
import { TonHybridBridge } from '../auction/TonHybridBridge.js';
import { renderRefundRulesHtml } from '../config/tiers.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { createNumberInvoiceLink, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { renderFairPlayCard } from '../ui/FairPlayCard.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

function formatCountdown(ms) {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}D ${String(h % 24).padStart(2, '0')}H`;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function NumberAuctionScreen(container, nav) {
  let activeTab = 'LIVE';
  let timerId = null;
  const userId = String(GameState.telegramId || 'browser_player');

  const openBidModal = (auction) => {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;
    const minNext = AuctionManager.getMinNextBid(auction);
    const inc = Math.max(250, Math.floor((auction.currentBidStars || auction.minBidStars) * 0.1));
    let selectedBid = minNext;

    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card pixel-panel pixel-panel--gold" role="dialog" aria-modal="true" aria-label="Place Bid">
          <div class="pixel-panel-header pixel-panel-header--gold">
            ${renderPixelIcon('star', '#0B0E14', 14)}
            <span>BID ON #${auction.code}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:8px;">
              <span class="muted">CURRENT BID</span>
              <span style="color:#FFB800;">${auction.currentBidStars || 0}⭐</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:8px;">
              <span class="muted">MIN NEXT BID</span>
              <span style="color:#00B86B;">${minNext}⭐</span>
            </div>
            <div class="bid-quick-grid">
              <button type="button" class="px-btn" data-bid="${minNext}">${minNext}⭐</button>
              <button type="button" class="px-btn" data-bid="${minNext + inc}">${minNext + inc}⭐</button>
              <button type="button" class="px-btn" data-bid="${minNext + inc * 2}">${minNext + inc * 2}⭐</button>
            </div>
            <input type="number" class="admin-input" id="bidAmountInput" value="${minNext}" min="${minNext}" step="50" />
            <div class="muted" style="font-size:7px;line-height:1.4;">
              ANTI-SNIPE: Bids in final 60s extend auction by +5 min. Outbid players receive a full XTR refund via RefundOutbox.
            </div>
            ${renderFairPlayCard({ compact: true })}
            ${renderRefundRulesHtml()}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" class="px-btn" id="btnBidCancel">CANCEL</button>
              <button type="button" class="px-btn px-btn--gold" id="btnBidConfirm" data-testid="confirm-bid-btn">
                PAY &amp; BID
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    const inputEl = modalRoot.querySelector('#bidAmountInput');
    modalRoot.querySelectorAll('[data-bid]').forEach((btn) => {
      btn.onclick = () => {
        selectedBid = Number(btn.getAttribute('data-bid')) || minNext;
        if (inputEl) inputEl.value = String(selectedBid);
      };
    });

    const close = () => {
      modalRoot.hidden = true;
      modalRoot.innerHTML = '';
    };

    modalRoot.querySelector('#btnBidCancel').onclick = close;
    modalRoot.querySelector('#btnBidConfirm').onclick = async () => {
      const amount = Math.floor(Number(inputEl?.value) || minNext);
      if (amount < minNext) {
        showToast(`MIN BID IS ${minNext}⭐`, 'error');
        return;
      }
      close();
      const inv = createNumberInvoiceLink(`BID_${auction.code}`, amount);
      const pay = await openStarsInvoiceModal({
        label: `Auction Bid: #${auction.code}`,
        amountStars: amount,
        description: `Permanent number #${auction.code} bid (outbid auto-refunded in full).`,
        invoiceUrl: inv.invoiceUrl,
        type: 'auction_bid',
        targetId: auction.id,
      });
      if (!pay.ok) {
        showToast('PAYMENT CANCELLED', 'error');
        return;
      }
      const res = AuctionManager.placeBid({
        auctionId: auction.id,
        amountStars: amount,
        bidderId: userId,
        bidderName: GameState.playerName,
        chargeId: pay.chargeId,
      });
      if (!res.ok) {
        showToast(`BID FAILED: ${res.reason}`, 'error');
      } else if (res.extended) {
        showToast(`BID PLACED! +5M ANTI-SNIPE EXTENDED`, 'gold');
      } else if (res.outbidBidderId) {
        showToast(`TOP BID! PREVIOUS BIDDER REFUND QUEUED`, 'success');
      } else {
        showToast(`YOU LEAD #${auction.code} AT ${amount}⭐!`, 'success');
      }
      render();
    };
  };

  const renderAuctionCard = (a) => {
    const now = Date.now();
    const isWatching = Array.isArray(a.watchers) && a.watchers.includes(userId);
    const isLeader = a.highestBidderId === userId;
    const countdownMs = a.status === 'UPCOMING' ? a.startsAt - now : a.endsAt - now;
    const ownerRec = NumberOwnership.getOwnerRecord(a.code);

    return `
      <article class="auction-card auction-card--${a.tier}" data-testid="auction-card-${a.code}">
        <div class="auction-card-header">
          <div class="auction-badges-row">
            <span class="auction-tier-badge">${a.tier}</span>
            ${a.extended ? `<span class="auction-extended-badge">EXTENDED</span>` : ''}
            ${ownerRec?.forSale ? `<span class="auction-forsale-badge">FOR SALE</span>` : ''}
            ${isLeader ? `<span class="auction-forsale-badge" style="background:#FFB800;">LEADING</span>` : ''}
          </div>
          <button type="button" class="auction-watch-btn ${isWatching ? 'is-active' : ''}" data-action="watch" data-id="${a.id}" aria-label="Watch auction">
            ${isWatching ? '★' : '☆'}
          </button>
        </div>

        <div class="auction-patch-wrap">
          <div class="auction-plate">#${a.code}</div>
        </div>

        <div class="auction-meta-line">
          <span class="auction-note">${a.note || 'PERMANENT PLATE'}</span>
          <span class="auction-clock" data-countdown="${a.id}" data-target="${a.status === 'UPCOMING' ? a.startsAt : a.endsAt}" data-prefix="${a.status === 'UPCOMING' ? '' : ''}">
            ${renderPixelIcon('clock', '#00E5FF', 10)}
            <span>${a.status === 'ENDED' ? (a.winnerName ? `WON: ${a.winnerName}` : 'UNSOLD') : a.status === 'CANCELLED' ? 'CANCELLED' : formatCountdown(countdownMs)}</span>
          </span>
        </div>

        <div class="auction-stats-row">
          <span>${a.currentBidStars > 0 ? 'CURRENT BID' : 'MIN RESERVE'}</span>
          <span class="auction-bid-val">
            ${renderPixelIcon('star', '#FFB800', 12)}
            ${a.currentBidStars > 0 ? a.currentBidStars : a.minBidStars}
          </span>
        </div>

        ${
          a.status === 'LIVE'
            ? `
          <div class="auction-btn-row">
            <button type="button" class="px-btn px-btn--gold" data-action="bid" data-id="${a.id}" data-testid="bid-btn-${a.code}">
              BID ${AuctionManager.getMinNextBid(a)}
            </button>
            <button type="button" class="px-btn px-btn--pink" data-action="buynow" data-id="${a.id}">
              BUY NOW ${a.buyNowStars}
            </button>
          </div>`
            : `
          <button type="button" class="px-btn ${isWatching ? 'px-btn--green' : ''} px-btn--full" data-action="watch" data-id="${a.id}">
            ${isWatching ? 'WATCHING ★' : 'WATCH LOT ☆'}
          </button>`
        }
      </article>
    `;
  };

  const renderMyNumbers = () => {
    const owned = NumberOwnership.getNumbersOwnedBy(userId);
    if (owned.length === 0) {
      return `
        <div class="pixel-panel" style="grid-column:1 / -1;text-align:center;padding:20px;">
          <div class="mono" style="font-size:11px;color:#8F9BBF;line-height:1.6;">
            YOU DO NOT OWN ANY PERMANENT NUMBERS YET.<br/>WIN AN AUCTION OR USE BUY NOW!
          </div>
        </div>
      `;
    }
    return owned
      .map(
        (rec) => `
      <article class="auction-card auction-card--${rec.tier}">
        <div class="auction-card-header">
          <div class="auction-badges-row">
            <span class="auction-tier-badge">${rec.tier}</span>
            ${rec.forSale ? `<span class="auction-forsale-badge">FOR SALE</span>` : ''}
          </div>
          <span class="mono" style="font-size:9px;font-weight:700;color:#00E887;">OWNED</span>
        </div>
        <div class="auction-patch-wrap">
          <div class="auction-plate">#${rec.code}</div>
        </div>
        <div class="auction-stats-row">
          <span>PAID</span>
          <span class="auction-bid-val">${renderPixelIcon('star', '#FFB800', 12)}${rec.paidStars}</span>
        </div>
        <button type="button" class="px-btn ${rec.forSale ? '' : 'px-btn--green'} px-btn--full" data-action="toggle-sale" data-code="${rec.code}" style="font-size:10px;">
          ${rec.forSale ? 'REMOVE FOR SALE' : 'TAG FOR SALE'}
        </button>
      </article>`
      )
      .join('');
  };

  const render = () => {
    const all = AuctionManager.getAuctions();
    const tonEnabled = TonHybridBridge.isTonHybridEnabled();

    let items = [];
    if (activeTab === 'LIVE') items = all.filter((a) => a.status === 'LIVE');
    else if (activeTab === 'UPCOMING') items = all.filter((a) => a.status === 'UPCOMING');
    else if (activeTab === 'ENDED') items = all.filter((a) => a.status === 'ENDED' || a.status === 'CANCELLED');
    else if (activeTab === 'MY BIDS') {
      items = all.filter((a) =>
        (a.bidHistory || []).some((b) => b.bidderId === userId)
      );
    }

    container.innerHTML = `
      <div class="arcade-container">
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnAucBack">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">AUCTIONS</h2>
          ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
        </div>

        ${
          tonEnabled
            ? `<div class="wallet-notice" style="color:#00E5FF;box-shadow:inset 0 0 0 2px #00E5FF, 4px 4px 0 #000;">
                 ${renderPixelIcon('sparkle', '#00E5FF', 14)}
                 <span>TON HYBRID BRIDGE ENABLED (PREVIEW STUB)</span>
               </div>`
            : ''
        }

        <div class="auction-tabs" role="tablist">
          ${['LIVE', 'UPCOMING', 'ENDED', 'MY BIDS', 'MY NUMBERS']
            .map(
              (tab) => `
            <button type="button" class="auction-tab ${activeTab === tab ? 'is-active' : ''}" data-tab="${tab}" role="tab" aria-selected="${activeTab === tab}">
              ${tab}
            </button>`
            )
            .join('')}
        </div>

        <div class="auction-grid" data-testid="auction-list">
          ${
            activeTab === 'MY NUMBERS'
              ? renderMyNumbers()
              : items.length
              ? items.map(renderAuctionCard).join('')
              : `<div class="pixel-panel" style="grid-column:1 / -1;text-align:center;padding:20px;"><div class="mono" style="font-size:11px;color:#8F9BBF;">NO LOTS IN ${activeTab}</div></div>`
          }
        </div>

        <div>
          ${renderFairPlayCard({ compact: true })}
        </div>
      </div>
    `;

    container.querySelector('#btnAucBack').onclick = () => nav.go('home');

    container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.getAttribute('data-tab');
        render();
      };
    });

    container.querySelectorAll('[data-action="bid"]').forEach((btn) => {
      btn.onclick = () => {
        const a = all.find((x) => x.id === btn.getAttribute('data-id'));
        if (a) openBidModal(a);
      };
    });

    container.querySelectorAll('[data-action="buynow"]').forEach((btn) => {
      btn.onclick = async () => {
        const a = all.find((x) => x.id === btn.getAttribute('data-id'));
        if (!a) return;
        const inv = createNumberInvoiceLink(`BUYNOW_${a.code}`, a.buyNowStars);
        const pay = await openStarsInvoiceModal({
          label: `Buy Now: Number #${a.code}`,
          amountStars: a.buyNowStars,
          description: `Instant permanent ownership of #${a.code}. (90% admin / 10% bot treasury)`,
          invoiceUrl: inv.invoiceUrl,
          type: 'auction_buynow',
          targetId: a.id,
        });
        if (!pay.ok) {
          showToast('PAYMENT CANCELLED', 'error');
          return;
        }
        const res = AuctionManager.buyNow({
          auctionId: a.id,
          buyerId: userId,
          buyerName: GameState.playerName,
          chargeId: pay.chargeId,
        });
        if (res.ok) {
          showToast(`YOU NOW OWN #${a.code} FOREVER!`, 'gold');
          activeTab = 'MY NUMBERS';
        } else {
          showToast(`BUY NOW FAILED: ${res.reason}`, 'error');
        }
        render();
      };
    });

    container.querySelectorAll('[data-action="watch"]').forEach((btn) => {
      btn.onclick = () => {
        const res = AuctionManager.toggleWatchAuction(btn.getAttribute('data-id'), userId);
        if (res.ok) {
          showToast(res.watching ? 'ADDED TO WATCHLIST' : 'REMOVED FROM WATCHLIST', 'info');
          render();
        }
      };
    });

    container.querySelectorAll('[data-action="toggle-sale"]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-code');
        const rec = NumberOwnership.getOwnerRecord(code);
        if (!rec) return;
        const next = !rec.forSale;
        NumberOwnership.setForSale(code, next, next ? Math.max(500, rec.paidStars || 500) : null, userId);
        showToast(next ? `#${code} TAGGED FOR SALE` : `#${code} TAG REMOVED`, 'info');
        render();
      };
    });
  };

  return {
    mount() {
      render();
      timerId = window.setInterval(() => {
        const now = Date.now();
        container.querySelectorAll('[data-countdown]').forEach((el) => {
          const target = Number(el.getAttribute('data-target')) || 0;
          if (target > 0) {
            const span = el.querySelector('span');
            const text = formatCountdown(target - now);
            if (span) span.textContent = text;
            else el.textContent = text;
          }
        });
      }, 1000);
    },
    unmount() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    },
  };
}
