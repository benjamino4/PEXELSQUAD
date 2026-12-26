/**
 * TournamentCard.js — Chunky pixel Tournament Cards displaying Telegram Stars (XTR)
 * pricing & pools, exact 8-tier badges, and official ADMIN pixel badge.
 */

import { getTierConfig } from '../tournament/TournamentTiers.js';
import { renderAdminBadge, renderPixelIcon } from './PixelIcons.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderPixelSvgIcon(type = 'trophy', color = '#FFB800', size = 16) {
  const anim = type === 'lock' || type === 'eye' ? 'px-svg--pulse' : 'px-svg--float';
  return renderPixelIcon(type, color, size, anim);
}

export function createTournamentCard(tournament, onSelect, options = {}) {
  const tier = getTierConfig(tournament.tier);
  const showStatus = options.showStatus !== false;
  const isPrivate = tournament.visibility === 'private';
  const isAdminOfficial = Boolean(tournament.isAdminOfficial);
  const count = tournament.participants?.length || 0;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tourney-card';
  btn.dataset.testid = `tourney-card-${tournament.id}`;
  btn.dataset.tier = tier.id;

  const statusCls =
    tournament.status === 'LIVE'
      ? 'status-live'
      : tournament.status === 'ENDED'
      ? 'status-ended'
      : 'status-upcoming';

  const entryLabel =
    tournament.entryFee === 0
      ? 'FREE'
      : `${renderPixelIcon('star', '#FF2D7A', 10)}<span>${tournament.entryFee}</span>`;

  const poolLabel = isAdminOfficial
    ? `<span>OFFICIAL</span>`
    : `${renderPixelIcon('star', '#FFB800', 10)}<span>${tournament.prizePool}</span>`;

  btn.innerHTML = `
    <div class="tourney-card-top">
      <div style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;">
        <span class="tier-badge" style="color:${tier.badgeColor};box-shadow:inset 0 0 0 2px ${tier.badgeColor};background:#0B0E14;">
          ${tier.rangeLabel || tier.name}
        </span>
        ${isAdminOfficial ? renderAdminBadge() : ''}
      </div>
      <div class="tourney-card-flags">
        ${isPrivate ? renderPixelIcon('lock', '#FFB800', 16, 'px-svg--pulse') : ''}
        ${
          showStatus
            ? `<span class="status-tag ${statusCls}">${escapeHtml(tournament.status)}</span>`
            : ''
        }
      </div>
    </div>

    <div class="tourney-card-title">
      ${escapeHtml(tournament.name)}
    </div>

    <div class="tourney-card-meta mono">
      <span>HOST ${escapeHtml(tournament.hostName)}</span>
      <span aria-hidden="true">·</span>
      <span>${tournament.games?.length || 2}G</span>
      ${
        tournament.hostFundedStars > 0 && !isAdminOfficial
          ? `<span aria-hidden="true">·</span><span style="color:#00B86B;">+${tournament.hostFundedStars} FUNDED</span>`
          : ''
      }
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:2px;">
      ${
        isAdminOfficial
          ? `<span class="reward-tag reward-tag--click">OFFICIAL · $CLICK</span><span class="reward-tag reward-tag--cosmetic">ADMIN COSMETIC</span>`
          : `<span class="reward-tag reward-tag--stars">${renderPixelIcon('star', '#FFB800', 8)} STARS / GIFTS</span><span class="reward-tag reward-tag--cosmetic">COSMETIC DROP</span>`
      }
    </div>

    <div class="tourney-card-stats mono">
      <div class="tourney-stat">
        <span class="tourney-stat-k">PLAYERS</span>
        <span class="tourney-stat-v" style="color:#FFFFFF;">${count}/${tournament.maxPlayers}</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">ENTRY</span>
        <span class="tourney-stat-v" style="color:#FF2D7A;display:inline-flex;align-items:center;gap:2px;">${entryLabel}</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">POOL</span>
        <span class="tourney-stat-v" style="color:#FFB800;display:inline-flex;align-items:center;gap:2px;">${poolLabel}</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">START</span>
        <span class="tourney-stat-v" style="color:#00B86B;">
          ${tournament.status === 'ENDED' ? 'DONE' : tournament.status === 'LIVE' ? 'NOW' : `${tournament.countdownSec || 15}S`}
        </span>
      </div>
    </div>
  `;

  btn.onclick = () => onSelect?.(tournament);
  return btn;
}
