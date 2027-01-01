/**
 * LeaderboardScreen.js — Displays Top 50 players with baked 12x12 pixel avatars,
 * season wins, $CLICK holdings, and pixel crown icons for top 3.
 */

import { PlayerSprite } from '../components/PixelAssets.js';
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

function getRowConfig(row) {
  const cfg = row.isMe
    ? { ...GameState.character }
    : row.config || randomizeCharacter(makeSeededRng(row.seed));
  if (!row.isMe) cfg.number = row.number;
  return cfg;
}

export function LeaderboardScreen(container, nav) {
  return {
    mount() {
      const rows = GameState.getMockLeaderboardTop50();
      const myBanner = Inventory.getEquippedBanner();
      const top3 = rows.slice(0, 3);
      const rest = rows.slice(3);

      // Visual podium order: #2 Silver (left), #1 Gold (center), #3 Bronze (right)
      const podiumSlots = [
        { row: top3[1], medal: 'silver', rank: 2, label: '#2', crownColor: '#CBD5E1', spriteSize: 72 },
        { row: top3[0], medal: 'gold', rank: 1, label: '#1', crownColor: '#FFB800', spriteSize: 88 },
        { row: top3[2], medal: 'bronze', rank: 3, label: '#3', crownColor: '#E07A38', spriteSize: 68 },
      ].filter((s) => Boolean(s.row));

      const renderPodiumHtml = podiumSlots
        .map((slot) => {
          const r = slot.row;
          const cfg = getRowConfig(r);
          const displayNum = r.isMe
            ? `${GameState.character?.numberCode || String(r.number).padStart(2, '0')}`
            : String(r.number).padStart(2, '0');
          return `
            <div class="lb-podium-slot lb-podium-slot--${slot.medal} ${r.isMe ? 'is-me' : ''}">
              <div class="lb-podium-crown" aria-hidden="true">
                ${renderPixelIcon('crown', slot.crownColor, slot.rank === 1 ? 24 : 18)}
              </div>
              <div class="lb-podium-avatar">
                ${PlayerSprite({
                  ...cfg,
                  tracksuitColor: cfg.bodyColor,
                  playerNumber: cfg.number,
                  direction: 'down',
                  state: 'idle',
                  frame: 0,
                  size: slot.spriteSize,
                })}
              </div>
              <div class="lb-podium-pedestal lb-podium-pedestal--${slot.medal}">
                <div class="lb-podium-rank">${slot.label}</div>
                <div class="lb-podium-name">${r.name}${r.isMe ? ' ★' : ''}</div>
                <div class="lb-podium-meta">#${displayNum} · ${r.wins}W</div>
                <div class="lb-podium-score">
                  ${renderPixelIcon('star', '#FFB800', 12)}
                  <span>${r.stars ?? r.click ?? 0}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="arcade-container">
          <div class="topbar">
            <button type="button" class="px-btn topbar-back" id="btnLbBack">
              ${renderPixelIcon('back', '#FFFFFF', 14)}
              <span>HOME</span>
            </button>
            <h2 class="topbar-title">TOP 50 RANKS</h2>
            ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance(), 'leaderboard-balance')}
          </div>

          <section class="pixel-panel pixel-panel--gold lb-podium-stage" aria-label="Top 3 Winners Podium">
            <div class="lb-podium-header">
              ${renderPixelIcon('trophy', '#FFB800', 16)}
              <span>CHAMPIONS PODIUM</span>
              ${renderPixelIcon('trophy', '#FFB800', 16)}
            </div>
            <div class="lb-podium-grid">
              ${renderPodiumHtml}
            </div>
          </section>

          <div class="lb-list" id="lbList" data-testid="leaderboard-list">
            ${rest
              .map((r) => {
                const bannerId = r.isMe ? myBanner : null;
                const displayNum = r.isMe
                  ? `${GameState.character?.numberCode || String(r.number).padStart(2, '0')}`
                  : String(r.number).padStart(2, '0');
                return `
                  <div class="lb-row ${r.isMe ? 'is-me' : ''}">
                    <div class="lb-rank">#${r.rank}</div>
                    <canvas
                      class="lb-avatar pixelated"
                      width="48"
                      height="48"
                      data-lb-idx="${r.rank - 1}"
                    ></canvas>
                    <div class="lb-info">
                      ${
                        bannerId
                          ? renderBannerBar(bannerId, `${r.name}${r.isMe ? ' (YOU)' : ''}`, displayNum, { compact: true, subText: `${r.wins}W` })
                          : `<div class="lb-name">${r.name}${r.isMe ? ' (YOU)' : ''}</div><div class="lb-sub">#${displayNum} · ${r.wins}W</div>`
                      }
                    </div>
                    <div class="lb-score">
                      ${renderPixelIcon('star', '#FFB800', 12)}<span>${r.stars ?? r.click ?? 0}</span>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      container.querySelector('#btnLbBack').onclick = () => nav.go('home');

      container.querySelectorAll('[data-lb-idx]').forEach((cv) => {
        const idx = Number(cv.dataset.lbIdx);
        const row = rows[idx];
        const ctx = cv.getContext('2d');
        if (!ctx || !row) return;
        const cfg = getRowConfig(row);
        renderCharacter(ctx, cfg, 0, 0, 3, { facing: 'down', showNumber: true });
      });
    },
  };
}
