/**
 * EmotePreview.js — Lightweight 10Hz animated pixel preview loop that draws
 * a character with real multi-frame pixel emote sprite animation (pose + overlay)
 * and optional flat pixel set-bonus glow. ZERO text-only emote popups.
 */

import { renderCharacter } from '../engine/CharacterEngine.js';
import {
  drawEmoteSpriteOverlay,
  EMOTE_UPDATE_INTERVAL_MS,
  getEmoteFrameAt,
} from '../engine/EmotePlayer.js';

/**
 * Starts a throttled 10Hz character + real pixel emote animation loop on a canvas.
 * Non-looping emotes play once up to their duration (or replay every 2.2s if `replay: true`).
 * Returns a stop() cleanup function.
 */
export function startEmotePreviewLoop(canvas, getConfig, emote = null, options = {}) {
  if (!canvas || typeof window === 'undefined') return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const scale = options.scale || Math.max(2, Math.floor(canvas.width / 16));
  const showNumber = options.showNumber !== false;
  const baseGlowColor = options.glowColor || null;
  const replay = Boolean(options.replay);
  const startedAt = Date.now();

  const drawFrame = () => {
    const rawElapsed = Date.now() - startedAt;
    const isPlaying =
      emote &&
      (emote.loop || replay || rawElapsed < (emote.duration || 1500));
    const effectiveElapsed =
      emote && replay && !emote.loop
        ? rawElapsed % ((emote.duration || 1500) + 700)
        : rawElapsed;
    const cfg = typeof getConfig === 'function' ? getConfig() : getConfig;
    const frame =
      isPlaying && (!replay || effectiveElapsed < (emote.duration || 1500))
        ? getEmoteFrameAt(emote, effectiveElapsed)
        : null;

    const unit = Math.max(1, Math.round(scale / 4));
    const dx = (frame?.dx || 0) * unit;
    const dy = (frame?.dy || 0) * unit;
    const facing = frame?.facing || options.facing || 'down';
    const tiltRad = ((frame?.tiltDeg || 0) * Math.PI) / 180;
    const squash = frame?.squash || 1;
    const blink = (rawElapsed % 3200) > 3040;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    const charW = 12 * scale;
    const cx = canvas.width / 2 + dx;
    const cy = canvas.height - charW / 2 - 2 + dy;
    const ox = -charW / 2;
    const oy = -charW / 2;

    const glow = typeof baseGlowColor === 'function' ? baseGlowColor() : baseGlowColor;
    if (glow) {
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.24;
      ctx.fillRect(Math.round(cx + ox - 4), Math.round(cy + oy + 2), charW + 8, charW - 2);
      ctx.fillRect(Math.round(cx + ox), Math.round(cy + oy - 2), charW, charW + 4);
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy));
    if (tiltRad !== 0) ctx.rotate(tiltRad);
    if (squash !== 1) ctx.scale(1 / Math.max(0.7, squash), squash);
    renderCharacter(ctx, cfg, ox, oy, scale, { facing, blink, showNumber });
    ctx.restore();

    if (emote && frame) {
      drawEmoteSpriteOverlay(
        ctx,
        canvas.width / 2,
        Math.round(cy + oy),
        charW,
        emote,
        effectiveElapsed
      );
    }
  };

  drawFrame();
  const intervalId = window.setInterval(drawFrame, EMOTE_UPDATE_INTERVAL_MS);
  return () => window.clearInterval(intervalId);
}
