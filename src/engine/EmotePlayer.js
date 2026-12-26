/**
 * EmotePlayer.js — Real multi-frame pixel emote sprite baker & playback engine.
 *
 * ZERO text-only emotes: bakes each emote's 16x16 pixel rect frames into offscreen
 * canvases cached by `spriteSheetKey_frameIdx`.
 *
 * Rules:
 *   - Waiting: loops while idle in lobby ONLY (cancelled on move or round start)
 *   - Victory: plays once (~1.2s) on Result, then idles
 *   - Elimination: plays once on Death Card
 *   - Taunt / GG / Spectator: plays once (~1.5s) with 5s cooldown
 *   - Max 10 concurrent emote renders, throttled to 10Hz
 *   - Hide-emotes accessibility toggle hides other players' emotes (own still shows)
 */

import { getEmoteById } from '../data/emotes.js';
import { Inventory } from '../state/Inventory.js';

export const MAX_CONCURRENT_EMOTES = 10;
export const EMOTE_UPDATE_INTERVAL_MS = 100; // 10Hz throttle
export const EMOTE_ACTION_COOLDOWN_MS = 5000;
export const EMOTE_SHORT_DURATION_MS = 1500;
export const EMOTE_VICTORY_DURATION_MS = 1200;

const bakedFrameCache = new Map();

export function getEmoteFrameIndex(emote, elapsedMs) {
  if (!emote || !Array.isArray(emote.frames) || emote.frames.length === 0) return 0;
  const dur = Math.max(80, Number(emote.frameDurationMs) || 200);
  const rawIdx = Math.floor(Math.max(0, elapsedMs) / dur);
  if (emote.loop) {
    return rawIdx % emote.frames.length;
  }
  return Math.min(emote.frames.length - 1, rawIdx);
}

export function getEmoteFrameAt(emote, elapsedMs) {
  if (!emote || !Array.isArray(emote.frames) || emote.frames.length === 0) {
    return { dx: 0, dy: 0, facing: 'down', tiltDeg: 0, squash: 1, rects: [] };
  }
  const idx = getEmoteFrameIndex(emote, elapsedMs);
  return emote.frames[idx];
}

/**
 * Bakes a single 16x16 pixel frame descriptor into an offscreen canvas (cached).
 */
export function bakeEmoteFrame(emote, frameIdx = 0) {
  if (typeof document === 'undefined' || !emote) return null;
  const safeIdx = Math.max(0, Math.min((emote.frames?.length || 1) - 1, frameIdx));
  const key = `${emote.spriteSheetKey || emote.id}_${safeIdx}`;
  if (bakedFrameCache.has(key)) return bakedFrameCache.get(key);

  const cv = document.createElement('canvas');
  cv.width = 16;
  cv.height = 16;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 16, 16);
    const frame = emote.frames?.[safeIdx];
    const rects = Array.isArray(frame?.rects) ? frame.rects : [];
    for (let i = 0; i < rects.length; i++) {
      const [x, y, w, h, color] = rects[i];
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
  }
  bakedFrameCache.set(key, cv);
  return cv;
}

export function clearEmoteFrameCache() {
  bakedFrameCache.clear();
}

export function getEmoteFrameCacheSize() {
  return bakedFrameCache.size;
}

/**
 * Draws a pre-baked 16x16 pixel emote sprite anchored to the character sprite.
 * Never renders text words!
 */
export function drawEmoteSpriteOverlay(ctx, centerX, charTopY, charSize, emote, elapsedMs) {
  if (!ctx || !emote || !Array.isArray(emote.frames) || emote.frames.length === 0) return;
  const frameIdx = getEmoteFrameIndex(emote, elapsedMs);
  const sprite = bakeEmoteFrame(emote, frameIdx);
  if (!sprite) return;

  const drawSize = Math.max(18, Math.round(charSize * 0.72));
  let ox = Math.round(centerX - drawSize / 2);
  let oy = Math.round(charTopY - drawSize * 0.78);

  if (emote.anchor === 'side') {
    ox = Math.round(centerX + charSize * 0.1);
    oy = Math.round(charTopY - drawSize * 0.15);
  } else if (emote.anchor === 'around') {
    ox = Math.round(centerX - drawSize / 2);
    oy = Math.round(charTopY + (charSize - drawSize) / 2);
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, ox, Math.max(1, oy), drawSize, drawSize);
  ctx.restore();
}

