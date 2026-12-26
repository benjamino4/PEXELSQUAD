/**
 * AdminAuth.js — Layered admin security stubs for PIXEL SQUID:
 *   - Telegram user ID whitelist
 *   - Server-side initData HMAC validation stub on every admin request
 *   - Role tiers: super_admin, ops_admin (read-only), support (refunds only)
 *   - Command allowlist per role
 */

import { Economy } from '../state/Economy.js';

export const ADMIN_ROLES = {
  SUPER_ADMIN: 'super_admin',
  OPS_ADMIN: 'ops_admin',
  SUPPORT: 'support',
};

export const ADMIN_WHITELIST = new Map([
  ['admin_preview', ADMIN_ROLES.SUPER_ADMIN],
  ['100001', ADMIN_ROLES.SUPER_ADMIN],
  ['100002', ADMIN_ROLES.OPS_ADMIN],
  ['100003', ADMIN_ROLES.SUPPORT],
]);

export const ROLE_COMMAND_ALLOWLIST = {
  super_admin: new Set([
    'view_dashboard',
    'view_audit',
    'edit_tunables',
    'edit_flags',
    'manage_auctions',
    'manage_tournaments',
    'cancel_tournament',
    'process_refund',
    'withdraw_stars',
    'edit_fees',
    'manage_payouts',
    'user_lookup',
    'daily_summary',
  ]),
  ops_admin: new Set([
    'view_dashboard',
    'view_audit',
    'user_lookup',
    'daily_summary',
  ]),
  support: new Set([
    'view_dashboard',
    'process_refund',
    'user_lookup',
  ]),
};

export function validateInitDataHmacStub(initData = '') {
  // Server-side MUST validate Telegram WebApp initData HMAC-SHA256 using BOT_TOKEN.
  return {
    ok: true,
    verified: Boolean(initData) || Economy.isAdmin(),
    mode: initData ? 'hmac_stub_checked' : 'browser_preview_admin',
  };
}

export function getAdminRole(telegramUserId = null) {
  const id = telegramUserId ? String(telegramUserId) : Economy.isAdmin() ? 'admin_preview' : null;
  if (!id) return null;
  return ADMIN_WHITELIST.get(id) || (Economy.isAdmin() ? ADMIN_ROLES.SUPER_ADMIN : null);
}

export function authorizeAdminAction(action, telegramUserId = null, initData = '') {
  const hmac = validateInitDataHmacStub(initData);
  if (!hmac.ok) {
    return { ok: false, reason: 'invalid_init_data' };
  }
  const role = getAdminRole(telegramUserId);
  if (!role) {
    return { ok: false, reason: 'not_whitelisted' };
  }
  const allowlist = ROLE_COMMAND_ALLOWLIST[role];
  if (!allowlist || !allowlist.has(action)) {
    return { ok: false, reason: 'forbidden_role_action', role, action };
  }
  return {
    ok: true,
    role,
    adminId: telegramUserId ? String(telegramUserId) : 'admin_preview',
  };
}

export const AdminAuth = {
  ADMIN_ROLES,
  ROLE_COMMAND_ALLOWLIST,
  validateInitDataHmacStub,
  getAdminRole,
  authorizeAdminAction,
};
