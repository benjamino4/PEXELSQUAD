/**
 * tiers.js — Canonical Telegram Stars (XTR) hosting tiers and refund rules table.
 * All Stars charges are direct per-action openInvoice(XTR) payments (no stored Stars wallet).
 */

import { TOURNAMENT_TIERS } from './tournamentConstants.js';

export const HOSTING_TIERS = Object.values(TOURNAMENT_TIERS).map((tier) => ({
  id: tier.id,
  name: tier.name,
  minPlayers: tier.minCap ?? tier.minPlayers,
  maxPlayers: tier.maxCap,
  hostFeeStars: tier.hostFeeStars ?? tier.hostFee ?? 0,
  rangeLabel: tier.rangeLabel,
}));

export const REFUND_RULES = [
  {
    action: 'Shop Cosmetics / Emotes / Plates',
    policy: 'Non-refundable once delivered',
    partialAllowed: false,
  },
  {
    action: 'Gift-From-Store (+20%)',
    policy: 'Non-refundable once sent to recipient',
    partialAllowed: false,
  },
  {
    action: 'Failed / Cancelled Invoice Delivery',
    policy: 'Full-only refund via refundStarPayment',
    partialAllowed: false,
  },
  {
    action: 'Custom Numbers (100-999)',
    policy: 'Non-refundable once unlocked',
    partialAllowed: false,
  },
];

export function getTierByPlayerCount(count) {
  const n = Math.max(2, Math.floor(Number(count) || 2));
  return (
    HOSTING_TIERS.find((t) => n >= t.minPlayers && n <= t.maxPlayers) ||
    HOSTING_TIERS[HOSTING_TIERS.length - 1]
  );
}

export function renderRefundRulesHtml() {
  const rows = REFUND_RULES.map(
    (r) => `
      <div class="refund-rule-row">
        <span style="color:#FFFFFF;">${r.action}</span>
        <span style="color:#8F9BBF;">${r.policy}</span>
      </div>`
  ).join('');
  return `
    <div class="pixel-panel pixel-panel--dark refund-rules-box" data-testid="refund-rules-table">
      <div class="mono" style="font-size:7px;color:#FFB800;margin-bottom:4px;font-weight:700;">
        STARS REFUND RULES (NO PARTIAL REFUNDS)
      </div>
      ${rows}
    </div>
  `;
}
