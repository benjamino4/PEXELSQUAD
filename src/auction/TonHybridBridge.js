/**
 * TonHybridBridge.js — Optional TON / Fragment-style hybrid ownership stub.
 * STRICTLY HIDDEN behind AdminBridge.getFeatureFlags().tonHybrid (false by default).
 */

import { AdminBridge } from '../admin/AdminBridge.js';

export function isTonHybridEnabled() {
  return Boolean(AdminBridge.getFeatureFlags().tonHybrid);
}

export function getTonBridgeStatus() {
  if (!isTonHybridEnabled()) {
    return {
      enabled: false,
      network: null,
      status: 'disabled',
      message: 'TON hybrid bridge is disabled by admin flag.',
    };
  }
  return {
    enabled: true,
    network: 'TON_MAINNET_STUB',
    status: 'preview_stub',
    message: 'TON hybrid minting stub active (no real on-chain tx in preview).',
  };
}

export function mintNumberNftStub(numberCode, ownerWallet = null) {
  if (!isTonHybridEnabled()) {
    return { ok: false, reason: 'ton_hybrid_disabled' };
  }
  return {
    ok: true,
    stub: true,
    numberCode: String(numberCode || '').padStart(3, '0'),
    ownerWallet: ownerWallet || 'UQ_PREVIEW_WALLET',
    txHash: `ton_stub_${Date.now().toString(36)}`,
  };
}

export const TonHybridBridge = {
  isTonHybridEnabled,
  getTonBridgeStatus,
  mintNumberNftStub,
};
