/**
 * CreateTournamentScreen.js — 5-Step Tournament Hosting Wizard:
 *   Step 1: Tier (MICRO / SMALL / MEDIUM / MEGA) + Templates loader
 *   Step 2: Games (pick 2–6 from tier pool, drag/button reorder, icons, duration & elim rate)
 *   Step 3: Entry Fee (5/10/15/20/50) & Prize Split (Top1 90% / Top3 50-30-20 / Top10 Linear)
 *   Step 4: Visibility (Public / Private / Group-only), Password toggle & generator, Share link
 *   Step 5: Confirm preview card, [SAVE AS TEMPLATE], [CREATE & OPEN LOBBY]
 */

import {
  ENTRY_FEE_OPTIONS,
  PRIZE_SPLITS,
  TIER_ORDER,
  TOURNAMENT_GAMES,
  TOURNAMENT_TIERS,
  VISIBILITY_OPTIONS,
} from '../config/tournamentConstants.js';
import { Economy } from '../state/Economy.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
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
  computeTournamentPool,
  getAllowedGamesForTier,
  getTierConfig,
} from '../tournament/TournamentTiers.js';
import { copyToClipboard } from '../ui/ShareSheet.js';
import { showToast } from '../ui/Toast.js';
import { escapeHtml, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function CreateTournamentScreen(container, nav, params = {}) {
  let step = 1;
  const prefill = params.prefill || {};
  const initialTier = prefill.tier && TOURNAMENT_TIERS[prefill.tier] ? prefill.tier : 'MICRO';
  const tierCfgInit = getTierConfig(initialTier);

  const draft = {
    previewId: generateTournamentId(),
    name: prefill.name || 'Pixel Survival Cup',
    tier: initialTier,
    games: Array.isArray(prefill.games) && prefill.games.length >= 2
      ? [...prefill.games]
      : tierCfgInit.allowedGameIds.slice(0, 2),
    entryFee: prefill.entryFee || 10,
    prizeSplit: prefill.prizeSplit || 'top3',
    maxPlayers: clampTierMaxPlayers(initialTier, prefill.maxPlayers || tierCfgInit.defaultMaxPlayers),
    visibility: prefill.visibility || 'public',
    requirePassword: Boolean(prefill.requirePassword ?? true),
    password: prefill.password || generatePasswordCode(6),
  };

  let dragSourceIndex = null;

  return {
    mount() {
      const renderStep = () => {
        const tierCfg = getTierConfig(draft.tier);
        const balance = Economy.getBalance();
        const templates = TournamentManager.getTemplates();
        const allowedGames = getAllowedGamesForTier(draft.tier);

        // Ensure draft games match allowed pool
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
                ? `<div class="px-card" style="margin-bottom:10px;">
                     <div class="section-label" style="margin-bottom:6px;">
                       <span>SAVED TEMPLATES</span>
                     </div>
                     <div class="tpl-row">
                       ${templates
                         .map(
                           (tpl, idx) => `
                           <button type="button" class="chip-btn tpl-btn" data-tpl-idx="${idx}">
                             ${escapeHtml(tpl.name)} (${tpl.tier})
                           </button>`
                         )
                         .join('')}
                     </div>
                   </div>`
                : ''
            }
            <div class="wizard-step-title">STEP 1 · SELECT TOURNAMENT TIER</div>
            <div class="tier-grid">
              ${TIER_ORDER.map((tid) => {
                const t = TOURNAMENT_TIERS[tid];
                const selected = draft.tier === tid;
                const poolNames = t.allowedGameIds
                  .map((gid) => TOURNAMENT_GAMES[gid]?.shortName)
                  .filter(Boolean)
                  .join(' · ');
                return `
                  <button
                    type="button"
                    class="tier-card ${selected ? 'is-selected' : ''}"
                    data-tier-id="${tid}"
                    data-testid="tier-card-${tid}"
                    style="--tier-color:${t.badgeColor};"
                  >
                    <div class="tier-card-head">
                      <span class="tier-badge" style="color:${t.badgeColor};border-color:${t.badgeColor};background:${t.badgeBg};">
                        ${t.name}
                      </span>
                      <span class="mono" style="font-size:12px;font-weight:800;color:${t.hostFee > 0 ? '#FFB800' : '#00B86B'};">
                        ${t.hostFee === 0 ? 'FREE HOST' : `HOST ${t.hostFee} $CLICK`}
                      </span>
                    </div>
                    <div style="font-size:14px;font-weight:900;">${t.minCap}–${t.maxCap} PLAYERS</div>
                    <div class="mono" style="font-size:11px;color:var(--text-muted);">${t.subtitle}</div>
                    <div class="mono" style="font-size:10px;color:#C5D0EA;">Pool: ${poolNames}</div>
                  </button>
                `;
              }).join('')}
            </div>
          `;
        } else if (step === 2) {
          bodyHtml = `
            <div class="wizard-step-title">STEP 2 · PICK & ORDER 2–6 GAMES</div>
            <div class="px-card" style="margin-bottom:10px;">
              <div class="section-label">
                <span>SELECTED SEQUENCE (${draft.games.length}/6)</span>
                <span class="section-value">DRAG OR ▲▼ REORDER</span>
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
                        <span class="mono" style="font-size:12px;font-weight:900;color:#FFB800;">#${idx + 1}</span>
                        ${renderPixelSvgIcon(g.iconType, g.accent, 18)}
                        <div style="flex:1;min-width:0;">
                          <div style="font-size:12px;font-weight:800;">${g.name}</div>
                          <div class="mono" style="font-size:10px;color:var(--text-muted);">
                            ${g.durationSec}s · Elim ${g.elimRate}
                          </div>
                        </div>
                        <div class="seq-controls">
                          <button type="button" class="seq-btn" data-move-up="${idx}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>▲</button>
                          <button type="button" class="seq-btn" data-move-down="${idx}" aria-label="Move down" ${idx === draft.games.length - 1 ? 'disabled' : ''}>▼</button>
                          <button type="button" class="seq-btn seq-btn--del" data-remove-idx="${idx}" aria-label="Remove game" ${draft.games.length <= 2 ? 'disabled' : ''}>✕</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="px-card">
              <div class="section-label">
                <span>TIER POOL (${draft.tier})</span>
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
                      ${renderPixelSvgIcon(g.iconType, g.accent, 18)}
                      <div style="text-align:left;flex:1;min-width:0;">
                        <div style="font-size:12px;font-weight:800;">${g.shortName}</div>
                        <div class="mono" style="font-size:10px;color:var(--text-muted);">${g.durationSec}s · ${g.elimRate}</div>
                      </div>
                      <span class="mono" style="color:var(--accent-green);font-weight:900;">+</span>
                    </button>
                  `
                  )
                  .join('')}
              </div>
            </div>
          `;
        } else if (step === 3) {
          const estPool = computeTournamentPool(draft.entryFee, draft.maxPlayers, tierCfg.hostFee);
          bodyHtml = `
            <div class="wizard-step-title">STEP 3 · ENTRY & PRIZE POOL</div>
            <div class="creator-sections">
              <div class="px-card">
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

              <div class="px-card">
                <div class="section-label">
                  <span>ENTRY FEE ($CLICK)</span>
                  <span class="section-value">${draft.entryFee} $CLICK</span>
                </div>
                <div class="entry-fee-row">
                  ${ENTRY_FEE_OPTIONS.map(
                    (fee) => `
                      <button
                        type="button"
                        class="chip-btn ${draft.entryFee === fee ? 'is-selected' : ''}"
                        data-entry-fee="${fee}"
                        data-testid="entry-fee-${fee}"
                      >
                        ${fee}
                      </button>
                    `
                  ).join('')}
                </div>
              </div>

              <div class="px-card">
                <div class="section-label"><span>PRIZE SPLIT</span></div>
                <div class="split-list">
                  ${Object.values(PRIZE_SPLITS)
                    .map(
                      (sp) => `
                      <button
                        type="button"
                        class="chip-btn ${draft.prizeSplit === sp.id ? 'is-selected' : ''}"
                        data-split-id="${sp.id}"
                        data-testid="split-${sp.id}"
                        style="text-align:left;padding:8px 10px;"
                      >
                        ${sp.label}
                      </button>
                    `
                    )
                    .join('')}
                </div>
              </div>

              <div class="px-card">
                <div class="section-label">
                  <span>MAX PLAYERS (${tierCfg.minCap}–${tierCfg.maxCap})</span>
                  <span class="section-value" id="wizCapReadout">${draft.maxPlayers}</span>
                </div>
                <input
                  type="range"
                  id="wizMaxSlider"
                  class="number-slider"
                  style="width:100%;"
                  min="${tierCfg.minCap}"
                  max="${tierCfg.maxCap}"
                  value="${draft.maxPlayers}"
                />
                <div class="mono" style="display:flex;justify-content:space-between;font-size:11px;margin-top:6px;">
                  <span>HOSTING FEE: <strong style="color:#FFB800;">${tierCfg.hostFee} $CLICK</strong></span>
                  <span>MAX EST POOL: <strong style="color:#00B86B;" id="wizEstPool">${estPool} $CLICK</strong></span>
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
              <div class="px-card">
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
                        <div style="display:flex;align-items:center;gap:8px;font-weight:900;font-size:13px;">
                          ${v.id === 'private' ? renderPixelSvgIcon('lock', '#FFB800', 15) : ''}
                          <span>${v.label}</span>
                        </div>
                        <div class="mono" style="font-size:10px;color:var(--text-muted);">${v.desc}</div>
                      </button>
                    `
                  ).join('')}
                </div>
              </div>

              ${
                isPriv
                  ? `
                <div class="px-card px-card--gold">
                  <div class="section-label">
                    <span>🔒 REQUIRE PASSWORD</span>
                    <button
                      type="button"
                      class="chip-btn ${draft.requirePassword ? 'is-selected' : ''}"
                      id="btnToggleReqPass"
                      data-testid="toggle-password-btn"
                      style="min-height:44px;"
                    >
                      ${draft.requirePassword ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  ${
                    draft.requirePassword
                      ? `
                    <div class="priv-finder-row">
                      <input
                        type="text"
                        id="wizPasswordInput"
                        class="px-input mono"
                        data-testid="wiz-password-input"
                        maxlength="8"
                        value="${escapeHtml(draft.password)}"
                        placeholder="4–8 CHARS"
                      />
                      <button type="button" class="px-btn px-btn--gold" id="btnGenPass" data-testid="gen-password-btn">
                        🎲 AUTO
                      </button>
                      <button type="button" class="px-btn" id="btnCopyWizPass">
                        COPY
                      </button>
                    </div>
                  `
                      : ''
                  }
                </div>
              `
                  : ''
              }

              <div class="px-card">
                <div class="section-label"><span>INVITE LINK PREVIEW</span></div>
                <div class="share-link-box mono" data-testid="wiz-invite-preview">${escapeHtml(link)}</div>
                <button type="button" class="px-btn px-btn--full" id="btnCopyWizLink" style="margin-top:8px;">
                  🔗 COPY SHARE LINK
                </button>
              </div>
            </div>
          `;
        } else {
          const estPool = computeTournamentPool(draft.entryFee, draft.maxPlayers, tierCfg.hostFee);
          const gameNames = draft.games
            .map((gid) => TOURNAMENT_GAMES[gid]?.shortName)
            .filter(Boolean)
            .join(' → ');
          bodyHtml = `
            <div class="wizard-step-title">STEP 5 · CONFIRM & LAUNCH</div>
            <div class="px-card px-card--gold confirm-card" data-testid="wizard-confirm-card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="tier-badge" style="color:${tierCfg.badgeColor};border-color:${tierCfg.badgeColor};background:${tierCfg.badgeBg};">
                  ${tierCfg.name}
                </span>
                <span class="mono" style="font-size:11px;color:var(--accent-gold);font-weight:800;">
                  ${draft.visibility.toUpperCase()} ${draft.visibility === 'private' && draft.requirePassword ? '🔒' : ''}
                </span>
              </div>
              <h3 style="margin:6px 0 4px;font-size:18px;font-weight:900;">${escapeHtml(draft.name)}</h3>
              <div class="mono" style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">
                ${escapeHtml(gameNames)}
              </div>

              <div class="stat-grid-2">
                <div class="stat-cell">
                  <span class="stat-cell-label">ENTRY / MAX</span>
                  <span class="stat-cell-val">${draft.entryFee} / ${draft.maxPlayers}p</span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">POOL EST.</span>
                  <span class="stat-cell-val" style="color:#00B86B;">${estPool} $CLICK</span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">SPLIT</span>
                  <span class="stat-cell-val" style="font-size:12px;">${PRIZE_SPLITS[draft.prizeSplit].label}</span>
                </div>
                <div class="stat-cell">
                  <span class="stat-cell-label">COUNTDOWN</span>
                  <span class="stat-cell-val">${tierCfg.countdownSec}s AUTO</span>
                </div>
              </div>

              ${
                draft.visibility === 'private' && draft.requirePassword
                  ? `<div class="mono" style="margin-top:8px;font-size:12px;color:#FFB800;font-weight:800;">
                       PASSWORD: ${escapeHtml(draft.password)}
                     </div>`
                  : ''
              }

              <div class="mono" style="margin-top:8px;font-size:12px;color:var(--accent-pink);font-weight:800;">
                HOSTING FEE DUE NOW: ${tierCfg.hostFee} $CLICK
              </div>
            </div>

            <div class="confirm-actions">
              <button type="button" class="px-btn" id="btnSaveTemplate" data-testid="save-template-btn">
                💾 SAVE AS TEMPLATE
              </button>
              <button type="button" class="px-btn px-btn--green" id="btnLaunchTourney" data-testid="create-open-lobby-btn">
                🚀 CREATE & OPEN LOBBY
              </button>
            </div>
          `;
        }

        container.innerHTML = `
          <div class="topbar">
            <button type="button" class="px-btn topbar-back" id="btnWizBack" data-testid="wiz-back-btn">
              ← ${step === 1 ? 'HUB' : 'BACK'}
            </button>
            <h2 class="topbar-title">HOST · STEP ${step}/5</h2>
            <div class="balance-badge">🪙 ${balance}</div>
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
                NEXT STEP →
              </button>
            </div>
          `
              : ''
          }
        `;

        // Bind global wizard nav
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
              showToast('Select at least 2 games', 'error');
              return;
            }
            if (
              step === 4 &&
              draft.visibility === 'private' &&
              draft.requirePassword &&
              !isValidPasswordFormat(draft.password)
            ) {
              showToast('Password must be 4–8 alphanumeric chars', 'error');
              return;
            }
            step += 1;
            renderStep();
          };
        }

        // Bind step-specific handlers
        if (step === 1) {
          container.querySelectorAll('.tier-card').forEach((card) => {
            card.onclick = () => {
              draft.tier = card.dataset.tierId;
              const cfg = getTierConfig(draft.tier);
              draft.maxPlayers = clampTierMaxPlayers(draft.tier, cfg.defaultMaxPlayers);
              draft.games = cfg.allowedGameIds.slice(0, 2);
              TelegramBridge.haptic('light');
              renderStep();
            };
          });
          container.querySelectorAll('.tpl-btn').forEach((btn) => {
            btn.onclick = () => {
              const tpl = templates[Number(btn.dataset.tplIdx)];
              if (!tpl) return;
              draft.name = tpl.name;
              draft.tier = tpl.tier;
              draft.games = [...tpl.games];
              draft.entryFee = tpl.entryFee;
              draft.prizeSplit = tpl.prizeSplit;
              draft.maxPlayers = tpl.maxPlayers;
              draft.visibility = tpl.visibility;
              draft.requirePassword = tpl.requirePassword;
              showToast(`Loaded template "${tpl.name}"`, 'gold');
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
          if (nameInput) {
            nameInput.oninput = (e) => {
              draft.name = e.target.value;
            };
          }
          container.querySelectorAll('[data-entry-fee]').forEach((btn) => {
            btn.onclick = () => {
              draft.entryFee = Number(btn.dataset.entryFee);
              renderStep();
            };
          });
          container.querySelectorAll('[data-split-id]').forEach((btn) => {
            btn.onclick = () => {
              draft.prizeSplit = btn.dataset.splitId;
              renderStep();
            };
          });
          const slider = container.querySelector('#wizMaxSlider');
          const capEl = container.querySelector('#wizCapReadout');
          const poolEl = container.querySelector('#wizEstPool');
          if (slider) {
            slider.oninput = (e) => {
              draft.maxPlayers = clampTierMaxPlayers(draft.tier, e.target.value);
              if (capEl) capEl.textContent = String(draft.maxPlayers);
              if (poolEl) {
                poolEl.textContent = `${computeTournamentPool(draft.entryFee, draft.maxPlayers, tierCfg.hostFee)} $CLICK`;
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
          const togglePass = container.querySelector('#btnToggleReqPass');
          if (togglePass) {
            togglePass.onclick = () => {
              draft.requirePassword = !draft.requirePassword;
              if (draft.requirePassword && !isValidPasswordFormat(draft.password)) {
                draft.password = generatePasswordCode(6);
              }
              renderStep();
            };
          }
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
              showToast(`Code ${draft.password} copied!`, 'gold');
            };
          }
          const copyLinkBtn = container.querySelector('#btnCopyWizLink');
          if (copyLinkBtn) {
            copyLinkBtn.onclick = async () => {
              const showPass = draft.visibility === 'private' && draft.requirePassword;
              await copyToClipboard(
                `https://${buildDisplayInviteLink(draft.previewId, showPass ? draft.password : null)}`
              );
              showToast('Invite link copied!', 'success');
            };
          }
        } else if (step === 5) {
          container.querySelector('#btnSaveTemplate').onclick = () => {
            TournamentManager.saveTemplate(draft);
            TelegramBridge.haptic('success');
            showToast(`Saved "${draft.name}" template!`, 'gold');
          };

          container.querySelector('#btnLaunchTourney').onclick = () => {
            const res = TournamentManager.createTournament(draft);
            if (!res.ok) {
              if (res.reason === 'insufficient_host_fee') {
                showToast(`Need ${res.hostFee} $CLICK host fee!`, 'error');
              } else {
                showToast('Check tournament details and password', 'error');
              }
              return;
            }
            TelegramBridge.haptic('success');
            showToast(`Created ${res.tournament.name}!`, 'success');
            nav.go('tournament-lobby', { tournamentId: res.tournament.id });
          };
        }
      };

      renderStep();
    },
  };
}
