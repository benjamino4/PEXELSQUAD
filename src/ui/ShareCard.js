/**
 * ShareCard.js — Generates crisp 600x800 PNG Share Cards offscreen for:
 *   - 'death'    : Pink border, ELIMINATED, sprite + burst, rank & killer
 *   - 'victory'  : Emerald border, "SURVIVED ROUND X", rank, XP & $CLICK
 *   - 'champion' : Golden #FFB800 border, Season Champion crown & stats
 */

import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { showToast } from './Toast.js';

export const SHARE_CARD_WIDTH = 600;
export const SHARE_CARD_HEIGHT = 800;

export function renderShareCardCanvas(options) {
  const {
    variant = 'victory', // 'death' | 'victory' | 'champion'
    character,
    playerName = 'Player 42',
    round = 1,
    roundName = 'Red Light / Green Light',
    rank = 1,
    totalPlayers = 500,
    survivedSeconds = 12.4,
    killedBy = 'Red Light',
    xpEarned = 100,
    tokensEarned = 25,
  } = options;

  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = false;

  const accent =
    variant === 'champion'
      ? '#FFB800'
      : variant === 'death'
      ? '#FF2D7A'
      : '#00B86B';

  // Background + subtle 16px pixel grid
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#151C28';
  for (let x = 0; x < W; x += 24) ctx.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 24) ctx.fillRect(0, y, W, y === 0 ? H : 1);

  // Outer pixel frame (golden for champion, pink for death, green for victory)
  ctx.strokeStyle = accent;
  ctx.lineWidth = variant === 'champion' ? 12 : 8;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  if (variant === 'champion') {
    ctx.strokeStyle = '#FFE48F';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, W - 60, H - 60);
  }

  // Header brand + motif
  ctx.textAlign = 'center';
  ctx.fillStyle = '#93A1C2';
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.fillText(`PIXEL SQUID  ○ △ □  PLAYER #${formatPlayerNumber(character.number)}`, W / 2, 74);

  // Headline
  ctx.fillStyle = accent;
  ctx.font = '900 44px system-ui, -apple-system, sans-serif';
  const titleText =
    variant === 'champion'
      ? '🏆 SEASON CHAMPION'
      : variant === 'death'
      ? 'ELIMINATED'
      : `🏆 SURVIVED ROUND ${round}`;
  ctx.fillText(titleText, W / 2, 136);

  // Player Display Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
  ctx.fillText(playerName, W / 2, 174);

  // Hero Avatar Box (12x = 144x144)
  const boxW = 280;
  const boxH = 200;
  const boxX = (W - boxW) / 2;
  const boxY = 202;
  ctx.fillStyle = '#12161E';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  const spriteScale = 12;
  const spriteSize = 12 * spriteScale;
  renderCharacter(
    ctx,
    character,
    Math.round(W / 2 - spriteSize / 2),
    boxY + 28,
    spriteScale,
    {
      facing: 'down',
      blink: variant === 'death',
      showNumber: true,
    }
  );

  // Corner sparkles / explosion pixel blocks
  if (variant === 'death') {
    ctx.fillStyle = '#FF2D7A';
    ctx.fillRect(boxX + boxW - 44, boxY + 24, 18, 18);
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(boxX + boxW - 36, boxY + 32, 10, 10);
  } else {
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(boxX + 20, boxY + 20, 10, 10);
    ctx.fillRect(boxX + boxW - 30, boxY + 20, 10, 10);
  }

  // Stats panel
  ctx.fillStyle = '#12161E';
  ctx.fillRect(54, 434, W - 108, 224);
  ctx.strokeStyle = '#2D3A54';
  ctx.lineWidth = 3;
  ctx.strokeRect(54, 434, W - 108, 224);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
  ctx.fillText(`ROUND ${round} · ${roundName.toUpperCase()}`, W / 2, 480);

  ctx.fillStyle = '#FFB800';
  ctx.font = 'bold 28px ui-monospace, Menlo, monospace';
  ctx.fillText(`RANK #${rank} / ${totalPlayers}`, W / 2, 526);

  ctx.fillStyle = variant === 'death' ? '#FF2D7A' : '#00B86B';
  ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
  if (variant === 'death') {
    ctx.fillText(`KILLED BY: ${killedBy.toUpperCase()} · ${Number(survivedSeconds).toFixed(1)}s`, W / 2, 574);
  } else {
    ctx.fillText(`+${xpEarned} XP  ·  +${tokensEarned} $CLICK`, W / 2, 574);
  }

  ctx.fillStyle = '#93A1C2';
  ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
  ctx.fillText(
    variant === 'champion'
      ? 'ALL 6 ROUNDS CONQUERED'
      : variant === 'victory'
      ? `QUALIFIED IN ${Number(survivedSeconds).toFixed(1)}s`
      : 'BETTER LUCK NEXT ROUND',
    W / 2,
    624
  );

  // Footer
  ctx.fillStyle = accent;
  ctx.font = '900 22px ui-monospace, Menlo, monospace';
  ctx.fillText('PIXEL SQUID · MINI APP ARENA', W / 2, 728);

  return canvas;
}

export function downloadShareCard(options) {
  const canvas = renderShareCardCanvas(options);
  const link = document.createElement('a');
  link.download = `pixel-squid-${options.variant || 'card'}-r${options.round || 1}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Share card PNG downloaded!', 'success');
  return canvas;
}

export function openShareCardModal(options) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) {
    downloadShareCard(options);
    return;
  }

  const canvas = renderShareCardCanvas(options);
  const dataUrl = canvas.toDataURL('image/png');

  modalRoot.innerHTML = '';
  modalRoot.hidden = false;

  const box = document.createElement('div');
  box.className = 'modal-box';
  box.dataset.testid = 'share-card-modal';

  const title = document.createElement('div');
  title.className = 'mono';
  title.style.fontSize = '13px';
  title.style.fontWeight = '800';
  title.style.color = '#FFB800';
  title.textContent = '600×800 SHARE CARD';

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = 'PIXEL SQUID Share Card';
  img.className = 'share-preview-img pixelated';

  const btnRow = document.createElement('div');
  btnRow.style.display = 'grid';
  btnRow.style.gridTemplateColumns = '1fr 1fr';
  btnRow.style.gap = '8px';
  btnRow.style.width = '100%';

  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.className = 'px-btn px-btn--green';
  dlBtn.dataset.testid = 'share-download-btn';
  dlBtn.textContent = '⬇ SAVE PNG';
  dlBtn.onclick = () => downloadShareCard(options);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'px-btn';
  closeBtn.dataset.testid = 'share-close-btn';
  closeBtn.textContent = 'CLOSE';
  closeBtn.onclick = () => {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
  };

  btnRow.appendChild(dlBtn);
  btnRow.appendChild(closeBtn);
  box.appendChild(title);
  box.appendChild(img);
  box.appendChild(btnRow);
  modalRoot.appendChild(box);
}
