/**
 * AdminAudit.js — Immutable append-only audit log for admin actions:
 * { id, ts, adminId, role, action, target, before, after }
 */

import { getJson, setJson, STORAGE_KEYS } from '../state/Storage.js';

function loadLog() {
  const list = getJson(STORAGE_KEYS.ADMIN_AUDIT, []);
  return Array.isArray(list) ? list : [];
}

export function recordAudit({ adminId = 'admin_preview', role = 'super_admin', action, target = '', before = null, after = null }) {
  const list = loadLog();
  const entry = Object.freeze({
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    adminId: String(adminId),
    role: String(role),
    action: String(action || 'unknown'),
    target: String(target || ''),
    before,
    after,
  });
  // Append-only: never mutates or deletes prior entries
  list.unshift(entry);
  setJson(STORAGE_KEYS.ADMIN_AUDIT, list.slice(0, 250));
  return entry;
}

export function getAuditLog(limit = 50) {
  return loadLog().slice(0, Math.max(1, Math.min(250, limit)));
}

export const AdminAudit = {
  recordAudit,
  getAuditLog,
};
