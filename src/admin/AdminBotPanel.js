/**
 * AdminBotPanel.js — Upgraded hidden Admin Bot Panel powered by crisp pixel
 * inline buttons (>=44px touch targets), breadcrumb navigation, 2-step confirms
 * for destructive actions, immutable AdminAudit logging, and single-source-of-truth
 * AdminRules / AdminTunables / AdminBridge hooks.
 */

import { getAuditLog, recordAudit } from './AdminAudit.js';
import { ADMIN_ROLES, authorizeAdminAction } from './AdminAuth.js';
import { AdminBridge, MIN_BOT_BALANCE_THRESHOLD } from './AdminBridge.js';
import {
  ADMIN_BOT_SECTIONS,
  GAME_RULE_GROUPS,
  getExtendedFeatureFlags,
  getExtRules,
  getTugOfWarRules,
  grantGoodwillClick,
  manageWhitelist,
  removeLobbyPoster,
  resetGameGroupDefaults,
  setGameTunable,
  toggleUserStatus,
  updateExtSectionField,
  upsertLobbyPoster,
} from './AdminRules.js';
import { RefundOutbox } from './RefundOutbox.js';
import { AuctionManager } from '../auction/AuctionManager.js';
import { NumberOwnership } from '../auction/NumberOwnership.js';
import { TIER_ORDER, TOURNAMENT_TIERS } from '../config/tournamentConstants.js';
import { DEFAULT_TUNABLES } from '../config/tunables.js';
import { AdminTunables } from '../state/AdminTunables.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { getPendingPayouts, retryPendingPayouts } from '../tournament/TelegramStars.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { TournamentStore } from '../tournament/TournamentStore.js';
import {
  renderActionButton,
  renderBreadcrumb,
  renderButtonGrid,
  renderConfirmBar,
  renderListPicker,
  renderOptionRow,
  renderReadOnlyRow,
  renderStepperRow,
  renderToggleRow,
} from '../ui/InlineButtonPanel.js';
import { showToast } from '../ui/Toast.js';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function roundStep(val, step) {
  const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(Number(val).toFixed(decimals));
}

