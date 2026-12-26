/**
 * RefundOutbox.js — Full-only Telegram Stars (XTR) refund queue with:
 *   - Up to 8x exponential backoff retries (2^attempt * 1000ms)
 *   - CHARGE_ALREADY_REFUNDED treated as success (confirmed)
 *   - Idempotency keys so duplicate refund requests never double-fire
 *   - Explicit statuses: queued -> sent -> confirmed (or failed after 8 attempts)
 */

import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';

export const MAX_REFUND_RETRIES = 8;

function loadOutbox() {
  const list = getJson(STORAGE_KEYS.REFUND_OUTBOX, []);
  return Array.isArray(list) ? list : [];
}

function saveOutbox(list) {
  setJson(STORAGE_KEYS.REFUND_OUTBOX, list.slice(0, 120));
}

export function computeBackoffMs(attempt) {
  const safeAttempt = Math.max(0, Math.min(MAX_REFUND_RETRIES, Math.floor(Number(attempt) || 0)));
  return Math.min(300_000, Math.pow(2, safeAttempt) * 1000);
}

export function queueRefund({
  chargeId,
  amountStars = 0,
  reason = 'cancelled',
  idempotencyKey = null,
  meta = {},
}) {
  const safeChargeId = String(chargeId || '').trim() || `chg_${Date.now().toString(36)}`;
  const key = idempotencyKey || `rfd:${safeChargeId}`;
  const list = loadOutbox();

  const existing = list.find((item) => item.idempotencyKey === key);
  if (existing) {
    return { ok: true, deduped: true, refundType: 'FULL_ONLY', job: existing };
  }

  const job = {
    id: `rfd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    idempotencyKey: key,
    chargeId: safeChargeId,
    currency: 'XTR',
    refundType: 'FULL_ONLY',
    partialAllowed: false,
    amountStars: Math.max(0, Math.floor(Number(amountStars) || 0)),
    reason: String(reason || 'cancelled'),
    status: 'queued',
    attempts: 0,
    maxRetries: MAX_REFUND_RETRIES,
    nextRetryAt: Date.now(),
    lastError: null,
    meta,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  list.unshift(job);
  saveOutbox(list);
  return { ok: true, deduped: false, refundType: 'FULL_ONLY', job };
}

export function getRefundJobs() {
  return loadOutbox();
}

/**
 * Processes due refund jobs using an optional executor callback.
 * Executor returns { ok: true } or { ok: false, error: 'CHARGE_ALREADY_REFUNDED' | string }.
 */
export function processRefundOutbox(executor = null, now = Date.now()) {
  const list = loadOutbox();
  let confirmed = 0;
  let retried = 0;
  let failed = 0;

  for (const job of list) {
    if (job.status === 'confirmed' || job.status === 'failed') continue;
    if ((job.nextRetryAt || 0) > now) continue;

    job.status = 'sent';
    job.attempts = (job.attempts || 0) + 1;
    job.updatedAt = now;

    const result = executor ? executor(job) : { ok: true };
    if (result?.ok || result?.error === 'CHARGE_ALREADY_REFUNDED') {
      job.status = 'confirmed';
      job.lastError = result?.error === 'CHARGE_ALREADY_REFUNDED' ? 'CHARGE_ALREADY_REFUNDED (OK)' : null;
      job.confirmedAt = now;
      confirmed += 1;
    } else {
      job.lastError = String(result?.error || 'transient_error');
      if (job.attempts >= MAX_REFUND_RETRIES) {
        job.status = 'failed';
        failed += 1;
      } else {
        job.status = 'queued';
        job.nextRetryAt = now + computeBackoffMs(job.attempts);
        retried += 1;
      }
    }
  }

  saveOutbox(list);
  return {
    confirmed,
    retried,
    failed,
    remaining: list.filter((j) => j.status === 'queued' || j.status === 'sent').length,
  };
}

export const RefundOutbox = {
  MAX_REFUND_RETRIES,
  computeBackoffMs,
  queueRefund,
  getRefundJobs,
  processRefundOutbox,
};
