/**
 * RarityFrame.js — Chunky pixel rarity frames (corner pips + dither tint)
 * and Banner/Nameplate renderer across Profile, Lobby, Leaderboard,
 * Tournament cards, and Result screens.
 */

import { getBannerById, getRarityMeta } from '../data/items.js';

function escapeSafe(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getRarityClass(rarity) {
  const r = getRarityMeta(rarity).id;
  return `rarity-frame rarity-frame--${r}`;
}

export function renderRarityBadge(rarity) {
  const meta = getRarityMeta(rarity);
  return `<span class="rarity-pill rarity-pill--${meta.id}">${meta.label}</span>`;
}

export function renderRarityCornerPips() {
  return `
    <span class="rf-pip rf-pip--tl" aria-hidden="true"></span>
    <span class="rf-pip rf-pip--tr" aria-hidden="true"></span>
    <span class="rf-pip rf-pip--bl" aria-hidden="true"></span>
    <span class="rf-pip rf-pip--br" aria-hidden="true"></span>
  `;
}

/**
 * Renders a chunky pixel Banner / Nameplate bar for a player.
 * Styles: plain | striped | star | flame | champion | mythic
 */
export function renderBannerBar(bannerOrId, playerName, playerNumber = null, options = {}) {
  const banner =
    typeof bannerOrId === 'string' || !bannerOrId
      ? getBannerById(bannerOrId || 'banner_none')
      : bannerOrId;
  const style = banner?.style || 'plain';
  const compact = Boolean(options.compact);
  const subText = options.subText || '';
  const numStr = playerNumber !== null ? `#${String(playerNumber).padStart(2, '0')}` : '';

  return `
    <div class="px-banner px-banner--${style} ${compact ? 'px-banner--compact' : ''}" data-banner-style="${style}">
      <span class="px-banner-name">${escapeSafe(playerName)}</span>
      <span class="px-banner-meta">
        ${numStr ? `<span class="px-banner-num">${numStr}</span>` : ''}
        ${subText ? `<span class="px-banner-sub">${escapeSafe(subText)}</span>` : ''}
      </span>
    </div>
  `;
}

export function getBannerStyleClass(bannerOrId) {
  const banner =
    typeof bannerOrId === 'string' || !bannerOrId
      ? getBannerById(bannerOrId || 'banner_none')
      : bannerOrId;
  return `px-banner--${banner?.style || 'plain'}`;
}
