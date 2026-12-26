/**
 * LeaderboardScreen.js — Displays Top 50 players with baked 12x12 pixel avatars,
 * season wins, $CLICK holdings, and pixel crown icons for top 3.
 */

import { randomizeCharacter, renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { renderBannerBar } from '../ui/RarityFrame.js';

function makeSeededRng(seed) {
  let s = (seed || 1) >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function LeaderboardScreen(container, nav) {
  return {
    mount() {
      const rows = GameState.getMockLeaderboardTop50();
      const myBanner = Inventory.getEquippedBanner();

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnLbBack">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">TOP 50</h2>
          ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance(), 'leaderboard-balance')}
        </div>

        <div class="lb-list" id="lbList" data-testid="leaderboard-list">
          ${rows
            .map((r) => {
              const bannerId = r.isMe
                ? myBanner
                : r.rank === 1
                ? 'banner_champion'
                : r.rank === 2
                ? 'banner_flame_guard'
                : r.rank === 3
                ? 'banner_star_neon'
                : null;
              const displayNum = r.isMe
                ? `${GameState.character?.numberCode || String(r.number).padStart(2, '0')}`
                : r.number;
              return `
            <div class="lb-row ${r.isMe ? 'is-me' : ''}">
              <div class="lb-rank">
                ${r.rank === 1 ? renderPixelIcon('crown', '#FFB800', 14) : `#${r.rank}`}
              </div>
              <canvas
                class="lb-avatar pixelated"
                width="36"
                height="36"
                data-lb-idx="${r.rank - 1}"
              ></canvas>
              <div class="lb-info">
                ${
                  bannerId
                    ? renderBannerBar(bannerId, `${r.name}${r.isMe ? ' (YOU)' : ''}`, displayNum, { compact: true, subText: `${r.wins}W` })
                    : `<div class="lb-name">${r.name}</div><div class="lb-sub">#${String(displayNum).padStart(2, '0')} · ${r.wins}W</div>`
                }
              </div>
              <div class="lb-score" style="display:inline-flex;align-items:center;gap:3px;">
                ${renderPixelIcon('star', '#FFB800', 10)}<span>${r.stars ?? r.click ?? 0}</span>
              </div>
            </div>
          `;
            })
            .join('')}
        </div>
      `;

      container.querySelector('#btnLbBack').onclick = () => nav.go('home');

      container.querySelectorAll('[data-lb-idx]').forEach((cv) => {
        const idx = Number(cv.dataset.lbIdx);
        const row = rows[idx];
        const ctx = cv.getContext('2d');
        if (!ctx || !row) return;
        const cfg = row.isMe
          ? { ...GameState.character }
          : row.config || randomizeCharacter(makeSeededRng(row.seed));
        if (!row.isMe) cfg.number = row.number;
        renderCharacter(ctx, cfg, 0, 0, 3, { facing: 'down', showNumber: true });
      });
    },
  };
}
