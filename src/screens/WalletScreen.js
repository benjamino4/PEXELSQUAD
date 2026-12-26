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
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnWalletBack">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">WALLET</h2>
        ${renderCurrencyHeader(isAdmin, clickBal, 'wallet-header-bal')}
      </div>

      <div class="wallet-notice" style="margin-bottom:10px;" data-testid="wallet-currency-note">
        $CLICK is in-game only and cannot be purchased; Stars are charged per action.
      </div>

      <section class="pixel-panel pixel-panel--gold" style="margin-bottom:10px;">
        <div class="pixel-panel-header pixel-panel-header--gold">
          ${renderPixelIcon('coin', '#0B0E14', 12)}
          <span>$CLICK LEDGER (EARNED ONLY)</span>
        </div>
        <div class="wallet-summary-grid">
          <div class="wallet-stat-card">
            <span class="wallet-stat-label">BALANCE</span>
            <span class="wallet-stat-val" style="color:#00E5FF;" data-testid="wallet-click-balance">
              ${renderPixelIcon('coin', '#00E5FF', 14)} ${clickBal}
            </span>
          </div>
          <div class="wallet-stat-card">
            <span class="wallet-stat-label">DIRECT STARS (XTR)</span>
            <span class="wallet-stat-val" style="color:#FFB800;">
              ${renderPixelIcon('star', '#FFB800', 14)} PER-ACTION
            </span>
          </div>
          <div class="wallet-stat-card">
            <span class="wallet-stat-label">EARNED (RECENT)</span>
            <span class="wallet-stat-val" style="color:#00B86B;">+${clickEarned}</span>
          </div>
          <div class="wallet-stat-card">
            <span class="wallet-stat-label">SPENT (RECENT)</span>
            <span class="wallet-stat-val" style="color:#FF2D7A;">-${clickSpent}</span>
          </div>
        </div>
        <div style="margin-top:8px;">
          <button type="button" class="px-btn px-btn--gold px-btn--full" id="btnBuyStarsStub" data-testid="buy-stars-stub-btn">
            ${renderPixelIcon('star', '#0B0E14', 14)}
            <span>BUY STARS (NATIVE TELEGRAM)</span>
          </button>
        </div>
      </section>

      ${
        isAdmin && buckets
          ? `
        <section class="pixel-panel pixel-panel--pink" style="margin-bottom:10px;">
          <div class="pixel-panel-header pixel-panel-header--pink">
            ${renderPixelIcon('shield', '#FFFFFF', 12)}
            <span>ADMIN BUCKET SUMMARY</span>
          </div>
          <div class="wallet-summary-grid">
            <div class="wallet-stat-card">
              <span class="wallet-stat-label">ADMIN EARNINGS</span>
              <span class="wallet-stat-val" style="color:#FFB800;">${buckets.adminEarnings}⭐</span>
            </div>
            <div class="wallet-stat-card">
              <span class="wallet-stat-label">BOT TREASURY</span>
              <span class="wallet-stat-val" style="color:#00B86B;">${buckets.botTreasury}⭐</span>
            </div>
            <div class="wallet-stat-card">
              <span class="wallet-stat-label">PRIZE ESCROW</span>
              <span class="wallet-stat-val" style="color:#00E5FF;">${buckets.prizeEscrow}⭐</span>
            </div>
            <div class="wallet-stat-card">
              <span class="wallet-stat-label">REFUND QUEUE</span>
              <span class="wallet-stat-val" style="color:#FF2D7A;">${buckets.refundQueueCount}</span>
            </div>
          </div>
          <button type="button" class="px-btn px-btn--pink px-btn--full" id="btnOpenAdminFromWallet" style="margin-top:8px;">
            OPEN ADMIN CONSOLE
          </button>
        </section>`
          : ''
      }

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header">
          <span>GIFT INBOX (${gifts.length})</span>
          <span>PENDING: ${pending.length}</span>
        </div>
        <div class="wallet-list">
          ${
            gifts.length === 0 && pending.length === 0
              ? `<div class="muted" style="font-size:7px;text-align:center;padding:8px;">NO GIFTS OR PENDING PAYOUTS YET</div>`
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
                      <span class="wallet-row-title" style="color:#00B86B;">GIFT RECEIVED</span>
                      <span class="wallet-row-sub">${g.mode === 'telegram_gift' ? 'Telegram Gift' : 'Gift Inbox Preview'}</span>
                    </div>
                    <span style="color:#FFB800;">${g.totalStars || 0}⭐</span>
                  </div>`
                  ),
                ].join('')
          }
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header">
          <span>REFUND QUEUE (${refunds.length})</span>
          <span>FULL ONLY</span>
        </div>
        <div class="wallet-list">
          ${
            refunds.length === 0
              ? `<div class="muted" style="font-size:7px;text-align:center;padding:8px;">NO REFUNDS IN QUEUE</div>`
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
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header">
          <span>TRANSACTION HISTORY (${txs.length})</span>
        </div>
        <div class="wallet-list" data-testid="wallet-tx-list">
          ${
            txs.length === 0
              ? `<div class="muted" style="font-size:7px;text-align:center;padding:8px;">NO TRANSACTIONS YET</div>`
              : txs
                  .map((tx) => {
                    const pos = tx.amount >= 0;
                    const color = pos ? '#00B86B' : '#FF2D7A';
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
      </section>

      <div style="margin-bottom:10px;">
        ${renderFairPlayCard()}
      </div>

      <button type="button" class="px-btn px-btn--full" id="btnWalletSupport" data-testid="wallet-support-btn">
        ${renderPixelIcon('warning', '#FFB800', 12)}
        <span>REPORT PAYMENT / REFUND ISSUE</span>
      </button>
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
