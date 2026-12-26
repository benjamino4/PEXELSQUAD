/**
 * FairPlayCard.js — Chunky pixel Fair Play & transparency summary card
 * shown before payments in auctions, tournaments, and wallet views.
 */

import { renderPixelIcon } from './PixelIcons.js';

export function renderFairPlayCard({ compact = false } = {}) {
  const rows = [
    { icon: 'check', color: '#00B86B', text: 'AUTO-REFUND IF MATCH OR AUCTION CANCELLED' },
    { icon: 'trophy', color: '#FFB800', text: 'WINNERS KEEP 100% OF PRIZE POOL SHARE' },
    { icon: 'shield', color: '#00E5FF', text: '10% ADMIN FEE TAKEN AT REGISTRATION, NOT WINNINGS' },
    { icon: 'gift', color: '#FF2D7A', text: 'VERIFIED TELEGRAM GIFT PAYOUTS (NO $CLICK IN CUSTOM)' },
    { icon: 'warning', color: '#FFB800', text: '24H SUPPORT GUARANTEE · FULL-ONLY REFUNDS' },
  ];
  const visible = compact ? rows.slice(0, 3) : rows;
  return `
    <div class="pixel-panel pixel-panel--dark fairplay-card" data-testid="fair-play-card">
      <div class="pixel-panel-header" style="margin-bottom:6px;">
        <span style="display:inline-flex;align-items:center;gap:4px;">
          ${renderPixelIcon('shield', '#00B86B', 12)}
          <span>FAIR PLAY GUARANTEE</span>
        </span>
      </div>
      <div class="fairplay-list">
        ${visible
          .map(
            (r) => `
          <div class="fairplay-row">
            ${renderPixelIcon(r.icon, r.color, 10)}
            <span>${r.text}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}
