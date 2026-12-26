/**
 * AdminScreen.js — Hidden admin console (route: ?admin=1 or bot /admin deep link).
 * NOT exposed in normal player navigation.
 * Enforces AdminAuth role permissions, 2-step confirms on destructive actions,
 * and immutable AdminAudit logging.
 */

import { getAuditLog, recordAudit } from '../admin/AdminAudit.js';
import { authorizeAdminAction, getAdminRole } from '../admin/AdminAuth.js';
import { AdminBridge, MIN_BOT_BALANCE_THRESHOLD } from '../admin/AdminBridge.js';
import { RefundOutbox } from '../admin/RefundOutbox.js';
import { AuctionManager } from '../auction/AuctionManager.js';
import { NumberOwnership } from '../auction/NumberOwnership.js';
import { DEFAULT_TUNABLES, MOVEMENT_MODES } from '../config/tunables.js';
import { AdminTunables } from '../state/AdminTunables.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { getPendingPayouts, retryPendingPayouts } from '../tournament/TelegramStars.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { TournamentStore } from '../tournament/TournamentStore.js';
import { renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';

const TUNABLE_SPECS = [
  { key: 'worldSize', label: 'World Size', min: 800, max: 4800, step: 100 },
  { key: 'finishY', label: 'Finish Line Y', min: 120, max: 800, step: 20 },
  { key: 'playerSpeed', label: 'Player Speed', min: 60, max: 300, step: 5 },
  { key: 'redLightTimerSec', label: 'RL/GL Timer (s)', min: 10, max: 180, step: 5 },
  { key: 'greenMinMs', label: 'Green Min (ms)', min: 500, max: 8000, step: 100 },
  { key: 'greenMaxMs', label: 'Green Max (ms)', min: 1000, max: 12000, step: 100 },
  { key: 'transitionMinMs', label: 'Transition Min (ms)', min: 100, max: 2000, step: 50 },
  { key: 'transitionMaxMs', label: 'Transition Max (ms)', min: 150, max: 3000, step: 50 },
  { key: 'redMinMs', label: 'Red Min (ms)', min: 500, max: 6000, step: 100 },
  { key: 'redMaxMs', label: 'Red Max (ms)', min: 1000, max: 10000, step: 100 },
  { key: 'graceMs', label: 'Grace (ms)', min: 0, max: 500, step: 10 },
  { key: 'aiDelayMinMs', label: 'AI Delay Min (ms)', min: 0, max: 500, step: 10 },
  { key: 'aiDelayMaxMs', label: 'AI Delay Max (ms)', min: 20, max: 1000, step: 20 },
  { key: 'aiFailRate', label: 'AI Fail Rate', min: 0, max: 1, step: 0.05 },
  { key: 'fakeTurnChance', label: 'Fake Turn Chance', min: 0, max: 1, step: 0.05 },
  { key: 'doubleTurnChance', label: 'Double Turn Chance', min: 0, max: 1, step: 0.05 },
  { key: 'rhythmPopMinMs', label: 'Rhythm Pop Min (ms)', min: 100, max: 1500, step: 50 },
  { key: 'rhythmPopMaxMs', label: 'Rhythm Pop Max (ms)', min: 200, max: 2500, step: 50 },
  { key: 'rhythmTimeoutMs', label: 'Rhythm Timeout (ms)', min: 200, max: 2000, step: 50 },
  { key: 'rhythmStumbleMs', label: 'Rhythm Stumble (ms)', min: 100, max: 1500, step: 50 },
  { key: 'minimapHz', label: 'Minimap Hz', min: 1, max: 20, step: 1 },
  { key: 'adaptiveFpsThreshold', label: 'Adaptive FPS', min: 15, max: 55, step: 1 },
];

export function AdminScreen(container, nav) {
  let activeTab = 'DASH';
  let userLookupResult = null;

  const openConfirmModal = (title, message, onConfirm) => {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) {
      onConfirm();
      return;
    }
    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card pixel-panel pixel-panel--pink" role="dialog" aria-modal="true">
          <div class="pixel-panel-header pixel-panel-header--pink">
            ${renderPixelIcon('warning', '#FFFFFF', 14)}
            <span>${title}</span>
          </div>
          <div class="muted" style="font-size:8px;line-height:1.5;margin-bottom:8px;">${message}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="px-btn" id="admConfCancel">CANCEL</button>
            <button type="button" class="px-btn px-btn--pink" id="admConfYes" data-testid="admin-confirm-yes">CONFIRM</button>
          </div>
        </div>
      </div>
    `;
    const close = () => {
      modalRoot.hidden = true;
      modalRoot.innerHTML = '';
    };
    modalRoot.querySelector('#admConfCancel').onclick = close;
    modalRoot.querySelector('#admConfYes').onclick = () => {
      close();
      onConfirm();
    };
  };

  const renderDashTab = () => {
    const buckets = AdminBridge.getLedgerBuckets();
    const summary = AdminBridge.buildDailySummaryDm();
    const refunds = RefundOutbox.getRefundJobs();
    const pending = getPendingPayouts();
    const maxBar = Math.max(1, buckets.adminEarnings, buckets.botTreasury, buckets.prizeEscrow, buckets.totalPayoutsStars);
    const barRow = (label, val, color) => `
      <div class="admin-bar-row">
        <span>${label}</span>
        <div class="admin-bar-track">
          <div class="admin-bar-fill" style="width:${Math.min(100, Math.round((val / maxBar) * 100))}%;background:${color};"></div>
        </div>
        <span style="text-align:right;color:${color};">${val}⭐</span>
      </div>`;

    return `
      ${
        buckets.botTreasury < MIN_BOT_BALANCE_THRESHOLD
          ? `<div class="admin-alert" style="margin-bottom:8px;">LOW BOT TREASURY ALERT (&lt; ${MIN_BOT_BALANCE_THRESHOLD}⭐)</div>`
          : ''
      }
      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>LEDGER BUCKETS</span><span>GROSS ${buckets.totalGrossStars}⭐</span></div>
        <div class="admin-bucket-grid">
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">ADMIN EARNINGS</span>
            <span class="admin-bucket-val" style="color:#FFB800;">${buckets.adminEarnings}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">BOT TREASURY</span>
            <span class="admin-bucket-val" style="color:#00B86B;">${buckets.botTreasury}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">PRIZE ESCROW</span>
            <span class="admin-bucket-val" style="color:#00E5FF;">${buckets.prizeEscrow}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">TOTAL PAYOUTS</span>
            <span class="admin-bucket-val" style="color:#FFFFFF;">${buckets.totalPayoutsStars}⭐</span>
          </div>
        </div>
        <div class="admin-bar-chart">
          ${barRow('ADMIN', buckets.adminEarnings, '#FFB800')}
          ${barRow('TREASURY', buckets.botTreasury, '#00B86B')}
          ${barRow('ESCROW', buckets.prizeEscrow, '#00E5FF')}
          ${barRow('PAYOUTS', buckets.totalPayoutsStars, '#FF2D7A')}
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>WITHDRAW ADMIN EARNINGS</span><span>CAP 5000⭐/24H</span></div>
        <div class="admin-form-grid">
          <input type="number" id="admWithdrawInput" class="admin-input" placeholder="Amount in Stars" min="1" value="${Math.min(100, buckets.adminEarnings || 100)}" />
          <button type="button" class="px-btn px-btn--gold px-btn--full" id="btnAdmWithdraw">REQUEST WITHDRAWAL</button>
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>REFUND OUTBOX (${refunds.length})</span><span>8X BACKOFF</span></div>
        <div style="display:flex;gap:6px;margin-bottom:6px;">
          <button type="button" class="px-btn px-btn--green px-btn--full" id="btnProcessRefunds" data-testid="process-refunds-btn">
            PROCESS RETRIES
          </button>
          <button type="button" class="px-btn px-btn--full" id="btnRetryPayouts">
            RETRY PAYOUTS (${pending.length})
          </button>
        </div>
        <div class="wallet-list">
          ${
            refunds.length === 0
              ? `<div class="muted" style="font-size:7px;">OUTBOX EMPTY</div>`
              : refunds.slice(0, 8).map((r) => `
                  <div class="admin-audit-row">
                    <span>${r.chargeId} · ${r.amountStars}⭐ · ${r.status.toUpperCase()}</span>
                    <span class="muted">${r.reason} (${r.attempts}/${r.maxRetries})</span>
                  </div>`).join('')
          }
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>DAILY SUMMARY DM PREVIEW</span><span>${summary.dateUtc}</span></div>
        <div class="muted" style="font-size:7px;line-height:1.5;">${summary.message}</div>
      </section>
    `;
  };

  const renderOpsTab = () => {
    const tournaments = TournamentStore.loadAll().slice(0, 12);
    const auctions = AuctionManager.getAuctions().slice(0, 12);
    const flags = AdminBridge.getFeatureFlags();

    return `
      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>FEATURE FLAGS</span></div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${Object.entries(flags).map(([k, v]) => `
            <div class="admin-flag-row">
              <span style="font-size:7px;">${k.toUpperCase()}</span>
              <button type="button" class="px-btn ${v ? 'px-btn--green' : ''}" data-flag="${k}" style="min-height:36px;font-size:7px;">
                ${v ? 'ON' : 'OFF'}
              </button>
            </div>`).join('')}
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>CREATE AUCTION</span></div>
        <div class="admin-form-grid">
          <input type="text" id="admAucCode" class="admin-input" placeholder="3-digit code (e.g. 555)" maxlength="3" />
          <input type="number" id="admAucMin" class="admin-input" placeholder="Min Bid Stars" value="600" min="250" />
          <button type="button" class="px-btn px-btn--gold px-btn--full" id="btnAdmCreateAuc">LAUNCH AUCTION</button>
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>TOURNAMENTS (${tournaments.length})</span></div>
        <div class="wallet-list">
          ${tournaments.map((t) => `
            <div class="wallet-row">
              <div class="wallet-row-meta">
                <span class="wallet-row-title">${t.name}</span>
                <span class="wallet-row-sub">${t.status} · ${t.participants.length}/${t.maxPlayers} · ${t.prizePool}⭐</span>
              </div>
              ${t.status !== 'ENDED' && !t.cancelled ? `<button type="button" class="px-btn px-btn--pink" data-cancel-tourney="${t.id}" style="min-height:36px;font-size:6px;">CANCEL</button>` : `<span class="muted">END</span>`}
            </div>`).join('')}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>AUCTIONS (${auctions.length})</span></div>
        <div class="wallet-list">
          ${auctions.map((a) => `
            <div class="wallet-row">
              <div class="wallet-row-meta">
                <span class="wallet-row-title">#${a.code} (${a.tier})</span>
                <span class="wallet-row-sub">${a.status} · Bid ${a.currentBidStars || a.minBidStars}⭐</span>
              </div>
              ${a.status === 'LIVE' ? `<button type="button" class="px-btn px-btn--pink" data-cancel-auc="${a.id}" style="min-height:36px;font-size:6px;">CANCEL</button>` : `<span class="muted">${a.status}</span>`}
            </div>`).join('')}
        </div>
      </section>
    `;
  };

  const renderTunablesTab = () => {
    const t = AdminTunables.getTunables();
    return `
      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header">
          <span>GAMEPLAY TUNABLES</span>
          <button type="button" class="px-btn" id="btnResetTunables" style="min-height:30px;font-size:6px;padding:4px 6px;">RESET</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div class="admin-flag-row">
            <span style="font-size:7px;">MOVEMENT MODE</span>
            <button type="button" class="px-btn px-btn--green" id="btnToggleMoveMode" style="min-height:36px;font-size:6px;">
              ${t.movementMode.toUpperCase()}
            </button>
          </div>
          <div class="admin-flag-row">
            <span style="font-size:7px;">LOCAL MARKER (▼)</span>
            <button type="button" class="px-btn ${t.showLocalMarker ? 'px-btn--green' : ''}" id="btnToggleMarker" style="min-height:36px;font-size:6px;">
              ${t.showLocalMarker ? 'ON' : 'OFF'}
            </button>
          </div>
          ${TUNABLE_SPECS.map((spec) => `
            <div class="admin-tunable-row">
              <div class="admin-tunable-head">
                <span>${spec.label}</span>
                <span style="color:#FFB800;" id="tval_${spec.key}">${t[spec.key]}</span>
              </div>
              <div class="admin-tunable-controls">
                <input type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${t[spec.key]}" data-tunable="${spec.key}" />
              </div>
            </div>`).join('')}
          <button type="button" class="px-btn px-btn--gold px-btn--full" id="btnSaveTunables" data-testid="save-tunables-btn">
            APPLY TUNABLES (2-STEP)
          </button>
        </div>
      </section>
    `;
  };

  const renderAuditTab = () => {
    const logs = getAuditLog().slice(0, 40);
    return `
      <section class="pixel-panel" style="margin-bottom:10px;">
        <div class="pixel-panel-header"><span>USER / NUMBER LOOKUP</span></div>
        <div style="display:flex;gap:6px;">
          <input type="text" id="admLookupInput" class="admin-input" placeholder="Number code (e.g. 001)" maxlength="24" />
          <button type="button" class="px-btn px-btn--green" id="btnAdmLookup">FIND</button>
        </div>
        ${
          userLookupResult
            ? `<div class="admin-audit-row" style="margin-top:6px;"><span>${userLookupResult}</span></div>`
            : ''
        }
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>IMMUTABLE AUDIT LOG (${logs.length})</span></div>
        <div class="wallet-list" data-testid="admin-audit-list">
          ${
            logs.length === 0
              ? `<div class="muted" style="font-size:7px;">NO AUDIT ENTRIES YET</div>`
              : logs.map((e) => `
                  <div class="admin-audit-row">
                    <span style="color:#FFB800;">${e.action.toUpperCase()} → ${e.target}</span>
                    <span class="muted">${e.role} (${e.adminId}) · ${new Date(e.ts).toISOString().slice(11, 19)}</span>
                  </div>`).join('')
          }
        </div>
      </section>
    `;
  };

  const render = () => {
    const userId = GameState.telegramId || 'local_super_admin';
    const role = getAdminRole(userId) || (Economy.isAdmin() ? 'super_admin' : null);

    if (!role) {
      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnAdmBackDenied">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">ADMIN</h2>
        </div>
        <div class="pixel-panel pixel-panel--pink" style="text-align:center;padding:24px;">
          <div style="font-size:10px;color:#FF2D7A;margin-bottom:8px;">ACCESS DENIED</div>
          <div class="muted" style="font-size:8px;line-height:1.5;">
            Authorized admin session required (?admin=1).
          </div>
        </div>
      `;
      container.querySelector('#btnAdmBackDenied').onclick = () => nav.go('home');
      return;
    }

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnAdmBack">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">ADMIN</h2>
        <span class="admin-role-badge">${role}</span>
      </div>

      <div class="admin-nav-grid" role="tablist">
        ${['DASH', 'OPS', 'TUNABLES', 'AUDIT'].map((tab) => `
          <button type="button" class="admin-tab ${activeTab === tab ? 'is-active' : ''}" data-atab="${tab}">
            ${tab}
          </button>`).join('')}
      </div>

      <div id="adminTabBody">
        ${
          activeTab === 'DASH'
            ? renderDashTab()
            : activeTab === 'OPS'
            ? renderOpsTab()
            : activeTab === 'TUNABLES'
            ? renderTunablesTab()
            : renderAuditTab()
        }
      </div>
    `;

    container.querySelector('#btnAdmBack').onclick = () => nav.go('home');
    container.querySelectorAll('[data-atab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.getAttribute('data-atab');
        render();
      };
    });

    // DASH bindings
    const wdBtn = container.querySelector('#btnAdmWithdraw');
    if (wdBtn) {
      wdBtn.onclick = () => {
        const amt = Math.floor(Number(container.querySelector('#admWithdrawInput')?.value) || 0);
        openConfirmModal('CONFIRM WITHDRAWAL', `Withdraw ${amt}⭐ from adminEarnings? (24h cooldown / 5000⭐ daily cap)`, () => {
          const res = AdminBridge.requestAdminWithdrawal(amt, userId);
          showToast(res.ok ? `WITHDREW ${amt}⭐` : `DENIED: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        });
      };
    }
    const prBtn = container.querySelector('#btnProcessRefunds');
    if (prBtn) {
      prBtn.onclick = () => {
        const res = RefundOutbox.processRefundOutbox();
        recordAudit({ adminId: userId, role, action: 'process_refund_outbox', target: 'outbox', before: null, after: res });
        showToast(`REFUNDS: ${res.confirmed} OK, ${res.remaining} LEFT`, 'success');
        render();
      };
    }
    const rpBtn = container.querySelector('#btnRetryPayouts');
    if (rpBtn) {
      rpBtn.onclick = () => {
        const res = retryPendingPayouts();
        showToast(`PAYOUTS: ${res.sent} SENT, ${res.remaining} LEFT`, 'info');
        render();
      };
    }

    // OPS bindings
    container.querySelectorAll('[data-flag]').forEach((btn) => {
      btn.onclick = () => {
        const flag = btn.getAttribute('data-flag');
        const current = AdminBridge.getFeatureFlags()[flag];
        const res = AdminBridge.setFeatureFlag(flag, !current, userId);
        showToast(res.ok ? `${flag.toUpperCase()} → ${!current ? 'ON' : 'OFF'}` : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
        render();
      };
    });
    const caBtn = container.querySelector('#btnAdmCreateAuc');
    if (caBtn) {
      caBtn.onclick = () => {
        const code = container.querySelector('#admAucCode')?.value;
        const minBidStars = Number(container.querySelector('#admAucMin')?.value) || 600;
        const res = AuctionManager.adminCreateAuction({ code, minBidStars }, userId);
        showToast(res.ok ? `AUCTION #${res.auction.code} LIVE` : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
        render();
      };
    }
    container.querySelectorAll('[data-cancel-tourney]').forEach((btn) => {
      btn.onclick = () => {
        const tid = btn.getAttribute('data-cancel-tourney');
        openConfirmModal('CANCEL TOURNAMENT', `Cancel ${tid} and trigger full-only RefundOutbox clawback?`, () => {
          const auth = authorizeAdminAction('cancel_tournament', userId);
          if (!auth.ok) {
            showToast(`DENIED: ${auth.reason}`, 'error');
            return;
          }
          const res = TournamentManager.cancelTournament(tid, 'Cancelled by admin');
          recordAudit({ adminId: userId, role, action: 'cancel_tournament', target: tid, before: null, after: { refunded: res.refunded } });
          showToast(`CANCELLED · REFUNDED ${res.refunded}⭐`, 'gold');
          render();
        });
      };
    });
    container.querySelectorAll('[data-cancel-auc]').forEach((btn) => {
      btn.onclick = () => {
        const aid = btn.getAttribute('data-cancel-auc');
        openConfirmModal('CANCEL AUCTION', `Cancel ${aid} and queue full refund to highest bidder?`, () => {
          const res = AuctionManager.adminCancelAuction(aid, 'Admin cancelled', userId);
          showToast(res.ok ? 'AUCTION CANCELLED' : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        });
      };
    });

    // TUNABLES bindings
    const pendingTunables = {};
    container.querySelectorAll('[data-tunable]').forEach((input) => {
      const key = input.getAttribute('data-tunable');
      input.oninput = () => {
        pendingTunables[key] = Number(input.value);
        const lbl = container.querySelector(`#tval_${key}`);
        if (lbl) lbl.textContent = input.value;
      };
    });
    const mmBtn = container.querySelector('#btnToggleMoveMode');
    if (mmBtn) {
      mmBtn.onclick = () => {
        const cur = AdminTunables.getTunables().movementMode;
        const next = MOVEMENT_MODES[(MOVEMENT_MODES.indexOf(cur) + 1) % MOVEMENT_MODES.length];
        AdminTunables.setTunable('movementMode', next);
        recordAudit({ adminId: userId, role, action: 'edit_tunable', target: 'movementMode', before: cur, after: next });
        showToast(`MOVEMENT → ${next}`, 'success');
        render();
      };
    }
    const mkBtn = container.querySelector('#btnToggleMarker');
    if (mkBtn) {
      mkBtn.onclick = () => {
        const cur = AdminTunables.getTunables().showLocalMarker;
        AdminTunables.setTunable('showLocalMarker', !cur);
        recordAudit({ adminId: userId, role, action: 'edit_tunable', target: 'showLocalMarker', before: cur, after: !cur });
        render();
      };
    }
    const saveTBtn = container.querySelector('#btnSaveTunables');
    if (saveTBtn) {
      saveTBtn.onclick = () => {
        const entries = Object.entries(pendingTunables);
        if (entries.length === 0) {
          showToast('NO CHANGES TO APPLY', 'info');
          return;
        }
        openConfirmModal('APPLY TUNABLES', `Apply ${entries.length} gameplay tunable update(s) for next round?`, () => {
          const auth = authorizeAdminAction('edit_tunables', userId);
          if (!auth.ok) {
            showToast(`DENIED: ${auth.reason}`, 'error');
            return;
          }
          const before = AdminTunables.getTunables();
          for (const [k, v] of entries) AdminTunables.setTunable(k, v);
          recordAudit({ adminId: userId, role, action: 'edit_tunables_batch', target: 'admin_settings', before, after: pendingTunables });
          showToast('TUNABLES APPLIED', 'success');
          render();
        });
      };
    }
    const resetTBtn = container.querySelector('#btnResetTunables');
    if (resetTBtn) {
      resetTBtn.onclick = () => {
        openConfirmModal('RESET TUNABLES', 'Restore all gameplay tunables to default values?', () => {
          AdminTunables.resetTunables();
          recordAudit({ adminId: userId, role, action: 'reset_tunables', target: 'admin_settings', before: null, after: DEFAULT_TUNABLES });
          showToast('TUNABLES RESET', 'gold');
          render();
        });
      };
    }

    // AUDIT / LOOKUP bindings
    const lkBtn = container.querySelector('#btnAdmLookup');
    if (lkBtn) {
      lkBtn.onclick = () => {
        const q = String(container.querySelector('#admLookupInput')?.value || '').trim();
        const rec = NumberOwnership.getOwnerRecord(q);
        userLookupResult = rec
          ? `#${rec.code} → Owner: ${rec.ownerName} (${rec.ownerId}) · Paid ${rec.paidStars}⭐`
          : `No permanent owner found for "${q}".`;
        render();
      };
    }
  };

  return {
    mount() {
      render();
    },
  };
}
