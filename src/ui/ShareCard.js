/**
 * ShareCard.js — Generates crisp 600x800 PNG Share Cards offscreen for:
 *   - 'death'    : Pink border, ELIMINATED, sprite + burst, rank & killer
 *   - 'victory'  : Emerald border, "SURVIVED ROUND X", rank, XP & $CLICK
 *   - 'champion' : Golden #FFB800 border, Season Champion crown & stats
 */

import { getPlateStyleMeta } from '../data/numbers.js';
import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { renderPixelIcon } from './PixelIcons.js';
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

  // Background + crisp 16px pixel grid
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#151C28';
  for (let x = 0; x < W; x += 24) ctx.fillRect(x, 0, 2, H);
  for (let y = 0; y < H; y += 24) ctx.fillRect(0, y, W, 2);

  // Double hard pixel outer frame
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 16;
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.strokeStyle = accent;
  ctx.lineWidth = variant === 'champion' ? 10 : 8;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  if (variant === 'champion') {
    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, W - 64, H - 64);
  }

  // Header brand + motif + styled number plate badge
  const badgeLabel = `#${formatPlayerNumber(character.number, character.numberCode)}`;
  const plateMeta = getPlateStyleMeta(character.plateStyle || 'plain');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8F9BBF';
  ctx.font = 'bold 16px "Silkscreen", ui-monospace, Menlo, monospace';
  ctx.fillText(`PIXEL SQUID  ○ △ □  ${badgeLabel}`, W / 2, 72);
  ctx.fillStyle = '#000000';
  ctx.fillRect(W / 2 - 52, 82, 104, 24);
  ctx.fillStyle = plateMeta.bg;
  ctx.fillRect(W / 2 - 48, 84, 96, 20);
  ctx.fillStyle = plateMeta.border || '#2D3A54';
  ctx.fillRect(W / 2 - 48, 84, 96, 3);
  ctx.fillRect(W / 2 - 48, 101, 96, 3);
  ctx.fillStyle = plateMeta.ink;
  ctx.font = 'bold 12px "Press Start 2P", ui-monospace, Menlo, monospace';
  ctx.fillText(badgeLabel, W / 2, 99);

  // Headline (no emoji glyphs)
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 30px "Press Start 2P", ui-monospace, Menlo, monospace';
  const titleText =
    variant === 'champion'
      ? 'SEASON CHAMPION'
      : variant === 'death'
      ? 'ELIMINATED'
      : `SURVIVED R${round}`;
  ctx.fillText(titleText, W / 2 + 4, 140);
  ctx.fillStyle = accent;
  ctx.fillText(titleText, W / 2, 136);

  // Player Display Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px "Silkscreen", ui-monospace, Menlo, monospace';
  ctx.fillText(playerName.toUpperCase(), W / 2, 178);

  // Hero Avatar Frame with checker dither + pixel pedestal
  const boxW = 280;
  const boxH = 208;
  const boxX = (W - boxW) / 2;
  const boxY = 202;
  ctx.fillStyle = '#0E131D';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.fillStyle = '#182032';
  for (let cy = 0; cy < boxH; cy += 16) {
    for (let cx = 0; cx < boxW; cx += 16) {
      if (((cx + cy) / 16) % 2 === 0) {
        ctx.fillRect(boxX + cx, boxY + cy, 16, 16);
      }
    }
  }
  // Striped pedestal
  for (let px = 0; px < boxW; px += 16) {
    ctx.fillStyle = (px / 16) % 2 === 0 ? '#2D3A54' : '#1A1F2C';
    ctx.fillRect(boxX + px, boxY + boxH - 24, 16, 24);
  }
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 8;
  ctx.strokeRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  const spriteScale = 12;
  const spriteSize = 12 * spriteScale;
  renderCharacter(
    ctx,
    character,
    Math.round(W / 2 - spriteSize / 2),
    boxY + 32,
    spriteScale,
    {
      facing: 'down',
      blink: variant === 'death',
      showNumber: true,
    }
  );

  // Hard corner pixel bursts
  if (variant === 'death') {
    ctx.fillStyle = '#FF2D7A';
    ctx.fillRect(boxX + boxW - 44, boxY + 24, 16, 16);
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(boxX + boxW - 36, boxY + 32, 8, 8);
  } else {
    ctx.fillStyle = '#FFB800';
    ctx.fillRect(boxX + 20, boxY + 20, 12, 12);
    ctx.fillRect(boxX + boxW - 32, boxY + 20, 12, 12);
  }

  // Stats panel
  ctx.fillStyle = '#12161E';
  ctx.fillRect(52, 436, W - 104, 224);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 6;
  ctx.strokeRect(52, 436, W - 104, 224);
  ctx.strokeStyle = '#2D3A54';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 440, W - 112, 216);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px "Silkscreen", ui-monospace, Menlo, monospace';
  ctx.fillText(`ROUND ${round} · ${roundName.toUpperCase()}`, W / 2, 484);

  ctx.fillStyle = '#FFB800';
  ctx.font = 'bold 26px "Press Start 2P", ui-monospace, Menlo, monospace';
  ctx.fillText(`#${rank} / ${totalPlayers}`, W / 2, 536);

  ctx.fillStyle = variant === 'death' ? '#FF2D7A' : '#00B86B';
  ctx.font = 'bold 18px "Silkscreen", ui-monospace, Menlo, monospace';
  if (variant === 'death') {
    ctx.fillText(`OUT: ${killedBy.toUpperCase()} · ${Number(survivedSeconds).toFixed(1)}S`, W / 2, 584);
  } else {
    ctx.fillText(`+${xpEarned} XP  ·  +${tokensEarned} STARS`, W / 2, 584);
  }

  ctx.fillStyle = '#8F9BBF';
  ctx.font = 'bold 16px "Silkscreen", ui-monospace, Menlo, monospace';
  ctx.fillText(
    variant === 'champion'
      ? 'ALL 6 ROUNDS CONQUERED'
      : variant === 'victory'
      ? `QUALIFIED IN ${Number(survivedSeconds).toFixed(1)}S`
      : 'BETTER LUCK NEXT ROUND',
    W / 2,
    628
  );

  // Footer
  ctx.fillStyle = accent;
  ctx.font = 'bold 18px "Press Start 2P", ui-monospace, Menlo, monospace';
  ctx.fillText('PIXEL SQUID', W / 2, 728);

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
  title.style.fontSize = '10px';
  title.style.fontWeight = '700';
  title.style.color = '#FFB800';
  title.textContent = '600X800 SHARE CARD';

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
  dlBtn.innerHTML = `${renderPixelIcon('download', '#FFFFFF', 14)}<span>SAVE PNG</span>`;
  dlBtn.onclick = () => downloadShareCard(options);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'px-btn';
  closeBtn.dataset.testid = 'share-close-btn';
  closeBtn.innerHTML = `${renderPixelIcon('cross', '#FF2D7A', 14)}<span>CLOSE</span>`;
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