/**
 * Manages concurrent emotes (max 10), 5s cooldowns, duration expiry,
 * movement/round-start cancellation, and hide-emotes accessibility filtering.
 */
export function createEmotePlayer() {
  const active = new Map(); // playerId -> { emote, isLocal, startedAt, expiresAt, loop }
  const cooldowns = new Map(); // contextSlot -> readyAtMs

  return {
    getCooldownRemainingMs(contextSlot, now = Date.now()) {
      const readyAt = cooldowns.get(contextSlot) || 0;
      return Math.max(0, readyAt - now);
    },

    canTrigger(contextSlot, now = Date.now()) {
      if (
        contextSlot === 'emote_taunt' ||
        contextSlot === 'emote_gg' ||
        contextSlot === 'emote_spectator'
      ) {
        return this.getCooldownRemainingMs(contextSlot, now) <= 0;
      }
      return true;
    },

    play(playerId, emoteOrId, { isLocal = false, now = Date.now(), enforceCooldown = false } = {}) {
      const emote = typeof emoteOrId === 'string' ? getEmoteById(emoteOrId) : emoteOrId;
      if (!emote) return { ok: false, reason: 'missing' };

      if (!isLocal && Inventory.isHideEmotes()) {
        return { ok: false, reason: 'hidden_by_setting' };
      }

      if (enforceCooldown && isLocal && !this.canTrigger(emote.slot, now)) {
        return {
          ok: false,
          reason: 'cooldown',
          remainingMs: this.getCooldownRemainingMs(emote.slot, now),
        };
      }

      // Max 10 concurrent emotes (evict oldest non-local if full)
      if (!active.has(playerId) && active.size >= MAX_CONCURRENT_EMOTES) {
        let evicted = false;
        for (const [key, entry] of active.entries()) {
          if (!entry.isLocal) {
            active.delete(key);
            evicted = true;
            break;
          }
        }
        if (!evicted && !isLocal) {
          return { ok: false, reason: 'max_concurrent' };
        }
      }

      const isLoop = Boolean(emote.loop);
      let durationMs = 0;
      if (!isLoop) {
        durationMs =
          emote.slot === 'emote_victory'
            ? emote.duration || EMOTE_VICTORY_DURATION_MS
            : Math.min(emote.duration || EMOTE_SHORT_DURATION_MS, EMOTE_SHORT_DURATION_MS);
      }

      active.set(playerId, {
        emote,
        isLocal,
        startedAt: now,
        expiresAt: isLoop ? Infinity : now + durationMs,
        loop: isLoop,
      });

      if (
        enforceCooldown &&
        isLocal &&
        (emote.slot === 'emote_taunt' ||
          emote.slot === 'emote_gg' ||
          emote.slot === 'emote_spectator')
      ) {
        cooldowns.set(emote.slot, now + EMOTE_ACTION_COOLDOWN_MS);
      }

      return { ok: true, emote };
    },

    stop(playerId) {
      active.delete(playerId);
    },

    clearAll() {
      active.clear();
    },

    cancelOnMoveOrRoundStart(playerId = null) {
      if (playerId !== null) {
        active.delete(playerId);
      } else {
        active.clear();
      }
    },

    getActiveEntry(playerId, now = Date.now()) {
      const entry = active.get(playerId);
      if (!entry) return null;
      if (!entry.isLocal && Inventory.isHideEmotes()) {
        return null;
      }
      if (!entry.loop && now >= entry.expiresAt) {
        active.delete(playerId);
        return null;
      }
      const elapsedMs = Math.max(0, now - entry.startedAt);
      return {
        ...entry,
        elapsedMs,
        frame: getEmoteFrameAt(entry.emote, elapsedMs),
        frameIdx: getEmoteFrameIndex(entry.emote, elapsedMs),
      };
    },

    getActiveCount(now = Date.now()) {
      for (const [key, entry] of active.entries()) {
        if (!entry.loop && now >= entry.expiresAt) {
          active.delete(key);
        }
      }
      return active.size;
    },
  };
}
