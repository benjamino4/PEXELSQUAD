/**
 * WalletScreen.js — Player Wallet & History view.
 * HARD RULE: NO stored player Stars balance anywhere.
 * Shows $CLICK earned/spent ledger, transaction history, Gift Inbox,
 * pending payouts, RefundOutbox status, FairPlayCard, and direct XTR info.
 */

import { AdminBridge } from '../admin/AdminBridge.js';
import { RefundOutbox } from '../admin/RefundOutbox.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { getPendingPayouts, openStarsInvoiceModal } from '../tournament/TelegramStars.js';
import { renderFairPlayCard } from '../ui/FairPlayCard.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

export function WalletScreen(container, nav) {
  const render = () => {
    const isAdmin = Economy.isAdmin();
    const clickBal = Economy.getBalance();
    const txs = Economy.getTransactions().slice(0, 25);
    const gifts = Economy.getGiftInbox().slice(0, 15);
    const refunds = RefundOutbox.getRefundJobs().slice(0, 15);
    const pending = getPendingPayouts().slice(0, 15);
    const buckets = isAdmin ? AdminBridge.getLedgerBuckets() : null;
    const clickEarned = txs
      .filter((t) => t.currency === 'click' && t.amount > 0)
      .reduce((s, t) => s + t.amount, 0);
    const clickSpent = txs
      .filter((t) => t.currency === 'click' && t.amount < 0)
      .reduce((s, t) => s + Math.abs(t.amount), 0);

    container.innerHTML = `
      <div class="arcade-container">
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnWalletBack">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">VAULT</h2>
          ${renderCurrencyHeader(isAdmin, clickBal, 'wallet-header-bal')}
        </div>

        <div class="wallet-notice" data-testid="wallet-currency-note">
          ${renderPixelIcon('shield', '#FFB800', 16)}
          <span>$CLICK is in-game only and cannot be purchased; Stars are charged per action.</span>
        </div>

        <div class="vault-hero-grid">
          <section class="pixel-panel pixel-panel--cyan vault-card">
            <div class="vault-card-head">
              <span class="vault-card-title">${renderPixelIcon('coin', '#00E5FF', 14)} $CLICK VAULT</span>
              <span class="vault-card-tag">EARNED ONLY</span>
            </div>
            <div class="vault-balance-display">
              <div class="vault-coin-pedestal vault-coin-pedestal--cyan">
                ${renderPixelIcon('coinStack', '#00E5FF', 30)}
              </div>
              <div class="vault-balance-meta">
                <span class="vault-balance-num" style="color:#00E5FF;" data-testid="wallet-click-balance">${clickBal}</span>
                <span class="vault-balance-sub">IN-GAME $CLICK BALANCE</span>
              </div>
            </div>
            <div class="wallet-summary-grid">
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">EARNED (RECENT)</span>
                <span class="wallet-stat-val" style="color:#00E887;">+${clickEarned}</span>
              </div>
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">SPENT (RECENT)</span>
                <span class="wallet-stat-val" style="color:#FF76A9;">-${clickSpent}</span>
              </div>
            </div>
          </section>

          <section class="pixel-panel pixel-panel--gold vault-card">
            <div class="vault-card-head">
              <span class="vault-card-title">${renderPixelIcon('star', '#FFB800', 14)} TELEGRAM STARS</span>
              <span class="vault-card-tag">XTR</span>
            </div>
            <div class="vault-balance-display">
              <div class="vault-coin-pedestal vault-coin-pedestal--gold">
                ${renderPixelIcon('star', '#FFB800', 30, 'px-svg--float')}
              </div>
              <div class="vault-balance-meta">
                <span class="vault-balance-num" style="color:#FFE066;">PER-ACTION</span>
                <span class="vault-balance-sub">HELD IN TELEGRAM ACCOUNT</span>
              </div>
            </div>
            <button type="button" class="px-btn px-btn--gold px-btn--cta px-btn--full" id="btnBuyStarsStub" data-testid="buy-stars-stub-btn" style="margin-top:auto;">
              ${renderPixelIcon('star', '#0B0E14', 16)}
              <span>BUY STARS</span>
            </button>
          </section>
        </div>

        ${
          isAdmin && buckets
            ? `
          <section class="pixel-panel pixel-panel--pink vault-card">
            <div class="vault-card-head">
              <span class="vault-card-title">${renderPixelIcon('shield', '#FF76A9', 14)} ADMIN BUCKET SUMMARY</span>
              <span class="vault-card-tag">LIVE LEDGER</span>
            </div>
            <div class="wallet-summary-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));">
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">ADMIN EARNINGS</span>
                <span class="wallet-stat-val" style="color:#FFB800;">${buckets.adminEarnings}⭐</span>
              </div>
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">BOT TREASURY</span>
                <span class="wallet-stat-val" style="color:#00E887;">${buckets.botTreasury}⭐</span>
              </div>
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">PRIZE ESCROW</span>
                <span class="wallet-stat-val" style="color:#00E5FF;">${buckets.prizeEscrow}⭐</span>
              </div>
              <div class="wallet-stat-card">
                <span class="wallet-stat-label">REFUND QUEUE</span>
                <span class="wallet-stat-val" style="color:#FF76A9;">${buckets.refundQueueCount}</span>
              </div>
            </div>
            <button type="button" class="px-btn px-btn--pink px-btn--full" id="btnOpenAdminFromWallet">
              OPEN ADMIN CONSOLE
            </button>
          </section>`
            : ''
        }

        <details class="vault-accordion" ${gifts.length > 0 || pending.length > 0 ? 'open' : ''}>
          <summary class="vault-accordion-head">
            <span class="vault-accordion-title">${renderPixelIcon('gift', '#FF2D7A', 14)} GIFT INBOX</span>
            <span class="vault-accordion-right">
              <span>${gifts.length} GIFTS · ${pending.length} PENDING</span>
              <span class="vault-accordion-chev">${renderPixelIcon('chevronDown', '#FFE066', 12)}</span>
            </span>
          </summary>
          <div class="vault-accordion-body">
            <div class="wallet-list">
              ${
                gifts.length === 0 && pending.length === 0
                  ? `<div class="wallet-empty">NO GIFTS OR PENDING PAYOUTS YET</div>`
                  : [
                      ...pending.map(
                        (p) => `
                      <div class="wallet-row">
                        <div class="wallet-row-meta">
                          <span class="wallet-row-title" style="color:#FFB800;">PENDING PAYOUT</span>
                          <span class="wallet-row-sub">${p.tournamentId || 'Match'} · Retry queued</span>
                        </div>
                        <span style="color:#FFB800;">${p.totalStars}⭐</span>
                      </div>`
                      ),
                      ...gifts.map(
                        (g) => `
                      <div class="wallet-row">
                        <div class="wallet-row-meta">
                          <span class="wallet-row-title" style="color:#00E887;">GIFT RECEIVED</span>
                          <span class="wallet-row-sub">${g.mode === 'telegram_gift' ? 'Telegram Gift' : 'Gift Inbox Preview'}</span>
                        </div>
                        <span style="color:#FFB800;">${g.totalStars || 0}⭐</span>
                      </div>`
                      ),
                    ].join('')
              }
            </div>
          </div>
        </details>

        <details class="vault-accordion" ${refunds.length > 0 ? 'open' : ''}>
          <summary class="vault-accordion-head">
            <span class="vault-accordion-title">${renderPixelIcon('repeat', '#00E5FF', 14)} REFUND QUEUE</span>
            <span class="vault-accordion-right">
              <span>${refunds.length} · FULL ONLY</span>
              <span class="vault-accordion-chev">${renderPixelIcon('chevronDown', '#FFE066', 12)}</span>
            </span>
          </summary>
          <div class="vault-accordion-body">
            <div class="wallet-list">
              ${
                refunds.length === 0
                  ? `<div class="wallet-empty">NO REFUNDS IN QUEUE</div>`
                  : refunds
                      .map(
                        (r) => `
                    <div class="wallet-row">
                      <div class="wallet-row-meta">
                        <span class="wallet-row-title">${r.reason}</span>
                        <span class="wallet-row-sub">Status: ${r.status.toUpperCase()} · Attempts: ${r.attempts}/${r.maxRetries}</span>
                      </div>
                      <span style="color:#00E5FF;">${r.amountStars}⭐</span>
                    </div>`
                      )
                      .join('')
              }
            </div>
          </div>
        </details>

        <details class="vault-accordion" open>
          <summary class="vault-accordion-head">
            <span class="vault-accordion-title">${renderPixelIcon('coin', '#FFB800', 14)} TRANSACTION HISTORY</span>
            <span class="vault-accordion-right">
              <span>${txs.length} ENTRIES</span>
              <span class="vault-accordion-chev">${renderPixelIcon('chevronDown', '#FFE066', 12)}</span>
            </span>
          </summary>
          <div class="vault-accordion-body">
            <div class="wallet-list" data-testid="wallet-tx-list">
              ${
                txs.length === 0
                  ? `<div class="wallet-empty">NO TRANSACTIONS YET</div>`
                  : txs
                      .map((tx) => {
                        const pos = tx.amount >= 0;
                        const color = pos ? '#00E887' : '#FF76A9';
                        const unit = tx.currency === 'click' ? '$CLICK' : tx.currency === 'XTR' ? '⭐' : '';
                        return `
                      <div class="wallet-row">
                        <div class="wallet-row-meta">
                          <span class="wallet-row-title">${tx.desc}</span>
                          <span class="wallet-row-sub">${tx.type}</span>
                        </div>
                        <span style="color:${color};white-space:nowrap;">${pos && tx.amount > 0 ? '+' : ''}${tx.amount} ${unit}</span>
                      </div>`;
                      })
                      .join('')
              }
            </div>
          </div>
        </details>

        <details class="vault-accordion">
          <summary class="vault-accordion-head">
            <span class="vault-accordion-title">${renderPixelIcon('shield', '#00E887', 14)} FAIR PLAY GUARANTEE</span>
            <span class="vault-accordion-right">
              <span>VERIFIED</span>
              <span class="vault-accordion-chev">${renderPixelIcon('chevronDown', '#FFE066', 12)}</span>
            </span>
          </summary>
          <div class="vault-accordion-body">
            ${renderFairPlayCard()}
          </div>
        </details>

        <button type="button" class="px-btn px-btn--full" id="btnWalletSupport" data-testid="wallet-support-btn">
          ${renderPixelIcon('warning', '#FFB800', 14)}
          <span>REPORT PAYMENT / REFUND ISSUE</span>
        </button>
      </div>
    `;

    container.querySelector('#btnWalletBack').onclick = () => nav.go('home');
    container.querySelector('#btnBuyStarsStub').onclick = () => {
      openStarsInvoiceModal({
        label: 'Telegram Stars Top-Up (Native)',
        amountStars: 100,
        description: 'Stars stay in your Telegram account and are charged per action.',
        type: 'stars_native_info',
      }).then((res) => {
        if (res.ok) showToast('STARS FLOW CONFIRMED IN TELEGRAM', 'gold');
        else showToast('PAYMENT CANCELLED', 'info');
      });
    };
    const adminBtn = container.querySelector('#btnOpenAdminFromWallet');
    if (adminBtn) adminBtn.onclick = () => nav.go('admin');

    container.querySelector('#btnWalletSupport').onclick = () => {
      const ticket = AdminBridge.createSupportTicket({
        subject: 'Wallet / Refund Inquiry',
        detail: `Submitted by ${GameState.playerName}`,
        userId: GameState.telegramId || 'browser_player',
      });
      showToast(`TICKET ${ticket.id} LOGGED (24H)`, 'info');
      render();
    };
  };

  return {
    mount() {
      render();
    },
  };
}
