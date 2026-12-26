/**
 * CreateTournamentScreen.js — 5-Step Telegram Stars (XTR) Tournament Wizard:
 *   Step 1: Exact 8 Tiers (2–10 FREE ... 500–1000 200 Stars) + Templates
 *   Step 2: Pick & order 2–6 mini-games
 *   Step 3: Entry (0/5/10/15/20/50 Stars), Expected Players, Host Funding toggle
 *           (0/20/50/100/200 Stars), Distribution (Top 1/3/5/10/Custom %),
 *           [BEST RATIO] gold button with sparkle icon, live Projected Prize Pool
 *           & Telegram Gift breakdown preview per winner.
 *   Step 4: Visibility (PUBLIC / PRIVATE + 4–8 char password & share link)
 *   Step 5: Confirm preview card, [SAVE AS TEMPLATE], [PAY & CREATE] via Stars invoice.
 */

import {
  ENTRY_FEE_OPTIONS,
  HOST_FUNDING_OPTIONS,
  PRIZE_SPLITS,
  TIER_ORDER,
  TOURNAMENT_GAMES,
  TOURNAMENT_TIERS,
  VISIBILITY_OPTIONS,
} from '../config/tournamentConstants.js';
import { Economy } from '../state/Economy.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import {
  createHostFundingInvoiceLink,
  createHostingInvoiceLink,
  openStarsInvoiceModal,
} from '../tournament/TelegramStars.js';
import {
  buildDisplayInviteLink,
  generatePasswordCode,
  generateTournamentId,
  isValidPasswordFormat,
  sanitizePasswordInput,
} from '../tournament/TournamentCode.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import {
  clampTierMaxPlayers,
  computeBestRatioSplit,
  computePoolAccounting,
  computePrizeBreakdown,
  computeTournamentPool,
  getAllowedGamesForTier,
  getTierConfig,
  validateCustomPcts,
} from '../tournament/TournamentTiers.js';
import { renderAdminBadge, renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { copyToClipboard } from '../ui/ShareSheet.js';
import { showToast } from '../ui/Toast.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function CreateTournamentScreen(container, nav, params = {}) {
  let step = 1;
  const prefill = params.prefill || {};
  const initialTier = prefill.tier && TOURNAMENT_TIERS[prefill.tier] ? prefill.tier : 'T2_10';
  const tierCfgInit = getTierConfig(initialTier);
  const initialMax = clampTierMaxPlayers(initialTier, prefill.maxPlayers || tierCfgInit.defaultMaxPlayers);

  const draft = {
    previewId: generateTournamentId(),
    name: prefill.name || 'Pixel Survival Cup',
    tier: initialTier,
    games: Array.isArray(prefill.games) && prefill.games.length >= 2
      ? [...prefill.games]
      : tierCfgInit.allowedGameIds.slice(0, 2),
    entryFee: ENTRY_FEE_OPTIONS.includes(Number(prefill.entryFee)) ? Number(prefill.entryFee) : 10,
    expectedPlayers: clampTierMaxPlayers(initialTier, prefill.expectedPlayers || initialMax),
    hostFundingOn: Number(prefill.hostFundedStars || 0) > 0,
    hostFundedStars: HOST_FUNDING_OPTIONS.includes(Number(prefill.hostFundedStars))
      ? Number(prefill.hostFundedStars)
      : 0,
    prizeSplit: prefill.prizeSplit && PRIZE_SPLITS[prefill.prizeSplit] ? prefill.prizeSplit : 'top3',
    customPcts: Array.isArray(prefill.customPcts) ? [...prefill.customPcts] : [50, 30, 20],
    maxPlayers: initialMax,
    visibility: prefill.visibility === 'private' ? 'private' : 'public',
    requirePassword: true,
    password: prefill.password || generatePasswordCode(6),
    isAdminOfficial: Boolean(prefill.isAdminOfficial && Economy.isAdmin()),
  };

  let dragSourceIndex = null;

  const getEffectiveFunding = () => (draft.hostFundingOn ? draft.hostFundedStars : 0);

  const getPoolSnapshot = () => {
    const totalPool = computeTournamentPool(
      draft.entryFee,
      draft.expectedPlayers,
      getEffectiveFunding()
    );
    const accounting = computePoolAccounting(totalPool);
    const breakdown = computePrizeBreakdown(
      accounting.winnersTotal,
      draft.prizeSplit,
      draft.customPcts
    );
    return { totalPool, accounting, breakdown };
  };

  const getActiveRankCount = () => {
    if (draft.prizeSplit === 'top1') return 1;
    if (draft.prizeSplit === 'top3') return 3;
    if (draft.prizeSplit === 'top5') return 5;
    if (draft.prizeSplit === 'top10') return 10;
    return draft.customPcts.length || 3;
  };

  return {
    mount() {
      const renderStep = () => {
        const tierCfg = getTierConfig(draft.tier);
        const isAdmin = Economy.isAdmin();
        const clickBal = Economy.getBalance();
        const templates = TournamentManager.getTemplates();
        const allowedGames = getAllowedGamesForTier(draft.tier);
        const allowedSet = new Set(allowedGames.map((g) => g.id));

        draft.games = draft.games.filter((id) => allowedSet.has(id));
        if (draft.games.length < 2) {
          draft.games = allowedGames.slice(0, 2).map((g) => g.id);
        }

        let bodyHtml = '';

        if (step === 1) {
          bodyHtml = `
            ${
              templates.length > 0
                ? `<div class="pixel-panel" style="margin-bottom:8px;">
                     <div class="section-label"><span>SAVED TEMPLATES</span></div>
                     <div class="tpl-row">
                       ${templates
                         .map(
                           (tpl, idx) => `
                           <button type="button" class="chip-btn tpl-btn" data-tpl-idx="${idx}">
                             ${escapeHtml(tpl.name)}
                           </button>`
                         )
                         .join('')}
                     </div>
                   </div>`
                : ''
            }
            <div class="wizard-step-title">STEP 1 · SELECT TIER (HOSTING FEE)</div>
            <div class="tier-grid-compact">
              ${TIER_ORDER.map((tid) => {
                const t = TOURNAMENT_TIERS[tid];
                const selected = draft.tier === tid;
                return `
                  <button
                    type="button"
                    class="tier-card ${selected ? 'is-selected' : ''}"
                    data-tier-id="${tid}"
                    data-testid="tier-card-${tid}"
                    style="--tier-color:${t.badgeColor};"
                  >
                    <div class="tier-card-head">
                      <span class="tier-badge" style="color:${t.badgeColor};border-color:${t.badgeColor};background:#0B0E14;font-size:7px;padding:2px 4px;">
                        ${t.rangeLabel}
                      </span>
                    </div>
                    <div class="mono" style="font-size:10px;font-weight:700;display:inline-flex;align-items:center;gap:4px;color:${t.hostFeeStars > 0 ? '#FFB800' : '#00B86B'};">
                      ${
                        t.hostFeeStars === 0
                          ? 'FREE'
                          : `${renderPixelIcon('star', '#FFB800', 12)}<span>${t.hostFeeStars}</span>`
                      }
                    </div>
                    <div class="mono" style="font-size:7px;color:var(--text-muted);">${t.subtitle}</div>
                  </button>
                `;
              }).join('')}
            </div>
            ${
              isAdmin
                ? `<div class="pixel-panel" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
                     <div style="display:flex;align-items:center;gap:6px;">
                       ${renderAdminBadge()}
                       <span class="mono" style="font-size:8px;">OFFICIAL $CLICK CUP</span>
                     </div>
                     <button type="button" class="chip-btn ${draft.isAdminOfficial ? 'is-selected' : ''}" id="btnToggleAdminCup">
                       ${draft.isAdminOfficial ? 'ON' : 'OFF'}
                     </button>
                   </div>`
                : ''
            }
          `;
        } else if (step === 2) {
          bodyHtml = `
            <div class="wizard-step-title">STEP 2 · PICK & ORDER 2–6 GAMES</div>
            <div class="pixel-panel" style="margin-bottom:8px;">
              <div class="section-label">
                <span>SEQUENCE (${draft.games.length}/6)</span>
                <span class="section-value">DRAG OR ▲▼</span>
              </div>
              <div class="game-seq-list" id="selectedGamesList">
                ${draft.games
                  .map((gid, idx) => {
                    const g = TOURNAMENT_GAMES[gid];
                    if (!g) return '';
                    return `
                      <div
                        class="game-seq-item"
                        draggable="true"
                        data-seq-idx="${idx}"
                        data-testid="selected-game-${idx}"
                      >
                        <span class="mono" style="font-size:10px;font-weight:700;color:#FFB800;">#${idx + 1}</span>
                        ${renderPixelSvgIcon(g.iconType, g.accent, 16)}
                        <div style="flex:1;min-width:0;">
                          <div style="font-family:var(--font-mono);font-size:9px;font-weight:700;">${g.name}</div>
                          <div class="mono" style="font-size:7px;color:var(--text-muted);">
                            ${g.durationSec}S · ELIM ${g.elimRate}
                          </div>
                        </div>
                        <div class="seq-controls">
                          <button type="button" class="seq-btn" data-move-up="${idx}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>▲</button>
                          <button type="button" class="seq-btn" data-move-down="${idx}" aria-label="Move down" ${idx === draft.games.length - 1 ? 'disabled' : ''}>▼</button>
                          <button type="button" class="seq-btn seq-btn--del" data-remove-idx="${idx}" aria-label="Remove game" ${draft.games.length <= 2 ? 'disabled' : ''}>${renderPixelIcon('cross', '#FF2D7A', 12)}</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="pixel-panel">
              <div class="section-label">
                <span>TIER POOL</span>
                <span class="section-value">TAP + TO ADD</span>
              </div>
              <div class="pool-games-grid">
                ${allowedGames
                  .map(
                    (g) => `
                    <button
                      type="button"
                      class="pool-game-btn"
                      data-add-game="${g.id}"
                      data-testid="add-game-${g.id}"
                      ${draft.games.length >= 6 ? 'disabled' : ''}
                    >
                      ${renderPixelSvgIcon(g.iconType, g.accent, 16)}
                      <div style="text-align:left;flex:1;min-width:0;">
                        <div style="font-family:var(--font-mono);font-size:8px;font-weight:700;">${g.shortName}</div>
                        <div class="mono" style="font-size:7px;color:var(--text-muted);">${g.durationSec}S · ${g.elimRate}</div>
                      </div>
                      ${renderPixelIcon('plus', '#00B86B', 12)}
                    </button>
                  `
                  )
                  .join('')}
              </div>
            </div>
          `;
        } else if (step === 3) {
          const { totalPool, accounting, breakdown } = getPoolSnapshot();
          const funding = getEffectiveFunding();
          const customVal = validateCustomPcts(draft.customPcts);

          bodyHtml = `
            <div class="wizard-step-title">STEP 3 · ENTRY & PRIZE POOL</div>
            <div class="creator-sections">
              <div class="pixel-panel">
                <div class="section-label"><span>TOURNAMENT NAME</span></div>
                <input
                  type="text"
                  id="wizNameInput"
                  class="px-input"
                  data-testid="wiz-name-input"
                  maxlength="28"
                  value="${escapeHtml(draft.name)}"
                />
              </div>

              <div class="pixel-panel">
                <div class="section-label">
                  <span>ENTRY FEE (STARS)</span>
                  <span class="section-value" style="display:inline-flex;align-items:center;gap:3px;">
                    ${draft.entryFee === 0 ? 'FREE' : `${renderPixelIcon('star', '#FFB800', 10)} ${draft.entryFee}`}
                  </span>
                </div>
                <div class="entry-fee-row-6">
                  ${ENTRY_FEE_OPTIONS.map(
                    (fee) => `
                      <button
                        type="button"
                        class="chip-btn ${draft.entryFee === fee ? 'is-selected' : ''}"
                        data-entry-fee="${fee}"
                        data-testid="entry-fee-${fee}"
                        style="padding:4px 2px;font-size:9px;"
                      >
                        ${fee === 0 ? '0' : fee}
                      </button>
                    `
                  ).join('')}
                </div>
              </div>

              <div class="pixel-panel">
                <div class="section-label">
                  <span>EXPECTED PLAYERS (${tierCfg.minCap}–${tierCfg.maxCap})</span>
                  <span class="section-value" id="wizCapReadout">${draft.expectedPlayers}</span>
                </div>
                <input
                  type="range"
                  id="wizExpectedSlider"
                  class="number-slider"
                  style="width:100%;"
                  min="${tierCfg.minCap}"
                  max="${tierCfg.maxCap}"
                  value="${draft.expectedPlayers}"
                />
              </div>

              <div class="pixel-panel ${draft.hostFundingOn ? 'pixel-panel--gold' : ''}">
                <div class="section-label" style="align-items:center;">
                  <span style="display:inline-flex;align-items:center;gap:6px;">
                    ${renderPixelIcon('bag', '#FFB800', 14)}
                    <span>FUND PRIZE POOL YOURSELF</span>
                  </span>
                  <button
                    type="button"
                    class="chip-btn ${draft.hostFundingOn ? 'is-selected' : ''}"
                    id="btnToggleHostFund"
                    data-testid="toggle-host-fund-btn"
                    style="min-height:36px;padding:4px 8px;"
                  >
                    ${draft.hostFundingOn ? 'ON' : 'OFF'}
                  </button>
                </div>
                ${
                  draft.hostFundingOn
                    ? `
                  <div class="host-fund-row" style="margin-top:6px;">
                    ${HOST_FUNDING_OPTIONS.map(
                      (amt) => `
                        <button
                          type="button"
                          class="chip-btn ${draft.hostFundedStars === amt ? 'is-selected' : ''}"
                          data-fund-amt="${amt}"
                          data-testid="host-fund-${amt}"
                          style="padding:4px 2px;font-size:8px;"
                        >
                          +${amt}
                        </button>
                      `
                    ).join('')}
                  </div>
                  <div class="mono" style="font-size:8px;color:#00B86B;margin-top:6px;display:inline-flex;align-items:center;gap:4px;">
                    <span>Host funding: +${funding}</span>
                    ${renderPixelIcon('star', '#FFB800', 10)}
                  </div>
                `
                    : ''
                }
              </div>

              <div class="pool-banner-box" data-testid="projected-pool-box">
                <div>
                  <div class="mono" style="font-size:7px;color:var(--text-muted);">PROJECTED PRIZE POOL</div>
                  <div style="font-family:var(--font-display);font-size:11px;color:#00B86B;display:inline-flex;align-items:center;gap:4px;" id="wizEstPool">
                    ${renderPixelIcon('star', '#FFB800', 14)}
                    <span>${totalPool}</span>
                  </div>
                </div>
                <div class="mono" style="text-align:right;font-size:7px;color:#8F9BBF;">
                  <div>WINNERS 90%: <strong style="color:#FFB800;">${accounting.winnersTotal}</strong></div>
                  <div>TREASURY 10%: <strong>${accounting.treasury}</strong></div>
                </div>
              </div>

              <div class="pixel-panel">
                <div class="section-label">
                  <span>WINNER DISTRIBUTION</span>
                  <button
                    type="button"
                    class="px-btn px-btn--gold"
                    id="btnBestRatio"
                    data-testid="best-ratio-btn"
                    style="min-height:32px;padding:4px 8px;font-size:7px;"
                  >
                    ${renderPixelIcon('sparkle', '#0B0E14', 12)}
                    <span>BEST RATIO</span>
                  </button>
                </div>
                <div class="seg-split-row">
                  ${Object.values(PRIZE_SPLITS)
                    .map(
                      (sp) => `
                      <button
                        type="button"
                        class="chip-btn seg-split-btn ${draft.prizeSplit === sp.id ? 'is-selected' : ''}"
                        data-split-id="${sp.id}"
                        data-testid="split-${sp.id}"
                      >
                        ${sp.label}
                      </button>
                    `
                    )
                    .join('')}
                </div>

                ${
                  draft.prizeSplit === 'custom'
                    ? `
                  <div class="custom-pct-grid">
                    ${draft.customPcts
                      .map(
                        (pct, i) => `
                        <label class="custom-pct-cell">
                          <span>#${i + 1}</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            class="custom-pct-input"
                            data-custom-idx="${i}"
                            value="${pct}"
                          />
                        </label>
                      `
                      )
                      .join('')}
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
                    <div class="mono" style="font-size:8px;color:${customVal.valid ? '#00B86B' : '#FF2D7A'};">
                      SUM: ${customVal.sum}% ${customVal.valid ? '(OK)' : '(MUST BE 100%)'}
                    </div>
                    <div style="display:flex;gap:4px;">
                      <button type="button" class="seq-btn" id="btnRemoveRank" style="min-height:32px;" ${draft.customPcts.length <= 1 ? 'disabled' : ''}>-</button>
                      <button type="button" class="seq-btn" id="btnAddRank" style="min-height:32px;" ${draft.customPcts.length >= 10 ? 'disabled' : ''}>+</button>
                    </div>
                  </div>
                `
                    : ''
                }

                <div class="gift-preview-list" id="giftPreviewList" data-testid="gift-preview-list">
                  ${breakdown
                    .slice(0, 5)
                    .map(
                      (b) => `
                      <div class="gift-preview-row">
                        <span style="color:#FFFFFF;font-weight:700;">#${b.rank} (${b.sharePct}%)</span>
                        <span style="display:inline-flex;align-items:center;gap:4px;color:#FFB800;">
                          ${renderPixelIcon('gift', '#FFB800', 12)}
                          <span>${b.prize} -&gt; ${b.gifts.length ? b.gifts.join('+') : '0'} (${b.leftover} left)</span>
                        </span>
                      </div>
                    `
                    )
                    .join('')}
                  ${
                    breakdown.length > 5
                      ? `<div class="muted" style="font-size:7px;text-align:center;">+ ${breakdown.length - 5} MORE RANKS</div>`
                      : ''
                  }
                </div>
              </div>
            </div>
          `;
        } else if (step === 4) {
          const isPriv = draft.visibility === 'private';
          const showPass = isPriv && draft.requirePassword;
          const link = buildDisplayInviteLink(
            draft.previewId,
            showPass ? draft.password : null
          );
          bodyHtml = `
            <div class="wizard-step-title">STEP 4 · VISIBILITY & ACCESS</div>
            <div class="creator-sections">
              <div class="pixel-panel">
                <div class="section-label"><span>ROOM VISIBILITY</span></div>
                <div class="vis-list">
                  ${VISIBILITY_OPTIONS.map(
                    (v) => `
                      <button
                        type="button"
                        class="vis-btn ${draft.visibility === v.id ? 'is-selected' : ''}"
                        data-vis-id="${v.id}"
                        data-testid="vis-${v.id}"
                      >
                        <div style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:10px;">
                          ${v.id === 'private' ? renderPixelSvgIcon('lock', '#FFB800', 14) : ''}
                          <span>${v.label}</span>
                        </div>
                        <div class="mono" style="font-size:8px;color:var(--text-muted);">${v.desc}</div>
                      </button>
                    `
                  ).join('')}
                </div>
              </div>

              ${
                isPriv
                  ? `
                <div class="pixel-panel pixel-panel--gold">
                  <div class="section-label">
                    <span style="display:inline-flex;align-items:center;gap:6px;">${renderPixelIcon('lock', '#FFB800', 14)}<span>PASSWORD (4-8 CHARS)</span></span>
                  </div>
                  <div class="priv-finder-row">
                    <input
                      type="text"
                      id="wizPasswordInput"
                      class="px-input mono"
                      data-testid="wiz-password-input"
                      maxlength="8"
                      value="${escapeHtml(draft.password)}"
                      placeholder="4-8 CHARS"
                    />
                    <button type="button" class="px-btn px-btn--gold" id="btnGenPass" data-testid="gen-password-btn">
                      ${renderPixelIcon('dice', '#0B0E14', 14)}
                      <span>AUTO</span>
                    </button>
                    <button type="button" class="px-btn" id="btnCopyWizPass">
                      ${renderPixelIcon('copy', '#FFFFFF', 14)}
                    </button>
                  </div>
                </div>
              `
                  : ''
              }

              <div class="pixel-panel">
                <div class="section-label"><span>INVITE LINK PREVIEW</span></div>
                <div class="share-link-box mono" data-testid="wiz-invite-preview">${escapeHtml(link)}</div>
                <button type="button" class="px-btn px-btn--full" id="btnCopyWizLink" style="margin-top:8px;">
                  ${renderPixelIcon('link', '#FFFFFF', 14)}
                  <span>COPY SHARE LINK</span>
                </button>
              </div>
            </div>
          `;
        } else {
          const { totalPool, accounting, breakdown } = getPoolSnapshot();
          const funding = getEffectiveFunding();
          const hostFee = draft.isAdminOfficial ? 0 : tierCfg.hostFeeStars;
          const totalUpfront = hostFee + (draft.isAdminOfficial ? 0 : funding);
          const gameNames = draft.games
            .map((gid) => TOURNAMENT_GAMES[gid]?.shortName)
            .filter(Boolean)
            .join(' -> ');
          const shareLink = buildDisplayInviteLink(
            draft.previewId,
            draft.visibility === 'private' ? draft.password : null
          );

          bodyHtml = `
            <div class="wizard-step-title">STEP 5 · CONFIRM & PAY</div>
            <div class="pixel-panel pixel-panel--gold confirm-card" data-testid="wizard-confirm-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <span class="tier-badge" style="color:${tierCfg.badgeColor};border-color:${tierCfg.badgeColor};background:#0B0E14;font-size:8px;">
                  ${tierCfg.rangeLabel}
                </span>
                <div style="display:inline-flex;align-items:center;gap:4px;">
                  ${draft.isAdminOfficial ? renderAdminBadge() : ''}
                  <span class="mono" style="display:inline-flex;align-items:center;gap:4px;font-size:8px;color:var(--accent-gold);font-weight:700;">
                    ${draft.visibility.toUpperCase()} ${draft.visibility === 'private' ? renderPixelIcon('lock', '#FFB800', 12) : ''}
                  </span>
                </div>
              </div>
              <h3 style="margin:8px 0 4px;font-family:var(--font-display);font-size:10px;line-height:1.4;">${escapeHtml(draft.name)}</h3>
              <div class="mono" style="font-size:8px;color:var(--text-muted);margin-bottom:8px;">
                ${escapeHtml(gameNames)}
              </div>

              <div class="acct-grid">
                <div class="stat-cell">
                  <span class="stat-cell-label">TOTAL POOL</span>
                  <span class="stat-cell-val" style="color:#00B86B;font-size:10px;">${totalPool}</span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">TREASURY 10%</span>
                  <span class="stat-cell-val" style="font-size:10px;">${accounting.treasury}</span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">WINNERS 90%</span>
                  <span class="stat-cell-val" style="color:#FFB800;font-size:10px;">${accounting.winnersTotal}</span>
                </div>
              </div>

              <div class="stat-grid-2" style="margin-top:6px;">
                <div class="stat-cell">
                  <span class="stat-cell-label">HOSTING FEE</span>
                  <span class="stat-cell-val" style="color:#FFB800;font-size:9px;">
                    ${hostFee === 0 ? 'FREE' : `${hostFee} STARS`}
                  </span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">HOST FUNDING</span>
                  <span class="stat-cell-val" style="color:#00B86B;font-size:9px;">
                    +${funding} STARS
                  </span>
                </div>
              </div>

              <div class="gift-preview-list">
                ${breakdown
                  .slice(0, 3)
                  .map(
                    (b) => `
                    <div class="gift-preview-row">
                      <span>#${b.rank}</span>
                      <span style="color:#FFB800;display:inline-flex;align-items:center;gap:3px;">
                        ${renderPixelIcon('gift', '#FFB800', 10)}
                        <span>${b.prize} (${b.gifts.length ? b.gifts.join('+') : '0'}, ${b.leftover}L)</span>
                      </span>
                    </div>
                  `
                  )
                  .join('')}
              </div>

              ${
                draft.visibility === 'private'
                  ? `<div class="mono" style="margin-top:8px;font-size:8px;color:#FFB800;font-weight:700;">
                       PASSWORD: ${escapeHtml(draft.password)}
                     </div>`
                  : ''
              }
              <div class="mono" style="margin-top:4px;font-size:7px;color:var(--text-muted);word-break:break-all;">
                ${escapeHtml(shareLink)}
              </div>

              <div class="mono" style="margin-top:8px;font-size:9px;color:#FF2D7A;font-weight:700;display:inline-flex;align-items:center;gap:4px;">
                <span>DUE NOW:</span>
                ${totalUpfront === 0 ? 'FREE (0 STARS)' : `${renderPixelIcon('star', '#FFB800', 12)}<span>${totalUpfront} STARS</span>`}
              </div>
            </div>

            <div class="confirm-actions">
              <button type="button" class="px-btn" id="btnSaveTemplate" data-testid="save-template-btn">
                ${renderPixelIcon('save', '#FFFFFF', 14)}
                <span>TEMPLATE</span>
              </button>
              <button type="button" class="px-btn px-btn--green" id="btnLaunchTourney" data-testid="create-open-lobby-btn">
                ${renderPixelIcon(totalUpfront > 0 ? 'star' : 'rocket', '#FFFFFF', 14)}
                <span>${totalUpfront > 0 ? 'PAY & CREATE' : 'CREATE'}</span>
              </button>
            </div>
          `;
        }

        container.innerHTML = `
          <div class="topbar">
            <button type="button" class="px-btn topbar-back" id="btnWizBack" data-testid="wiz-back-btn">
              ${renderPixelIcon('back', '#FFFFFF', 14)}
              <span>${step === 1 ? 'HUB' : 'BACK'}</span>
            </button>
            <h2 class="topbar-title">HOST ${step}/5</h2>
            ${renderCurrencyHeader(isAdmin, clickBal)}
          </div>

          <div class="wiz-progress" aria-label="Wizard progress">
            ${[1, 2, 3, 4, 5]
              .map(
                (n) =>
                  `<div class="wiz-pip ${n < step ? 'is-done' : n === step ? 'is-current' : ''}"></div>`
              )
              .join('')}
          </div>

          <div class="wiz-body">${bodyHtml}</div>

          ${
            step < 5
              ? `
            <div class="wiz-footer">
              <button type="button" class="px-btn px-btn--green px-btn--full" id="btnWizNext" data-testid="wiz-next-btn">
                NEXT STEP -&gt;
              </button>
            </div>
          `
              : ''
          }
        `;

        container.querySelector('#btnWizBack').onclick = () => {
          if (step > 1) {
            step -= 1;
            renderStep();
          } else {
            nav.go('tournaments');
          }
        };

        const nextBtn = container.querySelector('#btnWizNext');
        if (nextBtn) {
          nextBtn.onclick = () => {
            if (step === 2 && draft.games.length < 2) {
              showToast('SELECT AT LEAST 2 GAMES', 'error');
              return;
            }
            if (step === 3 && draft.prizeSplit === 'custom') {
              const v = validateCustomPcts(draft.customPcts);
              if (!v.valid) {
                showToast(`CUSTOM % SUM IS ${v.sum} (MUST BE 100)`, 'error');
                return;
              }
            }
            if (
              step === 4 &&
              draft.visibility === 'private' &&
              !isValidPasswordFormat(draft.password)
            ) {
              showToast('PASSWORD MUST BE 4-8 CHARS', 'error');
              return;
            }
            step += 1;
            renderStep();
          };
        }

        if (step === 1) {
          container.querySelectorAll('.tier-card').forEach((card) => {
            card.onclick = () => {
              draft.tier = card.dataset.tierId;
              const cfg = getTierConfig(draft.tier);
              draft.maxPlayers = clampTierMaxPlayers(draft.tier, cfg.defaultMaxPlayers);
              draft.expectedPlayers = draft.maxPlayers;
              draft.games = cfg.allowedGameIds.slice(0, 2);
              TelegramBridge.haptic('light');
              renderStep();
            };
          });
          const adminToggle = container.querySelector('#btnToggleAdminCup');
          if (adminToggle) {
            adminToggle.onclick = () => {
              draft.isAdminOfficial = !draft.isAdminOfficial;
              renderStep();
            };
          }
          container.querySelectorAll('.tpl-btn').forEach((btn) => {
            btn.onclick = () => {
              const tpl = templates[Number(btn.dataset.tplIdx)];
              if (!tpl) return;
              draft.name = tpl.name;
              draft.tier = TOURNAMENT_TIERS[tpl.tier] ? tpl.tier : 'T2_10';
              draft.games = [...tpl.games];
              draft.entryFee = ENTRY_FEE_OPTIONS.includes(tpl.entryFee) ? tpl.entryFee : 10;
              draft.hostFundedStars = tpl.hostFundedStars || 0;
              draft.hostFundingOn = draft.hostFundedStars > 0;
              draft.prizeSplit = tpl.prizeSplit || 'top3';
              draft.customPcts = Array.isArray(tpl.customPcts) ? [...tpl.customPcts] : [50, 30, 20];
              draft.maxPlayers = clampTierMaxPlayers(draft.tier, tpl.maxPlayers);
              draft.expectedPlayers = clampTierMaxPlayers(draft.tier, tpl.expectedPlayers || draft.maxPlayers);
              draft.visibility = tpl.visibility === 'private' ? 'private' : 'public';
              showToast(`LOADED "${tpl.name}"`, 'gold');
              renderStep();
            };
          });
        } else if (step === 2) {
          container.querySelectorAll('[data-add-game]').forEach((btn) => {
            btn.onclick = () => {
              if (draft.games.length >= 6) return;
              draft.games.push(btn.dataset.addGame);
              renderStep();
            };
          });
          container.querySelectorAll('[data-move-up]').forEach((btn) => {
            btn.onclick = () => {
              const i = Number(btn.dataset.moveUp);
              if (i <= 0) return;
              [draft.games[i - 1], draft.games[i]] = [draft.games[i], draft.games[i - 1]];
              renderStep();
            };
          });
          container.querySelectorAll('[data-move-down]').forEach((btn) => {
            btn.onclick = () => {
              const i = Number(btn.dataset.moveDown);
              if (i >= draft.games.length - 1) return;
              [draft.games[i], draft.games[i + 1]] = [draft.games[i + 1], draft.games[i]];
              renderStep();
            };
          });
          container.querySelectorAll('[data-remove-idx]').forEach((btn) => {
            btn.onclick = () => {
              if (draft.games.length <= 2) return;
              draft.games.splice(Number(btn.dataset.removeIdx), 1);
              renderStep();
            };
          });
          container.querySelectorAll('.game-seq-item').forEach((item) => {
            item.ondragstart = () => {
              dragSourceIndex = Number(item.dataset.seqIdx);
              item.classList.add('is-dragging');
            };
            item.ondragend = () => {
              item.classList.remove('is-dragging');
              dragSourceIndex = null;
            };
            item.ondragover = (e) => e.preventDefault();
            item.ondrop = (e) => {
              e.preventDefault();
              const targetIdx = Number(item.dataset.seqIdx);
              if (dragSourceIndex === null || dragSourceIndex === targetIdx) return;
              const [moved] = draft.games.splice(dragSourceIndex, 1);
              draft.games.splice(targetIdx, 0, moved);
              dragSourceIndex = null;
              renderStep();
            };
          });
        } else if (step === 3) {
          const nameInput = container.querySelector('#wizNameInput');
          if (nameInput) nameInput.oninput = (e) => { draft.name = e.target.value; };

          container.querySelectorAll('[data-entry-fee]').forEach((btn) => {
            btn.onclick = () => {
              draft.entryFee = Number(btn.dataset.entryFee);
              renderStep();
            };
          });

          const expSlider = container.querySelector('#wizExpectedSlider');
          if (expSlider) {
            expSlider.oninput = (e) => {
              draft.expectedPlayers = clampTierMaxPlayers(draft.tier, e.target.value);
              draft.maxPlayers = Math.max(draft.maxPlayers, draft.expectedPlayers);
              const capEl = container.querySelector('#wizCapReadout');
              if (capEl) capEl.textContent = String(draft.expectedPlayers);
              const poolEl = container.querySelector('#wizEstPool span');
              if (poolEl) {
                const { totalPool } = getPoolSnapshot();
                poolEl.textContent = String(totalPool);
              }
            };
            expSlider.onchange = () => renderStep();
          }

          const toggleFund = container.querySelector('#btnToggleHostFund');
          if (toggleFund) {
            toggleFund.onclick = () => {
              draft.hostFundingOn = !draft.hostFundingOn;
              if (draft.hostFundingOn && draft.hostFundedStars === 0) {
                draft.hostFundedStars = 50;
              }
              renderStep();
            };
          }

          container.querySelectorAll('[data-fund-amt]').forEach((btn) => {
            btn.onclick = () => {
              draft.hostFundedStars = Number(btn.dataset.fundAmt);
              renderStep();
            };
          });

          container.querySelectorAll('[data-split-id]').forEach((btn) => {
            btn.onclick = () => {
              const sid = btn.dataset.splitId;
              draft.prizeSplit = sid;
              if (sid === 'custom' && (!draft.customPcts || draft.customPcts.length === 0)) {
                draft.customPcts = [50, 30, 20];
              }
              renderStep();
            };
          });

          const bestRatioBtn = container.querySelector('#btnBestRatio');
          if (bestRatioBtn) {
            bestRatioBtn.onclick = () => {
              const { accounting } = getPoolSnapshot();
              const rankCount = getActiveRankCount();
              const opt = computeBestRatioSplit(accounting.winnersTotal, rankCount);
              draft.prizeSplit = 'custom';
              draft.customPcts = opt.pcts;
              TelegramBridge.haptic('success');
              showToast(`BEST RATIO APPLIED (${opt.totalLeftover} LEFT)`, 'gold');
              renderStep();
            };
          }

          container.querySelectorAll('[data-custom-idx]').forEach((inp) => {
            inp.onchange = (e) => {
              const idx = Number(inp.dataset.customIdx);
              draft.customPcts[idx] = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
              renderStep();
            };
          });

          const addRank = container.querySelector('#btnAddRank');
          if (addRank) {
            addRank.onclick = () => {
              if (draft.customPcts.length < 10) {
                draft.customPcts.push(0);
                renderStep();
              }
            };
          }
          const remRank = container.querySelector('#btnRemoveRank');
          if (remRank) {
            remRank.onclick = () => {
              if (draft.customPcts.length > 1) {
                draft.customPcts.pop();
                renderStep();
              }
            };
          }
        } else if (step === 4) {
          container.querySelectorAll('[data-vis-id]').forEach((btn) => {
            btn.onclick = () => {
              draft.visibility = btn.dataset.visId;
              renderStep();
            };
          });
          const passInput = container.querySelector('#wizPasswordInput');
          if (passInput) {
            passInput.oninput = (e) => {
              draft.password = sanitizePasswordInput(e.target.value);
              e.target.value = draft.password;
            };
          }
          const genBtn = container.querySelector('#btnGenPass');
          if (genBtn) {
            genBtn.onclick = () => {
              draft.password = generatePasswordCode(6);
              renderStep();
            };
          }
          const copyPassBtn = container.querySelector('#btnCopyWizPass');
          if (copyPassBtn) {
            copyPassBtn.onclick = async () => {
              await copyToClipboard(draft.password);
              showToast(`CODE ${draft.password} COPIED`, 'gold');
            };
          }
          const copyLinkBtn = container.querySelector('#btnCopyWizLink');
          if (copyLinkBtn) {
            copyLinkBtn.onclick = async () => {
              await copyToClipboard(
                `https://${buildDisplayInviteLink(draft.previewId, draft.visibility === 'private' ? draft.password : null)}`
              );
              showToast('INVITE LINK COPIED', 'success');
            };
          }
        } else if (step === 5) {
          container.querySelector('#btnSaveTemplate').onclick = () => {
            TournamentManager.saveTemplate({
              ...draft,
              hostFundedStars: getEffectiveFunding(),
            });
            TelegramBridge.haptic('success');
            showToast('TEMPLATE SAVED', 'gold');
          };

          container.querySelector('#btnLaunchTourney').onclick = async () => {
            const funding = getEffectiveFunding();
            const hostFee = draft.isAdminOfficial ? 0 : tierCfg.hostFeeStars;

            // 1) Hosting fee invoice (skipped if FREE tier or admin official)
            if (hostFee > 0) {
              const hostInv = createHostingInvoiceLink(hostFee, draft.previewId);
              const payHost = await openStarsInvoiceModal({
                label: 'Tournament Hosting Fee',
                amountStars: hostFee,
                description: `${tierCfg.rangeLabel} · ${draft.name}`,
                invoiceUrl: hostInv.invoiceUrl,
                type: 'hosting',
                targetId: draft.previewId,
              });
              if (!payHost.ok) {
                TelegramBridge.haptic('warning');
                showToast('PAYMENT CANCELLED', 'error');
                return;
              }
            }

            // 2) Host-funded pool invoice (separate XTR invoice)
            if (!draft.isAdminOfficial && funding > 0) {
              const fundInv = createHostFundingInvoiceLink(funding, draft.previewId);
              const payFund = await openStarsInvoiceModal({
                label: 'Host Prize Pool Funding',
                amountStars: funding,
                description: `Adds +${funding} Stars to prize pool`,
                invoiceUrl: fundInv.invoiceUrl,
                type: 'funding',
                targetId: draft.previewId,
              });
              if (!payFund.ok) {
                TelegramBridge.haptic('warning');
                showToast('PAYMENT CANCELLED', 'error');
                return;
              }
              showToast('POOL FUNDED', 'gold');
            }

            const res = TournamentManager.createTournament({
              ...draft,
              hostFundedStars: funding,
            });
            if (!res.ok) {
              if (res.reason === 'insufficient_stars') {
                showToast(`NEED ${res.needed} MORE STARS`, 'error');
              } else if (res.reason === 'invalid_custom_pcts') {
                showToast(`CUSTOM % MUST SUM TO 100`, 'error');
              } else {
                showToast('CHECK TOURNAMENT DETAILS', 'error');
              }
              return;
            }
            TelegramBridge.haptic('success');
            showToast('TOURNAMENT CREATED', 'success');
            nav.go('tournament-lobby', { tournamentId: res.tournament.id });
          };
        }
      };

      renderStep();
    },
  };
}
