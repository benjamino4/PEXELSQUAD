/**
 * EmotePlayer.js — Real multi-frame ON-BODY pixel emote sprite baker & playback engine.
 *
 * Pre-bakes full 16x16 (32x32 subpixel) character sprite frames per
 * (characterConfig + facing + emoteId + frameIdx) so ZERO floating icons appear
 * above heads and ZERO per-frame fillRect calls run on low-end devices.
 *
 * Rules:
 *   - Waiting: loops while idle in lobby ONLY (cancelled on move or round start)
 *   - Victory: plays once (~1.2s) on Result, then idles
 *   - Elimination: plays once on Death Card / 1s arena death
 *   - Taunt / GG / Spectator: plays once (~1.5s) with 5s cooldown
 *   - Max 10 concurrent emote renders, throttled to 10Hz
 *   - Hide-emotes accessibility toggle hides other players' emotes (own still shows)
 */

import { DEFAULT_CHARACTER } from '../config/palette.js';
import { getEmoteById } from '../data/emotes.js';
import {
  bakeCharacterSprite,
  getSpriteCacheKey,
} from './CharacterEngine.js';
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
    return { headDx: 0, headDy: 0, torsoDx: 0, torsoDy: 0, leftArm: 'down', rightArm: 'down', legs: 'stand' };
  }
  const idx = getEmoteFrameIndex(emote, elapsedMs);
  return emote.frames[idx];
}

/**
 * Bakes a full 16x16 (32x32 subpixel) character sprite posing the given emote frame.
 * Cached by (characterConfig + facing + spriteSheetKey + frameIdx).
 */
export function bakeEmoteFrame(emote, frameIdx = 0, rawConfig = DEFAULT_CHARACTER, facing = 'down') {
  if (typeof document === 'undefined' || !emote) return null;
  const safeIdx = Math.max(0, Math.min((emote.frames?.length || 1) - 1, frameIdx));
  const pose = emote.frames?.[safeIdx] || null;
  const cfg = rawConfig || DEFAULT_CHARACTER;
  const effectiveFacing = pose?.facingOverride || facing || 'down';
  const key = `${getSpriteCacheKey(cfg, effectiveFacing, false, pose)}__${emote.spriteSheetKey || emote.id}_${safeIdx}`;

  if (bakedFrameCache.has(key)) return bakedFrameCache.get(key);
  const cv = bakeCharacterSprite(cfg, effectiveFacing, false, pose);
  if (cv) {
    bakedFrameCache.set(key, cv);
  }
  return cv;
}

export function clearEmoteFrameCache() {
  bakedFrameCache.clear();
}

export function getEmoteFrameCacheSize() {
  return bakedFrameCache.size;
}

/**
 * Draws the pre-baked ON-BODY emote frame directly at the character's position.
 * No detached icons or text labels floating above the head!
 */
export function drawEmoteOnCharacter(ctx, drawX, drawY, drawSize, config, facing, emote, elapsedMs) {
  if (!ctx || !emote || !Array.isArray(emote.frames) || emote.frames.length === 0) return false;
  const frameIdx = getEmoteFrameIndex(emote, elapsedMs);
  const sprite = bakeEmoteFrame(emote, frameIdx, config, facing);
  if (!sprite) return false;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, Math.round(drawX), Math.round(drawY), Math.round(drawSize), Math.round(drawSize));
  ctx.restore();
  return true;
}

/**
 * Legacy helper kept as a no-op / on-body fallback so no floating icons are ever drawn.
 */
export function drawEmoteSpriteOverlay() {
  // Intentionally removed: emotes are now rendered directly on the character sprite body.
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
