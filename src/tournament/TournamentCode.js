/**
 * TournamentCode.js — Generates tournament IDs, 4-8 char passwords,
 * invite URLs (t.me/YourBot/app?startapp=tourney_<id>), and deep-link parsers.
 */

import { TOURNAMENT_BOT_URL } from '../config/tournamentConstants.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTournamentId(rng = Math.random) {
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return id;
}

export function generatePasswordCode(length = 6, rng = Math.random) {
  const len = Math.max(4, Math.min(8, Math.round(length)));
  let code = '';
  for (let i = 0; i < len; i++) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return code;
}

export function sanitizePasswordInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function isValidPasswordFormat(code) {
  const clean = sanitizePasswordInput(code);
  return clean.length >= 4 && clean.length <= 8;
}

export function buildTournamentInviteLink(tournamentId, password = null) {
  const base = `https://${TOURNAMENT_BOT_URL}?startapp=tourney_${tournamentId}`;
  if (password) {
    return `${base}&code=${encodeURIComponent(password)}`;
  }
  return base;
}

export function buildDisplayInviteLink(tournamentId, password = null) {
  const base = `${TOURNAMENT_BOT_URL}?startapp=tourney_${tournamentId}`;
  if (password) {
    return `${base}&code=${password}`;
  }
  return base;
}

/**
 * Parses URL search parameters or Telegram start_param for deep-linking.
 * Handles:
 *   ?startapp=tourney_ABC123
 *   ?startapp=tourney_ABC123?code=K7M3P9
 *   ?startapp=tourney_ABC123&code=K7M3P9
 */
export function parseTournamentDeepLink(searchStr = '', telegramStartParam = '') {
  const qs = new URLSearchParams(searchStr || '');
  const rawStart = qs.get('startapp') || telegramStartParam || '';
  if (!rawStart || !rawStart.startsWith('tourney_')) {
    return null;
  }

  let remainder = rawStart.slice('tourney_'.length);
  let embeddedCode = null;
  if (remainder.includes('?code=')) {
    const parts = remainder.split('?code=');
    remainder = parts[0];
    embeddedCode = sanitizePasswordInput(parts[1] || '');
  } else if (remainder.includes('_')) {
    const parts = remainder.split('_');
    remainder = parts[0];
    embeddedCode = sanitizePasswordInput(parts[1] || '');
  }

  const tournamentId = remainder.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!tournamentId) return null;

  const queryCode = sanitizePasswordInput(qs.get('code') || '');
  return {
    tournamentId,
    code: queryCode || embeddedCode || null,
  };
}