export function mountAdminBotPanel(rootEl, { userId, role, onExit }) {
  let currentSection = 'HOME';
  let activeGameGroup = null; // 'red_light' | 'rhythm_sprint' | 'tug_of_war' | 'movement'
  let auditFilter = 'ALL';
  let userLookupQuery = '';
  let userLookupRecord = null;
  let pendingConfirm = null; // { title, message, confirmLabel, onConfirm }
  let editingPosterId = null;
  let exportJsonPreview = '';

  const requestConfirm = ({ title, message, confirmLabel = 'CONFIRM', onConfirm }) => {
    const ext = getExtRules();
    if (!ext.security.twoStepConfirmEnabled) {
      onConfirm();
      return;
    }
    pendingConfirm = { title, message, confirmLabel, onConfirm };
    render();
  };

  const renderFieldControl = (field, tunables) => {
    const val = tunables[field.key];
    const defVal = DEFAULT_TUNABLES[field.key];
    if (field.type === 'toggle') {
      return renderToggleRow({
        key: field.key,
        label: field.label,
        value: val,
        hint: field.lockedNote || `Default: ${defVal ? 'ON' : 'OFF'}`,
        action: 'tunable-toggle',
      });
    }
    if (field.type === 'option') {
      return renderOptionRow({
        key: field.key,
        label: field.label,
        value: val,
        options: field.options,
        hint: field.lockedNote || `Default: ${defVal}`,
        action: 'tunable-option',
      });
    }
    return renderStepperRow({
      key: field.key,
      label: field.label,
      value: val,
      min: field.min,
      max: field.max,
      step: field.step,
      defaultValue: defVal,
      unit: field.unit || '',
      hint: field.lockedNote || '',
      action: 'tunable-step',
    });
  };

  const renderHome = () => {
    const buttons = ADMIN_BOT_SECTIONS.map((s) =>
      renderActionButton({
        action: 'nav',
        payload: s.id,
        label: s.label,
        icon: s.icon,
        variant: s.id === 'TUG_OF_WAR' ? 'pink' : s.id === 'DASHBOARD' ? 'gold' : '',
        testId: `adm-nav-${s.id.toLowerCase()}`,
      })
    );
    return `
      ${renderBreadcrumb(['ADMIN', 'MENU'], false)}
      <section class="pixel-panel">
        <div class="pixel-panel-header">
          <span>INLINE BOT PANEL</span>
          <span style="color:#00B86B;">${esc(role.toUpperCase())}</span>
        </div>
        <div class="muted ibp-note">
          Tap any button below to customize live game rules, tournaments, auctions, shop, lobby, and security. Every change is audit-logged.
        </div>
        ${renderButtonGrid(buttons, 2)}
      </section>
    `;
  };

  const renderDashboard = () => {
    const buckets = AdminBridge.getLedgerBuckets();
    const summary = AdminBridge.buildDailySummaryDm();
    const refunds = RefundOutbox.getRefundJobs();
    const pending = getPendingPayouts();
    const maxBar = Math.max(1, buckets.adminEarnings, buckets.botTreasury, buckets.prizeEscrow, buckets.totalPayoutsStars);
    const barRow = (label, val, color) => `
      <div class="admin-bar-row">
        <span>${esc(label)}</span>
        <div class="admin-bar-track">
          <div class="admin-bar-fill" style="width:${Math.min(100, Math.round((val / maxBar) * 100))}%;background:${color};"></div>
        </div>
        <span style="text-align:right;color:${color};">${val}⭐</span>
      </div>`;

    return `
      ${renderBreadcrumb(['ADMIN', 'DASHBOARD'])}
      ${
        buckets.botTreasury < MIN_BOT_BALANCE_THRESHOLD
          ? `<div class="admin-alert ibp-gap-b">LOW BOT TREASURY ALERT (&lt; ${MIN_BOT_BALANCE_THRESHOLD}⭐)</div>`
          : ''
      }
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>LEDGER BUCKETS</span><span>GROSS ${buckets.totalGrossStars}⭐</span></div>
        <div class="admin-bucket-grid">
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">ADMIN (90%)</span>
            <span class="admin-bucket-val" style="color:#FFB800;">${buckets.adminEarnings}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">TREASURY (10%)</span>
            <span class="admin-bucket-val" style="color:#00B86B;">${buckets.botTreasury}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">PRIZE ESCROW</span>
            <span class="admin-bucket-val" style="color:#00E5FF;">${buckets.prizeEscrow}⭐</span>
          </div>
          <div class="admin-bucket-card">
            <span class="admin-bucket-label">PENDING / REFUND</span>
            <span class="admin-bucket-val" style="color:#FF2D7A;">${pending.length} / ${refunds.length}</span>
          </div>
        </div>
        <div class="admin-bar-chart">
          ${barRow('ADMIN', buckets.adminEarnings, '#FFB800')}
          ${barRow('TREASURY', buckets.botTreasury, '#00B86B')}
          ${barRow('ESCROW', buckets.prizeEscrow, '#00E5FF')}
          ${barRow('PAYOUTS', buckets.totalPayoutsStars, '#FF2D7A')}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>WITHDRAWAL</span><span>CAP 5000⭐/24H</span></div>
        <div class="admin-form-grid">
          <input type="number" id="ibpWithdrawAmt" class="admin-input" min="1" value="${Math.max(10, Math.min(100, buckets.adminEarnings || 100))}" aria-label="Withdrawal amount in Stars" />
          ${renderActionButton({
            id: 'ibpBtnWithdraw',
            action: 'withdraw-request',
            label: 'REQUEST WITHDRAWAL',
            variant: 'gold',
            icon: 'star',
            testId: 'ibp-withdraw-btn',
          })}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>QUICK JUMP</span><span>${esc(summary.dateUtc)}</span></div>
        ${renderButtonGrid([
          renderActionButton({ action: 'nav', payload: 'TUG_OF_WAR', label: 'TUG OF WAR', variant: 'pink', icon: 'bolt' }),
          renderActionButton({ action: 'nav', payload: 'GAME_RULES', label: 'GAME RULES', icon: 'play' }),
          renderActionButton({ action: 'nav', payload: 'REFUNDS', label: `REFUNDS (${refunds.length})`, icon: 'recycle' }),
          renderActionButton({ action: 'nav', payload: 'AUDIT', label: 'AUDIT LOG', icon: 'save' }),
        ], 2)}
        <div class="muted ibp-note" style="margin-top:8px;">${esc(summary.message)}</div>
      </section>
    `;
  };

  const renderGameRulesGroup = (groupId) => {
    const group = GAME_RULE_GROUPS[groupId];
    if (!group) return '';
    const tunables = AdminTunables.getTunables();
    const isTow = groupId === 'tug_of_war';
    return `
      ${renderBreadcrumb(['ADMIN', isTow ? 'TUG OF WAR' : 'GAME RULES', group.shortTitle])}
      <section class="pixel-panel">
        <div class="pixel-panel-header ${isTow ? 'pixel-panel-header--pink' : ''}">
          <span>${esc(group.title)}</span>
          <span style="color:#00B86B;">NEXT ROUND</span>
        </div>
        <div class="muted ibp-note">
          Changes save immediately, log to AdminAudit, and apply starting next round.
        </div>
        <div class="ibp-stack">
          ${group.fields.map((f) => renderFieldControl(f, tunables)).join('')}
        </div>
        <div class="ibp-gap-t">
          ${renderActionButton({
            action: 'reset-group',
            payload: groupId,
            label: 'RESET GAME DEFAULTS',
            variant: 'pink',
            icon: 'warning',
            testId: `ibp-reset-${groupId}`,
          })}
        </div>
      </section>
    `;
  };

  const renderGameRulesPicker = () => {
    if (activeGameGroup && GAME_RULE_GROUPS[activeGameGroup]) {
      return renderGameRulesGroup(activeGameGroup);
    }
    const buttons = Object.values(GAME_RULE_GROUPS).map((g) =>
      renderActionButton({
        action: 'pick-game-group',
        payload: g.id,
        label: g.shortTitle,
        subLabel: `${g.fields.length} params`,
        variant: g.id === 'tug_of_war' ? 'pink' : '',
        icon: g.id === 'tug_of_war' ? 'bolt' : 'play',
        testId: `ibp-group-${g.id}`,
      })
    );
    return `
      ${renderBreadcrumb(['ADMIN', 'GAME RULES'])}
      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>SELECT MINIGAME</span><span>4 GROUPS</span></div>
        <div class="muted ibp-note">Pick a minigame module to edit its timers, physics, or rules via inline buttons.</div>
        ${renderButtonGrid(buttons, 2)}
      </section>
    `;
  };

  const renderTournaments = () => {
    const ext = getExtRules().tournaments;
    const live = TournamentStore.loadAll().slice(0, 12);
    return `
      ${renderBreadcrumb(['ADMIN', 'TOURNAMENTS'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>ECONOMY LOCKS &amp; OFFICIAL</span></div>
        <div class="ibp-stack">
          ${renderReadOnlyRow({ label: 'Registration Cut', value: `${ext.registrationCutPct}% (LOCKED)`, accent: '#FF2D7A' })}
          ${renderReadOnlyRow({ label: 'Gift Tiers (from pool)', value: ext.giftTiers.join(' / '), accent: '#00E5FF' })}
          ${renderToggleRow({ key: 'tournaments.bestRatioEnabled', label: 'Best-Ratio Distribution', value: ext.bestRatioEnabled, action: 'ext-toggle' })}
          ${renderStepperRow({
            key: 'tournaments.officialRewardClick',
            label: 'Official $CLICK Reward',
            value: ext.officialRewardClick,
            min: 50,
            max: 2500,
            step: 50,
            unit: ' CLICK',
            action: 'ext-step',
          })}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>PAYOUT PRESETS</span></div>
        <div class="ibp-stack">
          ${Object.entries(ext.presetsEnabled).map(([pk, enabled]) =>
            renderToggleRow({
              key: `tournaments.presetsEnabled.${pk}`,
              label: `Preset: ${pk.toUpperCase()}`,
              value: enabled,
              action: 'ext-toggle',
            })
          ).join('')}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>TIER TOGGLES &amp; HOST FEES</span><span>${TIER_ORDER.length} TIERS</span></div>
        <div class="ibp-stack">
          ${TIER_ORDER.map((tid) => {
            const tier = TOURNAMENT_TIERS[tid];
            const fee = ext.tierFeeOverrides[tid] ?? tier.hostFeeStars;
            const hasTow = tier.allowedGameIds.includes('tug_of_war_classic');
            return `
              <div class="ibp-card-group">
                ${renderToggleRow({
                  key: `tournaments.enabledTiers.${tid}`,
                  label: `${tier.label} (${tier.minPlayers}-${tier.maxPlayers})`,
                  value: ext.enabledTiers[tid] !== false,
                  hint: hasTow ? 'Includes Tug of War' : tier.sizeGroup.toUpperCase(),
                  action: 'ext-toggle',
                })}
                ${renderStepperRow({
                  key: `tournaments.tierFeeOverrides.${tid}`,
                  label: 'Host Fee',
                  value: fee,
                  min: 0,
                  max: 5000,
                  step: 25,
                  defaultValue: tier.hostFeeStars,
                  unit: '⭐',
                  action: 'ext-step',
                })}
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>LIVE TOURNAMENTS (${live.length})</span></div>
        ${renderListPicker({
          emptyText: 'NO TOURNAMENTS YET',
          items: live.map((t) => ({
            title: t.name,
            sub: `${t.status} · ${t.participants.length}/${t.maxPlayers} · ${t.prizePool}⭐`,
            actionsHtml: t.status !== 'ENDED' && !t.cancelled
              ? renderActionButton({ action: 'cancel-tourney', payload: t.id, label: 'CANCEL', variant: 'pink' })
              : `<span class="muted">ENDED</span>`,
          })),
        })}
      </section>
    `;
  };

  const renderAuctions = () => {
    const ext = getExtRules().auctions;
    const flags = getExtendedFeatureFlags();
    const list = AuctionManager.getAuctions().slice(0, 12);
    return `
      ${renderBreadcrumb(['ADMIN', 'AUCTIONS'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>AUCTION RULES</span></div>
        <div class="ibp-stack">
          ${renderReadOnlyRow({ label: 'Revenue Split', value: ext.splitLabel, accent: '#FFB800' })}
          ${renderStepperRow({ key: 'auctions.minBidStars', label: 'Min Bid', value: ext.minBidStars, min: 100, max: 5000, step: 50, unit: '⭐', action: 'ext-step' })}
          ${renderStepperRow({ key: 'auctions.bidIncrementStars', label: 'Bid Increment', value: ext.bidIncrementStars, min: 50, max: 1000, step: 50, unit: '⭐', action: 'ext-step' })}
          ${renderStepperRow({ key: 'auctions.buyNowMultiplier', label: 'Buy Now Mult', value: ext.buyNowMultiplier, min: 1.1, max: 5.0, step: 0.1, unit: 'x', action: 'ext-step' })}
          ${renderStepperRow({ key: 'auctions.durationHours', label: 'Duration', value: ext.durationHours, min: 1, max: 168, step: 1, unit: 'h', action: 'ext-step' })}
          ${renderStepperRow({ key: 'auctions.antiSnipeWindowSec', label: 'Anti-Snipe Window', value: ext.antiSnipeWindowSec, min: 10, max: 300, step: 10, unit: 's', action: 'ext-step' })}
          ${renderStepperRow({ key: 'auctions.antiSnipeExtendMin', label: 'Anti-Snipe Extend', value: ext.antiSnipeExtendMin, min: 1, max: 30, step: 1, unit: 'm', action: 'ext-step' })}
          ${renderToggleRow({ key: 'auctions.seedBidEnabled', label: 'Seed Bid Allowed', value: ext.seedBidEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'auctions.reauctionsEnabled', label: 'Re-Auctions Allowed', value: ext.reauctionsEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'tonHybrid', label: 'TON Hybrid Bridge', value: flags.tonHybrid, action: 'flag-toggle' })}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>LAUNCH NEW AUCTION</span></div>
        <div class="admin-form-grid">
          <input type="text" id="ibpAucCode" class="admin-input" placeholder="3-digit code (e.g. 555)" maxlength="3" />
          <input type="number" id="ibpAucMin" class="admin-input" value="${ext.minBidStars}" min="100" />
          ${renderActionButton({ action: 'launch-auction', label: 'LAUNCH AUCTION', variant: 'gold', icon: 'star' })}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>AUCTIONS (${list.length})</span></div>
        ${renderListPicker({
          emptyText: 'NO AUCTIONS FOUND',
          items: list.map((a) => ({
            title: `#${a.code} (${a.tier})`,
            sub: `${a.status} · Bid ${a.currentBidStars || a.minBidStars}⭐`,
            actionsHtml: a.status === 'LIVE'
              ? renderActionButton({ action: 'cancel-auction', payload: a.id, label: 'CANCEL', variant: 'pink' })
              : `<span class="muted">${esc(a.status)}</span>`,
          })),
        })}
      </section>
    `;
  };

  const renderShop = () => {
    const ext = getExtRules().shop;
    return `
      ${renderBreadcrumb(['ADMIN', 'SHOP & ECON'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>SHOP SHELVES</span><span>STARS ONLY</span></div>
        <div class="ibp-stack">
          ${renderToggleRow({ key: 'shop.featuredEnabled', label: 'Featured Shelf', value: ext.featuredEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'shop.dailyDealsEnabled', label: 'Daily Deals', value: ext.dailyDealsEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'shop.weekendOffersEnabled', label: 'Weekend Offers', value: ext.weekendOffersEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'shop.starterOfferEnabled', label: 'Starter Offer', value: ext.starterOfferEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'shop.bundlesEnabled', label: 'Bundles Shelf', value: ext.bundlesEnabled, action: 'ext-toggle' })}
          ${renderStepperRow({ key: 'shop.giftSurchargePct', label: 'Gift Surcharge', value: ext.giftSurchargePct, min: 0, max: 100, step: 5, unit: '%', action: 'ext-step' })}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>$CLICK EARNED VALUES</span><span>NO BUY SHOP</span></div>
        <div class="ibp-stack">
          ${renderStepperRow({ key: 'shop.dismantleValues.common', label: 'Dismantle Common', value: ext.dismantleValues.common, min: 1, max: 100, step: 1, unit: ' CLICK', action: 'ext-step' })}
          ${renderStepperRow({ key: 'shop.dismantleValues.rare', label: 'Dismantle Rare', value: ext.dismantleValues.rare, min: 2, max: 150, step: 1, unit: ' CLICK', action: 'ext-step' })}
          ${renderStepperRow({ key: 'shop.dismantleValues.epic', label: 'Dismantle Epic', value: ext.dismantleValues.epic, min: 5, max: 200, step: 5, unit: ' CLICK', action: 'ext-step' })}
          ${renderStepperRow({ key: 'shop.dismantleValues.legendary', label: 'Dismantle Legendary', value: ext.dismantleValues.legendary, min: 10, max: 300, step: 5, unit: ' CLICK', action: 'ext-step' })}
          ${renderStepperRow({ key: 'shop.setBonusClick', label: 'Set Completion Bonus', value: ext.setBonusClick, min: 5, max: 200, step: 5, unit: ' CLICK', action: 'ext-step' })}
          ${renderStepperRow({ key: 'shop.dailySpinClick', label: 'Daily Spin Reward', value: ext.dailySpinClick, min: 5, max: 100, step: 5, unit: ' CLICK', action: 'ext-step' })}
        </div>
      </section>
    `;
  };

  const renderLobby = () => {
    const ext = getExtRules().lobby;
    const editing = editingPosterId ? ext.posters.find((p) => p.id === editingPosterId) : null;
    return `
      ${renderBreadcrumb(['ADMIN', 'LOBBY BLDG'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>BUILDING &amp; POSTERS</span></div>
        <div class="ibp-stack">
          ${renderToggleRow({ key: 'lobby.postersEnabled', label: 'Wall Posters', value: ext.postersEnabled, action: 'ext-toggle' })}
          ${renderStepperRow({ key: 'lobby.posterRotationSec', label: 'Poster Rotation', value: ext.posterRotationSec, min: 3, max: 60, step: 1, unit: 's', action: 'ext-step' })}
          ${renderStepperRow({ key: 'lobby.spawnPadCount', label: 'Spawn Pad Count', value: ext.spawnPadCount, min: 1, max: 12, step: 1, action: 'ext-step' })}
          ${renderStepperRow({ key: 'lobby.guardCount', label: 'Guard Count', value: ext.guardCount, min: 0, max: 20, step: 1, action: 'ext-step' })}
          ${renderToggleRow({ key: 'lobby.lampFlicker', label: 'Lamp Flicker FX', value: ext.lampFlicker, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'lobby.hidePostersDefault', label: 'Hide Posters Default', value: ext.hidePostersDefault, action: 'ext-toggle' })}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>${editing ? 'EDIT POSTER' : 'ADD WALL POSTER'}</span></div>
        <div class="admin-form-grid">
          <input type="text" id="ibpPosterTitle" class="admin-input" placeholder="Title (max 24)" maxlength="24" value="${esc(editing?.title || '')}" />
          <input type="text" id="ibpPosterTagline" class="admin-input" placeholder="Tagline (max 32)" maxlength="32" value="${esc(editing?.tagline || '')}" />
          <input type="text" id="ibpPosterColor" class="admin-input" placeholder="#FF2D7A" maxlength="7" value="${esc(editing?.color || '#FFB800')}" />
          <select id="ibpPosterAction" class="admin-input">
            ${['tournaments', 'auctions', 'shop', 'customize', 'none'].map((a) =>
              `<option value="${a}" ${(editing?.action || 'tournaments') === a ? 'selected' : ''}>ACTION: ${a.toUpperCase()}</option>`
            ).join('')}
          </select>
          ${renderButtonGrid([
            renderActionButton({ action: 'save-poster', payload: editing?.id || '', label: editing ? 'UPDATE POSTER' : 'ADD POSTER', variant: 'green' }),
            editing ? renderActionButton({ action: 'cancel-edit-poster', label: 'CANCEL EDIT' }) : '',
          ].filter(Boolean), editing ? 2 : 1)}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>WALL POSTERS (${ext.posters.length})</span></div>
        ${renderListPicker({
          emptyText: 'NO POSTERS CONFIGURED',
          items: ext.posters.map((p) => ({
            title: `${p.title} (${p.action.toUpperCase()})`,
            sub: `${p.tagline} · ${p.color}`,
            actionsHtml: `
              <button type="button" class="px-btn ibp-mini-btn" data-ibp-action="edit-poster" data-ibp-payload="${esc(p.id)}">EDIT</button>
              <button type="button" class="px-btn px-btn--pink ibp-mini-btn" data-ibp-action="delete-poster" data-ibp-payload="${esc(p.id)}">DEL</button>
            `,
          })),
        })}
      </section>
    `;
  };

  const renderFlags = () => {
    const flags = getExtendedFeatureFlags();
    const defs = [
      { key: 'auctions', label: 'Number Auctions', hint: 'Permanent #001/#456/#067 drops' },
      { key: 'tournaments', label: 'Tournaments', hint: 'Player & OFFICIAL cups' },
      { key: 'shop', label: 'Cosmetic Shop', hint: 'Direct Stars/XTR shop' },
      { key: 'tonHybrid', label: 'TON Hybrid Bridge', hint: 'On-chain ownership sync' },
      { key: 'forceLowEnd', label: 'Force Low-End Mode', hint: 'Cap particles & effects' },
      { key: 'posters', label: 'Lobby Wall Posters', hint: 'Display rotating promos' },
      { key: 'emotes', label: 'On-Body Emotes', hint: '16×16 animated emotes' },
    ];
    return `
      ${renderBreadcrumb(['ADMIN', 'FLAGS'])}
      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>FEATURE FLAGS</span><span>LIVE</span></div>
        <div class="ibp-stack">
          ${defs.map((d) =>
            renderToggleRow({
              key: d.key,
              label: d.label,
              value: flags[d.key],
              hint: d.hint,
              action: 'flag-toggle',
            })
          ).join('')}
        </div>
      </section>
    `;
  };

  const renderUsers = () => {
    const ext = getExtRules().users;
    const tourneyCount = TournamentStore.loadAll().length;
    const localBal = Economy.getBalance();
    const flaggedSet = new Set(ext.flaggedIds);
    const bannedSet = new Set(ext.bannedIds);
    const rec = userLookupRecord;
    const targetId = rec ? String(rec.ownerId || rec.code) : String(GameState.telegramId || 'local_player');
    const isFlagged = flaggedSet.has(targetId);
    const isBanned = bannedSet.has(targetId);

    return `
      ${renderBreadcrumb(['ADMIN', 'USERS'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>USER / NUMBER LOOKUP</span></div>
        <div class="admin-form-grid">
          <input type="text" id="ibpUserQuery" class="admin-input" placeholder="ID, username, or #001" value="${esc(userLookupQuery)}" />
          ${renderActionButton({ action: 'lookup-user', label: 'FIND USER', variant: 'green', icon: 'profile' })}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>PLAYER CARD</span><span>${esc(targetId)}</span></div>
        <div class="ibp-stack">
          ${renderReadOnlyRow({ label: 'Identity', value: rec ? `#${rec.code} · ${rec.ownerName}` : GameState.playerName || 'Local Player', accent: '#FFFFFF' })}
          ${renderReadOnlyRow({ label: '$CLICK Balance', value: `${localBal} CLICK`, accent: '#00B86B' })}
          ${renderReadOnlyRow({ label: 'Owned Badge', value: rec ? `#${rec.code} (${rec.paidStars}⭐)` : 'NONE', accent: '#FFB800' })}
          ${renderReadOnlyRow({ label: 'Tournaments Tracked', value: `${tourneyCount}`, accent: '#00E5FF' })}
          ${renderReadOnlyRow({ label: 'Status', value: isBanned ? 'BANNED' : isFlagged ? 'FLAGGED' : 'CLEAN', accent: isBanned ? '#FF2D7A' : isFlagged ? '#FFB800' : '#00B86B' })}
          ${renderButtonGrid([
            renderActionButton({ action: 'grant-goodwill', payload: targetId, label: '+50 $CLICK', variant: 'gold' }),
            renderActionButton({ action: 'toggle-user-flag', payload: targetId, label: isFlagged ? 'UNFLAG' : 'FLAG' }),
            renderActionButton({ action: 'toggle-user-ban', payload: targetId, label: isBanned ? 'UNBAN' : 'BAN', variant: 'pink' }),
          ], 2)}
        </div>
      </section>
    `;
  };

  const renderRefunds = () => {
    const refunds = RefundOutbox.getRefundJobs();
    const pending = getPendingPayouts();
    return `
      ${renderBreadcrumb(['ADMIN', 'REFUNDS'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>REFUND QUEUE (${refunds.length})</span><span>FULL ONLY</span></div>
        ${renderButtonGrid([
          renderActionButton({ action: 'retry-refunds', label: 'RETRY ALL', variant: 'green', icon: 'recycle' }),
          renderActionButton({ action: 'retry-payouts', label: `PAYOUTS (${pending.length})`, variant: 'gold' }),
        ], 2)}
        <div class="ibp-gap-t">
          ${renderListPicker({
            emptyText: 'REFUND OUTBOX EMPTY',
            items: refunds.slice(0, 15).map((r) => ({
              title: `${r.chargeId} · ${r.amountStars}⭐`,
              sub: `${r.status.toUpperCase()} · ${r.reason} (${r.attempts}/${r.maxRetries})`,
            })),
          })}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>SUPPORT GOODWILL</span></div>
        <div class="muted ibp-note">Grant earned-only $CLICK goodwill compensation directly to local/target player account (audit-logged).</div>
        ${renderActionButton({
          action: 'grant-goodwill',
          payload: GameState.telegramId || 'local_player',
          label: 'GRANT +50 $CLICK GOODWILL',
          variant: 'gold',
        })}
      </section>
    `;
  };

  const renderAudit = () => {
    const allLogs = getAuditLog();
    const filters = ['ALL', 'RULES', 'FLAGS', 'ECON', 'USERS', 'SECURITY'];
    const filtered = allLogs.filter((entry) => {
      if (auditFilter === 'ALL') return true;
      const act = String(entry.action || '').toLowerCase();
      if (auditFilter === 'RULES') return act.includes('rule') || act.includes('tunable') || act.includes('reset') || act.includes('poster');
      if (auditFilter === 'FLAGS') return act.includes('flag');
      if (auditFilter === 'ECON') return act.includes('withdraw') || act.includes('refund') || act.includes('goodwill') || act.includes('auction') || act.includes('tourney') || act.includes('tournament');
      if (auditFilter === 'USERS') return act.includes('ban') || act.includes('flag_user');
      if (auditFilter === 'SECURITY') return act.includes('whitelist') || act.includes('security');
      return true;
    }).slice(0, 40);

    return `
      ${renderBreadcrumb(['ADMIN', 'AUDIT LOG'])}
      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>IMMUTABLE LOG (${filtered.length}/${allLogs.length})</span></div>
        <div class="ibp-options ibp-gap-b">
          ${filters.map((f) => `
            <button type="button" class="px-btn ibp-opt-btn ${auditFilter === f ? 'px-btn--gold' : ''}" data-ibp-action="audit-filter" data-ibp-payload="${f}">${f}</button>
          `).join('')}
        </div>
        <div class="ibp-gap-b">
          ${renderActionButton({ action: 'export-audit', label: 'EXPORT JSON PREVIEW', icon: 'save' })}
        </div>
        ${
          exportJsonPreview
            ? `<textarea class="admin-input ibp-json-box" readonly aria-label="Audit JSON Export">${esc(exportJsonPreview)}</textarea>`
            : ''
        }
        ${renderListPicker({
          emptyText: 'NO AUDIT ENTRIES MATCH FILTER',
          items: filtered.map((e) => ({
            title: `${String(e.action).toUpperCase()} → ${e.target}`,
            sub: `${e.role} (${e.adminId}) · ${new Date(e.ts).toISOString().slice(11, 19)}`,
          })),
        })}
      </section>
    `;
  };

  const renderSecurity = () => {
    const ext = getExtRules().security;
    return `
      ${renderBreadcrumb(['ADMIN', 'SECURITY'])}
      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>POLICIES &amp; THRESHOLDS</span></div>
        <div class="ibp-stack">
          ${renderStepperRow({ key: 'security.withdrawalCooldownHours', label: 'Withdrawal Cooldown', value: ext.withdrawalCooldownHours, min: 1, max: 168, step: 1, unit: 'h', action: 'ext-step' })}
          ${renderStepperRow({ key: 'security.withdrawalDailyCapStars', label: 'Daily Withdraw Cap', value: ext.withdrawalDailyCapStars, min: 100, max: 50000, step: 250, unit: '⭐', action: 'ext-step' })}
          ${renderStepperRow({ key: 'security.minBotBalanceStars', label: 'Min Bot Balance', value: ext.minBotBalanceStars, min: 100, max: 2000, step: 50, unit: '⭐', action: 'ext-step' })}
          ${renderToggleRow({ key: 'security.twoStepConfirmEnabled', label: '2-Step Confirm Dialogs', value: ext.twoStepConfirmEnabled, action: 'ext-toggle' })}
          ${renderToggleRow({ key: 'security.dailySummaryDmEnabled', label: 'Daily Summary DM', value: ext.dailySummaryDmEnabled, action: 'ext-toggle' })}
          ${renderReadOnlyRow({ label: 'Command Allowlist', value: 'ADMIN / OPS / SUPPORT', accent: '#00E5FF' })}
        </div>
      </section>

      <section class="pixel-panel ibp-gap-b">
        <div class="pixel-panel-header"><span>ADD ADMIN WHITELIST</span></div>
        <div class="admin-form-grid">
          <input type="text" id="ibpWlId" class="admin-input" placeholder="Telegram ID" />
          <select id="ibpWlRole" class="admin-input">
            <option value="${ADMIN_ROLES.OPS_ADMIN}">OPS_ADMIN</option>
            <option value="${ADMIN_ROLES.SUPPORT}">SUPPORT</option>
            <option value="${ADMIN_ROLES.SUPER_ADMIN}">SUPER_ADMIN</option>
          </select>
          ${renderActionButton({ action: 'wl-add', label: 'ADD TO WHITELIST', variant: 'green', icon: 'lock' })}
        </div>
      </section>

      <section class="pixel-panel">
        <div class="pixel-panel-header"><span>WHITELIST (${ext.whitelistIds.length})</span></div>
        ${renderListPicker({
          emptyText: 'NO WHITELISTED ADMINS',
          items: ext.whitelistIds.map((id) => ({
            title: id,
            sub: `ROLE: ${(ext.roleMap[id] || ADMIN_ROLES.OPS_ADMIN).toUpperCase()}`,
            actionsHtml: id === userId || id === 'admin_preview'
              ? `<span class="muted">YOU</span>`
              : `<button type="button" class="px-btn px-btn--pink ibp-mini-btn" data-ibp-action="wl-remove" data-ibp-payload="${esc(id)}">REM</button>`,
          })),
        })}
      </section>
    `;
  };

  const renderSection = () => {
    switch (currentSection) {
      case 'DASHBOARD': return renderDashboard();
      case 'GAME_RULES': return renderGameRulesPicker();
      case 'TUG_OF_WAR': return renderGameRulesGroup('tug_of_war');
      case 'TOURNAMENTS': return renderTournaments();
      case 'AUCTIONS': return renderAuctions();
      case 'SHOP': return renderShop();
      case 'LOBBY': return renderLobby();
      case 'FLAGS': return renderFlags();
      case 'USERS': return renderUsers();
      case 'REFUNDS': return renderRefunds();
      case 'AUDIT': return renderAudit();
      case 'SECURITY': return renderSecurity();
      default: return renderHome();
    }
  };

  const handleAction = (el) => {
    const action = el.getAttribute('data-ibp-action');
    const key = el.getAttribute('data-ibp-key') || '';
    const payload = el.getAttribute('data-ibp-payload') || '';
    const delta = Number(el.getAttribute('data-ibp-delta'));

    if (action === 'nav') {
      currentSection = payload || 'HOME';
      activeGameGroup = null;
      pendingConfirm = null;
      exportJsonPreview = '';
      render();
      return;
    }

    if (action === 'pick-game-group') {
      activeGameGroup = payload;
      render();
      return;
    }

    if (action === 'tunable-step') {
      const cur = Number(AdminTunables.getTunables()[key]);
      const next = roundStep(cur + delta, Math.abs(delta));
      const res = setGameTunable(key, next, userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'tunable-toggle') {
      const cur = Boolean(AdminTunables.getTunables()[key]);
      const res = setGameTunable(key, !cur, userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'tunable-option') {
      const res = setGameTunable(key, payload, userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'reset-group') {
      requestConfirm({
        title: 'RESET DEFAULTS',
        message: `Restore all parameters in ${payload.toUpperCase()} to default values?`,
        confirmLabel: 'RESET NOW',
        onConfirm: () => {
          const res = resetGameGroupDefaults(payload, userId);
          showToast(res.ok ? 'DEFAULTS RESTORED' : `DENIED: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'ext-step' || action === 'ext-toggle') {
      const parts = key.split('.');
      const section = parts[0];
      const pathKey = parts.slice(1).join('.');
      const ext = getExtRules();
      let cur = ext[section];
      for (const p of parts.slice(1)) cur = cur?.[p];
      const nextVal = action === 'ext-toggle' ? !cur : roundStep(Number(cur || 0) + delta, Math.abs(delta));
      const clampedVal = typeof nextVal === 'number' ? Math.max(0, nextVal) : nextVal;
      const res = updateExtSectionField(section, pathKey, clampedVal, userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'flag-toggle') {
      const flags = getExtendedFeatureFlags();
      const res = updateExtSectionField('flags', key, !flags[key], userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'withdraw-request') {
      const amt = Math.floor(Number(rootEl.querySelector('#ibpWithdrawAmt')?.value) || 0);
      requestConfirm({
        title: 'CONFIRM WITHDRAWAL',
        message: `Withdraw ${amt}⭐ from adminEarnings (24h cooldown / daily cap)?`,
        onConfirm: () => {
          const res = AdminBridge.requestAdminWithdrawal(amt, userId);
          showToast(res.ok ? `WITHDREW ${amt}⭐` : `DENIED: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'cancel-tourney') {
      requestConfirm({
        title: 'CANCEL TOURNAMENT',
        message: `Cancel ${payload} and trigger full-only RefundOutbox clawback?`,
        onConfirm: () => {
          const auth = authorizeAdminAction('cancel_tournament', userId);
          if (!auth.ok) {
            showToast(`DENIED: ${auth.reason}`, 'error');
            return;
          }
          const res = TournamentManager.cancelTournament(payload, 'Cancelled by admin');
          recordAudit({ adminId: userId, role, action: 'cancel_tournament', target: payload, before: null, after: { refunded: res.refunded } });
          showToast(`CANCELLED · REFUNDED ${res.refunded}⭐`, 'gold');
          render();
        },
      });
      return;
    }

    if (action === 'launch-auction') {
      const code = rootEl.querySelector('#ibpAucCode')?.value;
      const minBidStars = Number(rootEl.querySelector('#ibpAucMin')?.value) || getExtRules().auctions.minBidStars;
      const res = AuctionManager.adminCreateAuction({ code, minBidStars }, userId);
      showToast(res.ok ? `AUCTION #${res.auction.code} LIVE` : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
      render();
      return;
    }

    if (action === 'cancel-auction') {
      requestConfirm({
        title: 'CANCEL AUCTION',
        message: `Cancel auction ${payload} and queue full refund to top bidder?`,
        onConfirm: () => {
          const res = AuctionManager.adminCancelAuction(payload, 'Admin cancelled', userId);
          showToast(res.ok ? 'AUCTION CANCELLED' : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'edit-poster') {
      editingPosterId = payload;
      render();
      return;
    }

    if (action === 'cancel-edit-poster') {
      editingPosterId = null;
      render();
      return;
    }

    if (action === 'save-poster') {
      const title = rootEl.querySelector('#ibpPosterTitle')?.value;
      const tagline = rootEl.querySelector('#ibpPosterTagline')?.value;
      const color = rootEl.querySelector('#ibpPosterColor')?.value;
      const pAction = rootEl.querySelector('#ibpPosterAction')?.value;
      const res = upsertLobbyPoster({ id: payload || undefined, title, tagline, color, action: pAction }, userId);
      editingPosterId = null;
      showToast(res.ok ? 'SAVED' : `ERROR: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'delete-poster') {
      requestConfirm({
        title: 'REMOVE POSTER',
        message: `Delete wall poster "${payload}" from the lobby building?`,
        onConfirm: () => {
          const res = removeLobbyPoster(payload, userId);
          showToast(res.ok ? 'REMOVED' : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'lookup-user') {
      userLookupQuery = String(rootEl.querySelector('#ibpUserQuery')?.value || '').trim();
      userLookupRecord = NumberOwnership.getOwnerRecord(userLookupQuery);
      render();
      return;
    }

    if (action === 'grant-goodwill') {
      requestConfirm({
        title: 'GRANT GOODWILL $CLICK',
        message: `Credit +50 earned-only $CLICK to ${payload}?`,
        confirmLabel: 'GRANT +50',
        onConfirm: () => {
          const res = grantGoodwillClick(payload, 50, 'Admin goodwill', userId);
          showToast(res.ok ? '+50 $CLICK GRANTED' : `DENIED: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'toggle-user-flag') {
      const res = toggleUserStatus(payload, 'flagged', userId);
      showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'toggle-user-ban') {
      requestConfirm({
        title: 'TOGGLE USER BAN',
        message: `Toggle ban status for account "${payload}"?`,
        onConfirm: () => {
          const res = toggleUserStatus(payload, 'banned', userId);
          showToast(res.ok ? 'SAVED' : `DENIED: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
      return;
    }

    if (action === 'retry-refunds') {
      const res = RefundOutbox.processRefundOutbox();
      recordAudit({ adminId: userId, role, action: 'process_refund_outbox', target: 'outbox', before: null, after: res });
      showToast(`REFUNDS: ${res.confirmed} OK, ${res.remaining} LEFT`, 'success');
      render();
      return;
    }

    if (action === 'retry-payouts') {
      const res = retryPendingPayouts();
      showToast(`PAYOUTS: ${res.sent} SENT, ${res.remaining} LEFT`, 'info');
      render();
      return;
    }

    if (action === 'audit-filter') {
      auditFilter = payload || 'ALL';
      render();
      return;
    }

    if (action === 'export-audit') {
      exportJsonPreview = JSON.stringify(getAuditLog().slice(0, 50), null, 2);
      render();
      return;
    }

    if (action === 'wl-add') {
      const id = rootEl.querySelector('#ibpWlId')?.value;
      const wlRole = rootEl.querySelector('#ibpWlRole')?.value;
      const res = manageWhitelist(id, wlRole, false, userId);
      showToast(res.ok ? 'SAVED' : `ERROR: ${res.reason}`, res.ok ? 'success' : 'error');
      render();
      return;
    }

    if (action === 'wl-remove') {
      requestConfirm({
        title: 'REMOVE ADMIN',
        message: `Revoke whitelist access for "${payload}"?`,
        onConfirm: () => {
          const res = manageWhitelist(payload, null, true, userId);
          showToast(res.ok ? 'REMOVED' : `ERROR: ${res.reason}`, res.ok ? 'gold' : 'error');
          render();
        },
      });
    }
  };

  const render = () => {
    rootEl.innerHTML = `
      <div class="ibp-shell" data-testid="admin-bot-panel">
        ${
          pendingConfirm
            ? `<div class="ibp-gap-b">${renderConfirmBar(pendingConfirm)}</div>`
            : ''
        }
        ${renderSection()}
      </div>
    `;

    const backBtn = rootEl.querySelector('[data-ibp-back]');
    if (backBtn) {
      backBtn.onclick = () => {
        pendingConfirm = null;
        if (currentSection === 'GAME_RULES' && activeGameGroup) {
          activeGameGroup = null;
        } else if (currentSection !== 'HOME') {
          currentSection = 'HOME';
        } else if (onExit) {
          onExit();
          return;
        }
        render();
      };
    }

    const cCancel = rootEl.querySelector('[data-ibp-confirm="cancel"]');
    if (cCancel) {
      cCancel.onclick = () => {
        pendingConfirm = null;
        render();
      };
    }

    const cYes = rootEl.querySelector('[data-ibp-confirm="yes"]');
    if (cYes) {
      cYes.onclick = () => {
        const fn = pendingConfirm?.onConfirm;
        pendingConfirm = null;
        if (fn) fn();
        else render();
      };
    }

    rootEl.querySelectorAll('[data-ibp-action]').forEach((btn) => {
      btn.onclick = () => handleAction(btn);
    });
  };

  render();

  return {
    destroy() {
      rootEl.innerHTML = '';
    },
    getCurrentSection() {
      return currentSection;
    },
    getTowSnapshot() {
      return getTugOfWarRules();
    },
  };
}
