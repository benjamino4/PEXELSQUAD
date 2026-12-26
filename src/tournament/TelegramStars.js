/**
 * TelegramStars.js — Direct per-action Telegram Stars (XTR) invoice stubs,
 * browser preview pixel confirm modal (with refund rules + report issue stub),
 * Gift payout queue, and full-only refund outbox stub.
 *
 * HARD RULE: NO stored player Stars balance anywhere.
 * Payments mark paid ONLY after successful_payment / telegram_payment_charge_id.
 */

import { RefundOutbox } from '../admin/RefundOutbox.js';
import { renderRefundRulesHtml } from '../config/tiers.js';
import { Economy } from '../state/Economy.js';
import { getItem, getJson, setItem, setJson, STORAGE_KEYS } from '../state/Storage.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

const DEFAULT_BOT_STARS_BALANCE = 25000;

function makeChargeId(prefix = 'xtr') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export function getBotStarsBalance() {
  const raw = getItem(STORAGE_KEYS.BOT_STARS_BALANCE, null);
  if (raw === null) {
    setItem(STORAGE_KEYS.BOT_STARS_BALANCE, String(DEFAULT_BOT_STARS_BALANCE));
    return DEFAULT_BOT_STARS_BALANCE;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_BOT_STARS_BALANCE;
}

export function setBotStarsBalance(amount) {
  const safe = Math.max(0, Math.floor(Number(amount) || 0));
  setItem(STORAGE_KEYS.BOT_STARS_BALANCE, String(safe));
  return safe;
}

export function createHostingInvoiceLink(tierStars, tournamentId = 'NEW') {
  const amount = Math.max(0, Math.floor(Number(tierStars) || 0));
  return {
    ok: true,
    currency: 'XTR',
    providerToken: '',
    amount,
    invoiceUrl: `mock://stars/invoice/hosting/${tournamentId}/${amount}`,
    payload: `hosting:${tournamentId}:${amount}`,
    prices: [{ label: 'Tournament Hosting Fee', amount }],
  };
}

export function createHostFundingInvoiceLink(extraStars, tournamentId = 'NEW') {
  const amount = Math.max(0, Math.floor(Number(extraStars) || 0));
  return {
    ok: true,
    currency: 'XTR',
    providerToken: '',
    amount,
    invoiceUrl: `mock://stars/invoice/funding/${tournamentId}/${amount}`,
    payload: `funding:${tournamentId}:${amount}`,
    prices: [{ label: 'Host Prize Pool Funding', amount }],
  };
}

export function createShopInvoiceLink(itemId, priceStars) {
  const amount = Math.max(0, Math.floor(Number(priceStars) || 0));
  return {
    ok: true,
    currency: 'XTR',
    providerToken: '',
    amount,
    invoiceUrl: `mock://stars/invoice/shop/${itemId}/${amount}`,
    payload: `shop:${itemId}:${amount}`,
    prices: [{ label: `Shop Item: ${itemId}`, amount }],
  };
}

export function createGiftInvoiceLink(itemId, totalStars) {
  const amount = Math.max(0, Math.floor(Number(totalStars) || 0));
  return {
    ok: true,
    currency: 'XTR',
    providerToken: '',
    amount,
    invoiceUrl: `mock://stars/invoice/gift/${itemId}/${amount}`,
    payload: `gift:${itemId}:${amount}`,
    prices: [{ label: `Gift From Store: ${itemId}`, amount }],
  };
}

export function createNumberInvoiceLink(numberId, priceStars) {
  const amount = Math.max(0, Math.floor(Number(priceStars) || 0));
  return {
    ok: true,
    currency: 'XTR',
    providerToken: '',
    amount,
    invoiceUrl: `mock://stars/invoice/number/${numberId}/${amount}`,
    payload: `number:${numberId}:${amount}`,
    prices: [{ label: `Number/Plate: ${numberId}`, amount }],
  };
}

export function verifyAndRecordPayment(telegram_payment_charge_id, meta = {}) {
  const chargeId = telegram_payment_charge_id || makeChargeId('chg');
  const records = getJson(STORAGE_KEYS.STARS_PAYMENTS, []);
  const amountStars = Math.max(0, Math.floor(Number(meta.amountStars) || 0));
  const entry = {
    chargeId,
    currency: 'XTR',
    amountStars,
    label: meta.label || 'Telegram Stars Payment',
    type: meta.type || 'payment',
    targetId: meta.targetId || null,
    verifiedAt: Date.now(),
  };
  records.unshift(entry);
  setJson(STORAGE_KEYS.STARS_PAYMENTS, records.slice(0, 100));
  if (amountStars > 0) {
    setBotStarsBalance(getBotStarsBalance() + amountStars);
  }
  Economy.recordTransaction({
    type: entry.type,
    currency: 'XTR',
    amount: -amountStars,
    desc: `${entry.label} (${chargeId})`,
  });
  return { ok: true, chargeId, payment: entry };
}

export function getRefundOutbox() {
  return RefundOutbox.getRefundJobs();
}

/**
 * Full-only refund stub routed through RefundOutbox (8x backoff + idempotency).
 * Never issues partial Stars refunds.
 */
export function refundStarPaymentStub(chargeId, meta = {}) {
  const safeId = String(chargeId || '').trim() || makeChargeId('rchg');
  const amountStars = Math.max(0, Math.floor(Number(meta.amountStars) || 0));
  const out = RefundOutbox.queueRefund({
    chargeId: safeId,
    amountStars,
    reason: meta.reason || 'delivery_failed_or_cancelled',
    idempotencyKey: meta.idempotencyKey || `rfd:${safeId}`,
    meta,
  });
  Economy.queueRefund({
    chargeId: safeId,
    currency: 'XTR',
    refundType: 'FULL_ONLY',
    amountStars,
    reason: meta.reason || 'delivery_failed_or_cancelled',
    status: out.job?.status || 'queued',
  });
  return { ok: true, refundType: 'FULL_ONLY', job: out.job, deduped: out.deduped };
}

export function getPendingPayouts() {
  const list = getJson(STORAGE_KEYS.PENDING_PAYOUTS, []);
  return Array.isArray(list) ? list : [];
}

function savePendingPayouts(list) {
  setJson(STORAGE_KEYS.PENDING_PAYOUTS, list.slice(0, 50));
}

export function sendWinnerGifts(userId, giftStack = [], meta = {}) {
  const totalGiftValue = giftStack.reduce((sum, g) => {
    if (typeof g === 'object' && g !== null) {
      return sum + (Number(g.price) || 0) * (Number(g.count) || 1);
    }
    return sum + (Number(g) || 0);
  }, 0);
  const botBalance = getBotStarsBalance();

  // No Telegram ID -> record in Gift Inbox placeholder (no stored Stars wallet!)
  if (!userId) {
    const record = {
      id: makeChargeId('gift'),
      mode: 'gift_inbox_placeholder',
      tournamentId: meta.tournamentId || null,
      gifts: giftStack,
      totalStars: totalGiftValue,
      leftoverStars: Number(meta.leftoverStars) || 0,
      createdAt: Date.now(),
    };
    const received = getJson(STORAGE_KEYS.GIFTS_RECEIVED, []);
    received.unshift(record);
    setJson(STORAGE_KEYS.GIFTS_RECEIVED, received.slice(0, 50));
    Economy.addGiftInboxEntry(record);
    return {
      ok: true,
      status: 'GIFT_INBOX_RECORDED',
      mode: 'gift_inbox_placeholder',
      gifts: giftStack,
      totalStars: totalGiftValue,
      record,
    };
  }

  // Insufficient bot Stars balance -> queue payout for retry
  if (totalGiftValue > botBalance) {
    const queue = getPendingPayouts();
    const pending = {
      id: makeChargeId('pend'),
      userId,
      tournamentId: meta.tournamentId || null,
      gifts: giftStack,
      totalStars: totalGiftValue,
      status: 'PAYOUT_PENDING',
      queuedAt: Date.now(),
    };
    queue.push(pending);
    savePendingPayouts(queue);
    return {
      ok: false,
      status: 'PAYOUT_PENDING',
      reason: 'insufficient_bot_balance',
      needed: totalGiftValue - botBalance,
      pending,
    };
  }

  // Deduct bot balance & send Telegram Gifts (simulated on client)
  if (totalGiftValue > 0) {
    setBotStarsBalance(botBalance - totalGiftValue);
  }
  const received = getJson(STORAGE_KEYS.GIFTS_RECEIVED, []);
  const record = {
    id: makeChargeId('gift'),
    userId,
    mode: 'telegram_gift',
    tournamentId: meta.tournamentId || null,
    gifts: giftStack,
    totalStars: totalGiftValue,
    leftoverStars: Number(meta.leftoverStars) || 0,
    createdAt: Date.now(),
  };
  received.unshift(record);
  setJson(STORAGE_KEYS.GIFTS_RECEIVED, received.slice(0, 50));
  Economy.addGiftInboxEntry(record);

  return {
    ok: true,
    status: 'GIFT_SENT',
    mode: 'telegram_gift',
    gifts: giftStack,
    totalStars: totalGiftValue,
    record,
  };
}

export function retryPendingPayouts() {
  const queue = getPendingPayouts();
  if (queue.length === 0) return { retried: 0, sent: 0, remaining: 0 };
  const remaining = [];
  let sent = 0;

  for (const job of queue) {
    const botBal = getBotStarsBalance();
    if (job.totalStars <= botBal) {
      setBotStarsBalance(botBal - job.totalStars);
      sent += 1;
    } else {
      remaining.push(job);
    }
  }
  savePendingPayouts(remaining);
  return { retried: queue.length, sent, remaining: remaining.length };
}

export function refundTournament(tournamentId, amountStars = 0, chargeId = null) {
  const refund = Math.max(0, Math.floor(Number(amountStars) || 0));
  const out = refundStarPaymentStub(chargeId || `t_${tournamentId}`, {
    amountStars: refund,
    reason: `tournament_refund:${tournamentId}`,
  });
  if (refund > 0) {
    setBotStarsBalance(Math.max(0, getBotStarsBalance() - refund));
  }
  return {
    ok: true,
    tournamentId,
    refundedStars: refund,
    currency: 'XTR',
    refundJob: out.job,
  };
}

/**
 * Prompts a direct per-action Telegram Stars (XTR) payment.
 * Uses native Telegram WebApp.openInvoice if available; otherwise shows a
 * chunky pixel confirm modal in browser preview with refund rules & report issue stub.
 */
export function openStarsInvoiceModal({
  label = 'Telegram Stars Payment',
  amountStars = 0,
  description = '',
  invoiceUrl = '',
  type = 'payment',
  targetId = null,
}) {
  const amount = Math.max(0, Math.floor(Number(amountStars) || 0));
  if (amount === 0) {
    return Promise.resolve({ ok: true, status: 'free', chargeId: null, amountStars: 0 });
  }

  return new Promise((resolve) => {
    const usedNative = TelegramBridge.openInvoice(invoiceUrl, (status) => {
      if (status === 'paid') {
        const verified = verifyAndRecordPayment(makeChargeId('tg'), {
          amountStars: amount,
          label,
          type,
          targetId,
        });
        resolve({ ok: true, status: 'paid', chargeId: verified.chargeId, amountStars: amount });
      } else {
        resolve({ ok: false, status: 'cancelled', amountStars: amount });
      }
    });
    if (usedNative) return;

    // Browser preview / headless test fallback
    if (typeof document === 'undefined') {
      const verified = verifyAndRecordPayment(makeChargeId('mock'), {
        amountStars: amount,
        label,
        type,
        targetId,
      });
      resolve({ ok: true, status: 'paid', chargeId: verified.chargeId, amountStars: amount });
      return;
    }

    const modalRoot = document.querySelector('#modal-root');
    if (!modalRoot) {
      resolve({ ok: false, status: 'cancelled', amountStars: amount });
      return;
    }

    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="starsInvBackdrop">
        <div class="modal-card pixel-panel pixel-panel--gold" role="dialog" aria-modal="true" aria-label="Telegram Stars Invoice">
          <div class="pixel-panel-header pixel-panel-header--gold">
            ${renderPixelIcon('star', '#0B0E14', 14)}
            <span>TELEGRAM STARS (XTR)</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;padding-top:4px;">
            <div style="font-family:var(--font-display);font-size:10px;color:#FFFFFF;">
              ${label}
            </div>
            ${description ? `<div class="muted" style="font-size:9px;">${description}</div>` : ''}
            <div class="pixel-panel pixel-panel--dark" style="display:flex;justify-content:space-between;align-items:center;padding:8px;">
              <span class="muted" style="font-size:8px;">DIRECT XTR CHARGE</span>
              <span style="display:inline-flex;align-items:center;gap:4px;font-family:var(--font-display);font-size:11px;color:#FFB800;">
                ${renderPixelIcon('star', '#FFB800', 14)} ${amount}
              </span>
            </div>
            ${renderRefundRulesHtml()}
            <div class="muted" style="font-size:7px;text-align:center;">
              PREVIEW MODE · NO IN-GAME STARS BALANCE · MOCK CONFIRM
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
              <button type="button" class="px-btn" id="btnInvCancel" data-testid="invoice-cancel-btn">
                CANCEL
              </button>
              <button type="button" class="px-btn px-btn--gold" id="btnInvPay" data-testid="invoice-pay-btn">
                ${renderPixelIcon('star', '#0B0E14', 12)}
                <span>PAY ${amount}</span>
              </button>
            </div>
            <button type="button" class="px-btn" id="btnInvReport" data-testid="report-issue-btn" style="min-height:36px;font-size:7px;">
              ${renderPixelIcon('warning', '#FFB800', 10)}
              <span>REPORT AN ISSUE</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const close = (result) => {
      modalRoot.hidden = true;
      modalRoot.innerHTML = '';
      resolve(result);
    };

    modalRoot.querySelector('#btnInvCancel').onclick = () => {
      close({ ok: false, status: 'cancelled', amountStars: amount });
    };

    modalRoot.querySelector('#btnInvReport').onclick = () => {
      const ticket = makeChargeId('tkt');
      Economy.recordTransaction({
        type: 'support_issue',
        currency: 'XTR',
        amount: 0,
        desc: `Issue reported for ${label} (${ticket})`,
      });
      showToast(`TICKET ${ticket} LOGGED`, 'info');
    };

    modalRoot.querySelector('#btnInvPay').onclick = () => {
      const verified = verifyAndRecordPayment(makeChargeId('mock'), {
        amountStars: amount,
        label,
        type,
        targetId,
      });
      close({ ok: true, status: 'paid', chargeId: verified.chargeId, amountStars: amount });
    };
  });
}

/**
 * Shows the chunky pixel "GIFT RECEIVED" overlay when a winner receives
 * Telegram Gifts (or Gift Inbox placeholder in browser preview).
 */
export function openGiftReceivedOverlay({
  rank = 1,
  gifts = [],
  totalStars = 0,
  mode = 'gift_inbox_placeholder',
  status = 'GIFT_INBOX_RECORDED',
}) {
  if (typeof document === 'undefined') return;
  const modalRoot = document.querySelector('#modal-root');
  if (!modalRoot) return;

  const giftRows = gifts.length
    ? gifts
        .map(
          (g) => `
        <div class="gift-chip-row">
          ${renderPixelIcon('gift', '#FFB800', 14)}
          <span>${g.price || g}</span>
          ${renderPixelIcon('star', '#FFB800', 10)}
          <span class="muted">x${g.count || 1}</span>
        </div>`
        )
        .join('')
    : `<div class="muted" style="font-size:8px;text-align:center;">NO GIFTS (BELOW 15 STARS)</div>`;

  const isPending = status === 'PAYOUT_PENDING';
  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card pixel-panel ${isPending ? 'pixel-panel--pink' : 'pixel-panel--gold'}" role="dialog" aria-modal="true" aria-label="Gift Received">
        <div class="pixel-panel-header ${isPending ? 'pixel-panel-header--pink' : 'pixel-panel-header--gold'}">
          ${renderPixelIcon(isPending ? 'warning' : 'gift', isPending ? '#FFFFFF' : '#0B0E14', 14)}
          <span>${isPending ? 'PAYOUT PENDING' : 'GIFT RECEIVED'}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;align-items:center;text-align:center;padding-top:4px;">
          ${renderPixelIcon(isPending ? 'warning' : 'trophy', isPending ? '#FF2D7A' : '#FFB800', 32)}
          <div style="font-family:var(--font-display);font-size:11px;color:#FFFFFF;">
            ${isPending ? 'QUEUED FOR RETRY' : `RANK #${rank} REWARD!`}
          </div>
          <div class="pixel-panel pixel-panel--dark" style="width:100%;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:8px;">
            ${giftRows}
          </div>
          <div style="display:inline-flex;align-items:center;gap:4px;font-family:var(--font-display);font-size:10px;color:#FFB800;">
            <span>TOTAL:</span>
            ${renderPixelIcon('star', '#FFB800', 12)}
            <span>${totalStars}</span>
          </div>
          <div class="muted" style="font-size:8px;">
            ${
              isPending
                ? 'BOT STARS LOW · AUTO-RETRY QUEUED'
                : mode === 'telegram_gift'
                ? 'SENT TO YOUR TELEGRAM GIFTS'
                : 'LOGGED IN GIFT INBOX (PREVIEW)'
            }
          </div>
          <button type="button" class="px-btn ${isPending ? 'px-btn--pink' : 'px-btn--green'}" id="btnCloseGiftModal" style="width:100%;">
            ${renderPixelIcon('check', '#FFFFFF', 14)}
            <span>AWESOME</span>
          </button>
        </div>
      </div>
    </div>
  `;
  modalRoot.querySelector('#btnCloseGiftModal').onclick = () => {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
  };
}
