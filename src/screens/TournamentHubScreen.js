/**
 * TournamentHubScreen.js — Competitive Tournament Hub using Telegram Stars (XTR).
 * Shows PUBLIC | MINE | PRIVATE tabs, ADMIN badge rooms, private code joiner,
 * and pinned [ + CREATE TOURNAMENT ] CTA.
 */

import { Economy } from '../state/Economy.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { parseTournamentDeepLink } from '../tournament/TournamentCode.js';
import { TournamentManager } from '../tournament/TournamentManager.js';
import { TournamentStore } from '../tournament/TournamentStore.js';
import { openPasswordModal } from '../ui/PasswordModal.js';
import { renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { showToast } from '../ui/Toast.js';
import { createTournamentCard, renderPixelSvgIcon } from '../ui/TournamentCard.js';

export function TournamentHubScreen(container, nav, params = {}) {
  let activeTab = params.tab || 'public';

  return {
    mount() {
      const openTournament = (t) => {
        if (!t) return;
        if (t.status === 'ENDED' && t.results) {
          nav.go('tournament-result', { results: t.results, tournament: t });
          return;
        }
        if (t.status === 'ENDED' && t.cancelled) {
          showToast('CANCELLED & REFUNDED', 'info');
          return;
        }

        if (TournamentManager.needsPasswordToOpen(t)) {
          openPasswordModal(t, {
            onSuccess: (code) => {
              const res = TournamentManager.joinTournament(t.id, code);
              if (res.ok) {
                showToast(`JOINED ${t.name.toUpperCase()}`, 'success');
                nav.go('tournament-lobby', { tournamentId: t.id });
              } else if (res.reason === 'insufficient_entry') {
                showToast(`NEED ${t.entryFee} STARS TO JOIN`, 'error');
              } else {
                showToast('INVALID PASSWORD', 'error');
              }
            },
          });
          return;
        }

        nav.go('tournament-lobby', { tournamentId: t.id });
      };

      const renderList = () => {
        const listEl = container.querySelector('#hubList');
        const privFinder = container.querySelector('#hubPrivateFinder');
        if (!listEl) return;

        listEl.innerHTML = '';
        if (privFinder) {
          privFinder.hidden = activeTab !== 'private';
        }

        let items = [];
        if (activeTab === 'public') {
          items = TournamentManager.getPublicTournaments();
        } else if (activeTab === 'mine') {
          items = TournamentManager.getMyTournaments();
        } else {
          items = TournamentManager.getPrivateTournaments();
        }

        if (items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'px-card tourney-empty mono';
          empty.innerHTML =
            activeTab === 'private'
              ? 'NO PRIVATE ROOMS YET · ENTER A ROOM ID ABOVE OR HOST ONE'
              : activeTab === 'mine'
              ? 'NO TOURNAMENTS JOINED OR HOSTED YET'
              : 'NO PUBLIC TOURNAMENTS RIGHT NOW';
          listEl.appendChild(empty);
          return;
        }

        for (const t of items) {
          listEl.appendChild(
            createTournamentCard(t, openTournament, {
              showStatus: true,
            })
          );
        }
      };

      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnHubBack" data-testid="hub-back-btn">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">TOURNEYS</h2>
          ${renderCurrencyHeader(
            Economy.isAdmin(),
            Economy.getBalance(),
            'hub-balance'
          )}
        </div>

        <div class="hub-tabs" role="tablist" aria-label="Tournament Categories">
          <button
            type="button"
            class="hub-tab ${activeTab === 'public' ? 'is-active' : ''}"
            data-tab="public"
            data-testid="tab-public"
          >
            PUBLIC
          </button>
          <button
            type="button"
            class="hub-tab ${activeTab === 'mine' ? 'is-active' : ''}"
            data-tab="mine"
            data-testid="tab-mine"
          >
            MINE
          </button>
          <button
            type="button"
            class="hub-tab ${activeTab === 'private' ? 'is-active' : ''}"
            data-tab="private"
            data-testid="tab-private"
          >
            ${renderPixelSvgIcon('lock', activeTab === 'private' ? '#0B0E14' : '#FFB800', 12)}
            <span>PRIVATE</span>
          </button>
        </div>

        <div class="px-card priv-finder" id="hubPrivateFinder" hidden>
          <div class="mono" style="font-size:9px;color:var(--accent-gold);font-weight:700;">
            JOIN BY ROOM ID OR INVITE LINK
          </div>
          <div class="priv-finder-row">
            <input
              type="text"
              id="privRoomInput"
              class="px-input mono"
              data-testid="private-lookup-input"
              placeholder="ID e.g. PRIV88 or link"
            />
            <button
              type="button"
              class="px-btn px-btn--gold"
              id="btnFindPrivate"
              data-testid="private-lookup-btn"
            >
              FIND
            </button>
          </div>
        </div>

        <div class="hub-feed" id="hubList" data-testid="hub-tournament-list"></div>

        <div class="hub-pinned-cta">
          <button
            type="button"
            class="px-btn px-btn--pink px-btn--full"
            id="btnCreateTourney"
            data-testid="create-tournament-btn"
          >
            ${renderPixelIcon('plus', '#FFFFFF', 14)}
            <span>CREATE TOURNAMENT</span>
          </button>
        </div>
      `;

      container.querySelector('#btnHubBack').onclick = () => nav.go('home');
      container.querySelector('#btnCreateTourney').onclick = () => {
        TelegramBridge.haptic('medium');
        nav.go('tournament-create');
      };

      container.querySelectorAll('.hub-tab').forEach((tabBtn) => {
        tabBtn.onclick = () => {
          activeTab = tabBtn.dataset.tab;
          container.querySelectorAll('.hub-tab').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.tab === activeTab);
          });
          renderList();
        };
      });

      const lookupInput = container.querySelector('#privRoomInput');
      const lookupBtn = container.querySelector('#btnFindPrivate');
      if (lookupBtn && lookupInput) {
        lookupBtn.onclick = () => {
          const raw = lookupInput.value.trim();
          if (!raw) {
            showToast('ENTER A ROOM ID', 'info');
            return;
          }
          let id = raw.toUpperCase();
          let embeddedCode = null;
          if (raw.includes('startapp=')) {
            const qIndex = raw.indexOf('?');
            const parsed = parseTournamentDeepLink(qIndex >= 0 ? raw.slice(qIndex) : '');
            if (parsed) {
              id = parsed.tournamentId;
              embeddedCode = parsed.code;
            }
          }
          const found = TournamentStore.getById(id);
          if (!found) {
            showToast(`ROOM "${id}" NOT FOUND`, 'error');
            return;
          }
          if (embeddedCode && !TournamentManager.needsPasswordToOpen(found, embeddedCode)) {
            const res = TournamentManager.joinTournament(found.id, embeddedCode);
            if (res.ok) {
              nav.go('tournament-lobby', { tournamentId: found.id });
              return;
            }
          }
          openTournament(found);
        };
      }

      renderList();
    },
  };
}
