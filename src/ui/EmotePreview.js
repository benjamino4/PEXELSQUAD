/**
 * EmotePreview.js — Lightweight 10Hz animated pixel preview loop that draws
 * the 16x16 character performing real multi-frame ON-BODY emote poses
 * (or 2-frame idle breathing bob + periodic blink when idle).
 * ZERO floating detached icons above head.
 */

import { IDLE_POSES, renderCharacter } from '../engine/CharacterEngine.js';
import {
  EMOTE_UPDATE_INTERVAL_MS,
  getEmoteFrameAt,
} from '../engine/EmotePlayer.js';

/**
 * Starts a throttled 10Hz character + on-body emote animation loop on a canvas.
 * Non-looping emotes play once up to their duration (or replay when `replay: true`).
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
    const emoteFrame =
      isPlaying && (!replay || effectiveElapsed < (emote.duration || 1500))
        ? getEmoteFrameAt(emote, effectiveElapsed)
        : null;

    const idleFrameIdx = Math.floor(rawElapsed / 520) % 2;
    const pose = emoteFrame || IDLE_POSES[idleFrameIdx];
    const facing = emoteFrame?.facingOverride || options.facing || 'down';
    const blink = !emoteFrame && (rawElapsed % 3200) > 3040;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    const charW = 16 * scale;
    const ox = Math.round((canvas.width - charW) / 2);
    const oy = Math.round(canvas.height - charW - 1);

    const glow = typeof baseGlowColor === 'function' ? baseGlowColor() : baseGlowColor;
    if (glow) {
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(ox - 2, oy + 4, charW + 4, charW - 6);
      ctx.fillRect(ox + 2, oy, charW - 4, charW);
      ctx.globalAlpha = 1;
    }

    renderCharacter(ctx, cfg, ox, oy, scale, {
      facing,
      blink,
      showNumber,
      pose,
    });
  };

  drawFrame();
  const intervalId = window.setInterval(drawFrame, EMOTE_UPDATE_INTERVAL_MS);
  return () => window.clearInterval(intervalId);
}
