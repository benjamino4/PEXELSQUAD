/**
 * ShareSheet.js — Tournament invite & share drawer:
 * Copy link (t.me/YourBot/app?startapp=tourney_<id> + optional ?code=<pw>),
 * Share to Telegram Group, Share to Story, deterministic pixel QR matrix,
 * and Share Card PNG preview.
 */

import { renderCharacter } from '../engine/CharacterEngine.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import {
  buildDisplayInviteLink,
  buildTournamentInviteLink,
} from '../tournament/TournamentCode.js';
import { getTierConfig } from '../tournament/TournamentTiers.js';
import { renderPixelIcon } from './PixelIcons.js';
import { openShareCardModal } from './ShareCard.js';
import { showToast } from './Toast.js';

function drawPixelQrMatrix(canvas, text) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const cells = 21;
  const scale = Math.floor(canvas.width / cells);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0B0E14';

  const drawFinder = (ox, oy) => {
    ctx.fillRect(ox * scale, oy * scale, 7 * scale, 7 * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect((ox + 1) * scale, (oy + 1) * scale, 5 * scale, 5 * scale);
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect((ox + 2) * scale, (oy + 2) * scale, 3 * scale, 3 * scale);
  };

  drawFinder(0, 0);
  drawFinder(cells - 7, 0);
  drawFinder(0, cells - 7);

  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= cells - 8) || (r >= cells - 8 && c < 8);
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17) >>> 0;
      hash = Math.imul(hash, 1664525) + 1013904223;
      if ((hash >>> 24) & 1) {
        ctx.fillRect(c * scale, r * scale, scale, scale);
      }
    }
  }
}

export async function copyToClipboard(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export function openShareSheet(tournament) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const isPrivate = tournament.visibility === 'private' || tournament.requirePassword;
  const includePass = isPrivate ? tournament.password : null;
  const displayLink = buildDisplayInviteLink(tournament.id, includePass);
  const fullLink = buildTournamentInviteLink(tournament.id, includePass);
  const tier = getTierConfig(tournament.tier);

  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-box share-sheet-box" data-testid="share-sheet-modal">
      <div class="topbar" style="width:100%;margin-bottom:4px;">
        <span class="tier-badge" style="color:${tier.badgeColor};box-shadow:inset 0 0 0 2px ${tier.badgeColor};background:#0B0E14;">
          ${tier.name}
        </span>
        <span class="mono" style="font-size:10px;font-weight:700;color:#FFB800;">INVITE</span>
        <button type="button" class="px-btn" id="btnCloseShareSheet" aria-label="Close" style="min-height:44px;min-width:44px;padding:8px;">
          ${renderPixelIcon('cross', '#FF2D7A', 14)}
        </button>
      </div>

      <div class="pixel-panel" style="width:100%;">
        <div style="display:flex;align-items:center;gap:8px;">
          <canvas id="shareMiniAvatar" class="pixelated" width="48" height="48"></canvas>
          <div style="flex:1;min-width:0;">
            <div style="font-family:var(--font-display);font-size:9px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${tournament.name}
            </div>
            <div class="mono" style="font-size:8px;color:var(--text-muted);">
              POOL ${tournament.prizePool} · ${tournament.entryFee} FEE · ${tournament.games.length}G
            </div>
          </div>
          <canvas id="shareQrCanvas" class="pixelated" width="63" height="63" aria-label="Invite QR" style="border:2px solid #000;"></canvas>
        </div>
      </div>

      <div class="share-link-box mono" data-testid="share-invite-link">
        ${displayLink}
      </div>

      ${
        includePass
          ? `<div class="share-pass-row mono">
               <span>CODE: <strong style="color:#FFB800;">${includePass}</strong></span>
               <button type="button" class="px-btn" id="btnCopyPass" style="min-height:44px;padding:8px;">
                 ${renderPixelIcon('copy', '#FFFFFF', 14)}
                 <span>COPY</span>
               </button>
             </div>`
          : ''
      }

      <div class="share-actions-grid">
        <button type="button" class="px-btn px-btn--green" id="btnCopyInviteLink" data-testid="copy-invite-link-btn">
          ${renderPixelIcon('link', '#FFFFFF', 14)}
          <span>COPY LINK</span>
        </button>
        <button type="button" class="px-btn px-btn--gold" id="btnShareTgGroup" data-testid="share-tg-group-btn">
          ${renderPixelIcon('plane', '#0B0E14', 14)}
          <span>TG GROUP</span>
        </button>
        <button type="button" class="px-btn" id="btnShareStory" data-testid="share-story-btn">
          ${renderPixelIcon('star', '#FFB800', 14)}
          <span>STORY</span>
        </button>
        <button type="button" class="px-btn px-btn--pink" id="btnShareTourneyCard" data-testid="share-card-preview-btn">
          ${renderPixelIcon('camera', '#FFFFFF', 14)}
          <span>PNG CARD</span>
        </button>
      </div>
    </div>
  `;

  const miniAv = modalRoot.querySelector('#shareMiniAvatar')?.getContext('2d');
  if (miniAv) {
    renderCharacter(miniAv, GameState.character, 0, 0, 4, { facing: 'down', showNumber: true });
  }
  const qrCanvas = modalRoot.querySelector('#shareQrCanvas');
  if (qrCanvas) drawPixelQrMatrix(qrCanvas, fullLink);

  modalRoot.querySelector('#btnCloseShareSheet').onclick = () => {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#btnCopyInviteLink').onclick = async () => {
    await copyToClipboard(fullLink);
    TelegramBridge.haptic('success');
    showToast('Tournament link copied!', 'success');
  };

  const passBtn = modalRoot.querySelector('#btnCopyPass');
  if (passBtn && includePass) {
    passBtn.onclick = async () => {
      await copyToClipboard(includePass);
      TelegramBridge.haptic('success');
      showToast(`Code ${includePass} copied!`, 'gold');
    };
  }

  modalRoot.querySelector('#btnShareTgGroup').onclick = () => {
    TelegramBridge.haptic('medium');
    const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
    const currLabel = tournament.isAdminOfficial && tournament.currency === 'CLICK' ? '$CLICK' : 'STARS';
    const shareText = `Join ${tournament.name} (${tier.name}) on PIXEL SQUID! Pool: ${tournament.prizePool} ${currLabel}`;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(
        `https://t.me/share/url?url=${encodeURIComponent(fullLink)}&text=${encodeURIComponent(shareText)}`
      );
    }
    showToast('Ready to post in Telegram group!', 'success');
  };

  modalRoot.querySelector('#btnShareStory').onclick = () => {
    TelegramBridge.haptic('medium');
    const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
    const currLabel = tournament.isAdminOfficial && tournament.currency === 'CLICK' ? '$CLICK' : 'STARS';
    if (tg?.shareToStory) {
      try {
        tg.shareToStory(fullLink, { text: `${tournament.name} · ${tournament.prizePool} ${currLabel}` });
      } catch {
        // Safe fallback outside Telegram 7.8+
      }
    }
    showToast('Story share card prepared!', 'gold');
  };

  modalRoot.querySelector('#btnShareTourneyCard').onclick = () => {
    openShareCardModal({
      variant: 'victory',
      character: GameState.character,
      playerName: GameState.playerName,
      round: 1,
      roundName: tournament.name,
      rank: 1,
      totalPlayers: tournament.maxPlayers,
      survivedSeconds: tournament.countdownSec || 15,
      xpEarned: 100,
      tokensEarned: tournament.prizePool,
    });
  };
}
