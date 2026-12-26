/**
 * LeaderboardScreen.js — Displays Top 50 mock players with baked 12x12 pixel
 * avatars, season wins, $CLICK holdings, and highlights the local player.
 */

import { randomizeCharacter, renderCharacter } from '../engine/CharacterEngine.js';
import { GameState } from '../state/GameState.js';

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

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnLbBack">
            ← HOME
          </button>
          <h2 class="topbar-title">TOP 50 ARENA</h2>
          <span class="mono" style="font-size:11px;color:var(--accent-gold);">SEASON 01</span>
        </div>

        <div class="lb-list" id="lbList" data-testid="leaderboard-list">
          ${rows
            .map(
              (r) => `
            <div class="lb-row ${r.isMe ? 'is-me' : ''}">
              <div class="lb-rank">#${r.rank}</div>
              <canvas
                class="lb-avatar pixelated"
                width="36"
                height="36"
                data-lb-idx="${r.rank - 1}"
              ></canvas>
              <div class="lb-info">
                <div class="lb-name">${r.name} ${r.isMe ? '(YOU)' : ''}</div>
                <div class="lb-sub">#${String(r.number).padStart(2, '0')} · ${r.wins} WINS</div>
              </div>
              <div class="lb-score">${r.click} $CLICK</div>
            </div>
          `
            )
            .join('')}
        </div>
      `;

      container.querySelector('#btnLbBack').onclick = () => nav.go('home');

      container.querySelectorAll('[data-lb-idx]').forEach((cv) => {
        const idx = Number(cv.dataset.lbIdx);
        const row = rows[idx];
        const ctx = cv.getContext('2d');
        if (!ctx || !row) return;
        const cfg = row.config || randomizeCharacter(makeSeededRng(row.seed));
        cfg.number = row.number;
        renderCharacter(ctx, cfg, 0, 0, 3, { facing: 'down', showNumber: true });
      });
    },
  };
}
