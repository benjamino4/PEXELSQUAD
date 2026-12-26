/**
 * TournamentCard.js — Renders chunky pixel Tournament Cards with tier badges
 * (MICRO green, SMALL blue, MEDIUM orange, MEGA pink), status indicators
 * (LIVE / UPCOMING / ENDED), animated pixel SVG icons, and tap handlers.
 */

import { getTierConfig } from '../tournament/TournamentTiers.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Crisp layered pixel-art animated SVG icons with depth shadow + ambient pulse.
 */
export function renderPixelSvgIcon(type = 'trophy', color = '#FFB800', size = 20) {
  const s = size;
  switch (type) {
    case 'lock':
      return `<svg class="px-svg px-svg--pulse" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="4" y="2" width="8" height="2" fill="#93A1C2"/>
        <rect x="3" y="4" width="2" height="4" fill="#93A1C2"/>
        <rect x="11" y="4" width="2" height="4" fill="#93A1C2"/>
        <rect x="2" y="7" width="12" height="8" fill="#05070B"/>
        <rect x="2" y="6" width="12" height="8" fill="${color}"/>
        <rect x="3" y="7" width="10" height="2" fill="#FFFFFF" opacity="0.25"/>
        <rect x="7" y="9" width="2" height="3" fill="#0B0E14"/>
      </svg>`;
    case 'bolt':
      return `<svg class="px-svg px-svg--float" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <polygon points="9,2 4,9 8,9 7,15 12,8 8,8" fill="#05070B" transform="translate(1,1)"/>
        <polygon points="9,1 4,8 8,8 7,14 12,7 8,7" fill="${color}"/>
        <rect x="7" y="3" width="2" height="2" fill="#FFFFFF" opacity="0.6"/>
      </svg>`;
    case 'doll':
    case 'eye':
      return `<svg class="px-svg px-svg--pulse" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="2" y="5" width="12" height="7" fill="#05070B"/>
        <rect x="2" y="4" width="12" height="7" fill="#171D28"/>
        <rect x="4" y="5" width="8" height="5" fill="#FFFFFF"/>
        <rect x="6" y="6" width="4" height="3" fill="${color}"/>
        <rect x="7" y="7" width="2" height="1" fill="#0B0E14"/>
      </svg>`;
    case 'pulse':
      return `<svg class="px-svg px-svg--float" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="2" y="10" width="2" height="4" fill="${color}" opacity="0.7"/>
        <rect x="5" y="6" width="2" height="8" fill="${color}"/>
        <rect x="8" y="3" width="2" height="11" fill="#FFFFFF"/>
        <rect x="11" y="7" width="2" height="7" fill="${color}"/>
      </svg>`;
    case 'crown':
      return `<svg class="px-svg px-svg--float" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="2" y="11" width="12" height="3" fill="#05070B"/>
        <rect x="2" y="5" width="2" height="7" fill="${color}"/>
        <rect x="7" y="3" width="2" height="9" fill="${color}"/>
        <rect x="12" y="5" width="2" height="7" fill="${color}"/>
        <rect x="2" y="9" width="12" height="3" fill="${color}"/>
        <rect x="7" y="9" width="2" height="2" fill="#FF2D7A"/>
      </svg>`;
    case 'trophy':
    default:
      return `<svg class="px-svg px-svg--float" width="${s}" height="${s}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="4" y="3" width="8" height="6" fill="#05070B" transform="translate(1,1)"/>
        <rect x="4" y="2" width="8" height="6" fill="${color}"/>
        <rect x="2" y="3" width="2" height="3" fill="${color}"/>
        <rect x="12" y="3" width="2" height="3" fill="${color}"/>
        <rect x="5" y="3" width="2" height="3" fill="#FFFFFF" opacity="0.45"/>
        <rect x="7" y="8" width="2" height="3" fill="${color}"/>
        <rect x="5" y="11" width="6" height="2" fill="${color}"/>
      </svg>`;
  }
}

export function createTournamentCard(tournament, onSelect, options = {}) {
  const tier = getTierConfig(tournament.tier);
  const showStatus = options.showStatus !== false;
  const isPrivate = tournament.visibility === 'private' || tournament.visibility === 'group';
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

  btn.innerHTML = `
    <div class="tourney-card-top">
      <span class="tier-badge" style="color:${tier.badgeColor};border-color:${tier.badgeColor};background:${tier.badgeBg};">
        ${tier.name}
      </span>
      <div class="tourney-card-flags">
        ${isPrivate ? renderPixelSvgIcon('lock', '#FFB800', 16) : ''}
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
      <span>Host ${escapeHtml(tournament.hostName)}</span>
      <span aria-hidden="true">·</span>
      <span>${tournament.games?.length || 2} Games</span>
      <span aria-hidden="true">·</span>
      <span>ID ${escapeHtml(tournament.id)}</span>
    </div>

    <div class="tourney-card-stats mono">
      <div class="tourney-stat">
        <span class="tourney-stat-k">PLAYERS</span>
        <span class="tourney-stat-v" style="color:#FFFFFF;">${count}/${tournament.maxPlayers}</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">ENTRY</span>
        <span class="tourney-stat-v" style="color:#FF2D7A;">${tournament.entryFee} $CLICK</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">POOL</span>
        <span class="tourney-stat-v" style="color:#FFB800;">${tournament.prizePool}</span>
      </div>
      <div class="tourney-stat">
        <span class="tourney-stat-k">START</span>
        <span class="tourney-stat-v" style="color:#00B86B;">
          ${tournament.status === 'ENDED' ? 'DONE' : tournament.status === 'LIVE' ? 'NOW' : `${tournament.countdownSec || 15}s`}
        </span>
      </div>
    </div>
  `;

  btn.onclick = () => onSelect?.(tournament);
  return btn;
}
