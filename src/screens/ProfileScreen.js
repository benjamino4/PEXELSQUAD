/**
 * ProfileScreen.js — Local character preview with pixel frame + pedestal,
 * segmented XP progress bar, lifetime stats, CRT scanline toggle,
 * wallet connection, NFT minting, and shareable stats card.
 */

import { NumberOwnership } from '../auction/NumberOwnership.js';
import { renderRefundRulesHtml } from '../config/tiers.js';
import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { Inventory } from '../state/Inventory.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { renderAdminBadge, renderCurrencyHeader, renderPixelIcon } from '../ui/PixelIcons.js';
import { renderBannerBar } from '../ui/RarityFrame.js';
import { openShareCardModal } from '../ui/ShareCard.js';
import { showToast } from '../ui/Toast.js';

function isCrtEnabled() {
  try {
    const val = window.localStorage.getItem('pixel_squid_crt');
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

function setCrtEnabled(enabled) {
  try {
    window.localStorage.setItem('pixel_squid_crt', enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  const appEl = document.getElementById('app');
  if (appEl) {
    appEl.classList.toggle('crt-enabled', enabled);
  }
}

function isHidePosters() {
  try {
    return window.localStorage.getItem('pixel_squid_hide_posters') === '1';
  } catch {
    return false;
  }
}

function setHidePosters(hidden) {
  try {
    window.localStorage.setItem('pixel_squid_hide_posters', hidden ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function ProfileScreen(container, nav) {
  const renderProfile = () => {
    const wallet = Economy.getWallet();
    const nft = Economy.getMintedNft();
    const s = GameState.stats;
    const crtOn = isCrtEnabled();
    const hideEmotes = Inventory.isHideEmotes();
    const hidePosters = isHidePosters();
    const xpPct = Math.min(12, Math.max(1, Math.round(((s.xp % 500) / 500) * 12)));
    const level = Math.floor(s.xp / 500) + 1;
    const equippedBanner = Inventory.getEquippedBanner();
    const activeSets = Inventory.getActiveSetBonuses();
    const completedSets = Inventory.getSetProgress().filter((sp) => sp.completed);
    const ownedBadge = NumberOwnership.getOwnedBadgeInfo(GameState.telegramId || 'browser_player');
    const txs = Inventory.getTransactions().slice(0, 12);

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnProfBack">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">PROFILE</h2>
        ${renderCurrencyHeader(Economy.isAdmin(), Economy.getBalance())}
      </div>

      <section class="pixel-panel pixel-panel--green creator-stage">
        <div class="pixel-avatar-frame creator-preview-box">
          <canvas id="profileAvatar" class="pixelated" width="96" height="96"></canvas>
          <div class="pixel-pedestal" aria-hidden="true"></div>
        </div>
        <div class="creator-meta">
          ${renderBannerBar(equippedBanner, GameState.playerName, formatPlayerNumber(GameState.character.number, GameState.character.numberCode), { compact: true, subText: `LVL ${level}` })}
          ${ownedBadge ? `<div style="margin-top:4px;"><span class="auction-forsale-badge" style="background:#FFB800;" data-testid="profile-owned-number-badge">OWNED ${ownedBadge.badgeText} (${ownedBadge.tier.toUpperCase()})</span></div>` : ''}
          ${Economy.isAdmin() ? `<div style="margin-top:4px;">${renderAdminBadge()}</div>` : ''}
          ${
            activeSets.length || completedSets.length
              ? `<div class="set-badge-row">
                   ${activeSets.map((setDef) => `<span class="set-badge" style="color:${setDef.glowColor};border-color:${setDef.glowColor};">${renderPixelIcon('sparkle', setDef.glowColor, 10)} ${setDef.badgeLabel}</span>`).join('')}
                   ${completedSets.map((setDef) => `<span class="set-badge" style="color:#FFB800;border-color:#FFB800;">${renderPixelIcon('trophy', '#FFB800', 10)} ${setDef.badgeLabel} SET</span>`).join('')}
                 </div>`
              : ''
          }
          <div class="pixel-progress" aria-label="XP progress to next level">
            ${Array.from({ length: 12 }, (_, i) => `<div class="pixel-progress-seg ${i < xpPct ? 'is-filled' : ''}"></div>`).join('')}
          </div>
          <div class="mono" style="font-size:8px;color:${wallet ? 'var(--accent-cyan)' : 'var(--text-muted)'};">
            ${wallet ? wallet : 'NO WALLET LINKED'}
          </div>
          ${
            nft
              ? `<div class="mono" style="font-size:8px;color:var(--accent-gold);">NFT: ${nft.tokenId}</div>`
              : ''
          }
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:12px;">
        <div class="pixel-panel-header">
          <span>CAREER STATS</span>
          <span>${s.xp} XP</span>
        </div>
        <div class="stat-grid-2">
          <div class="stat-cell">
            <span class="stat-cell-label">GAMES</span>
            <span class="stat-cell-val">${s.gamesPlayed}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">SURVIVED</span>
            <span class="stat-cell-val" style="color:var(--accent-green);">${s.roundsSurvived}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">WINS</span>
            <span class="stat-cell-val" style="color:var(--accent-gold);">${s.seasonsWon}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">BEST RANK</span>
            <span class="stat-cell-val">#${s.bestRank}</span>
          </div>
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:12px;">
        <div class="settings-row">
          <div style="display:flex;align-items:center;gap:8px;">
            ${renderPixelIcon('crt', crtOn ? '#00B86B' : '#8F9BBF', 18)}
            <div>
              <div class="mono" style="font-size:9px;font-weight:700;">CRT SCANLINES</div>
              <div class="mono" style="font-size:8px;color:var(--text-muted);">SUBTLE 2PX OVERLAY</div>
            </div>
          </div>
          <button
            type="button"
            class="px-btn ${crtOn ? 'px-btn--green' : ''}"
            id="btnToggleCrt"
            data-testid="toggle-crt-btn"
          >
            ${crtOn ? 'ON' : 'OFF'}
          </button>
        </div>
        <div class="settings-row" style="margin-top:8px;padding-top:8px;border-top:2px solid #2D3A54;">
          <div style="display:flex;align-items:center;gap:8px;">
            ${renderPixelIcon('eyeOff', hideEmotes ? '#FF2D7A' : '#8F9BBF', 18)}
            <div>
              <div class="mono" style="font-size:9px;font-weight:700;">HIDE EMOTES</div>
              <div class="mono" style="font-size:8px;color:var(--text-muted);">HIDE OTHERS' EMOTES</div>
            </div>
          </div>
          <button
            type="button"
            class="px-btn ${hideEmotes ? 'px-btn--pink' : ''}"
            id="btnToggleHideEmotes"
            data-testid="toggle-hide-emotes-btn"
          >
            ${hideEmotes ? 'ON' : 'OFF'}
          </button>
        </div>
        <div class="settings-row" style="margin-top:8px;padding-top:8px;border-top:2px solid #2D3A54;">
          <div style="display:flex;align-items:center;gap:8px;">
            ${renderPixelIcon('eyeOff', hidePosters ? '#FF2D7A' : '#8F9BBF', 18)}
            <div>
              <div class="mono" style="font-size:9px;font-weight:700;">HIDE POSTERS</div>
              <div class="mono" style="font-size:8px;color:var(--text-muted);">HIDE LOBBY WALL ADS</div>
            </div>
          </div>
          <button
            type="button"
            class="px-btn ${hidePosters ? 'px-btn--pink' : ''}"
            id="btnToggleHidePosters"
            data-testid="toggle-hide-posters-btn"
          >
            ${hidePosters ? 'ON' : 'OFF'}
          </button>
        </div>
      </section>

      <section class="pixel-panel" style="margin-bottom:12px;">
        <div class="pixel-panel-header">
          <span>VAULT TRANSACTIONS</span>
          <span>${txs.length}</span>
        </div>
        <div class="tx-list" data-testid="vault-tx-list">
          ${
            txs.length === 0
              ? `<div class="mono" style="font-size:8px;color:var(--text-muted);text-align:center;padding:8px;">NO TRANSACTIONS YET</div>`
              : txs
                  .map((tx) => {
                    const pos = tx.amount >= 0;
                    const currIcon = tx.currency === 'click' ? renderPixelIcon('coin', '#00E5FF', 10) : renderPixelIcon('star', '#FFB800', 10);
                    return `
                      <div class="tx-row">
                        <span class="tx-desc">${tx.desc}</span>
                        <span class="${pos ? 'tx-amt-pos' : 'tx-amt-neg'}" style="display:inline-flex;align-items:center;gap:2px;">
                          ${pos ? '+' : ''}${tx.amount} ${currIcon}
                        </span>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>

      <section style="margin-bottom:12px;display:flex;flex-direction:column;gap:6px;">
        ${renderRefundRulesHtml()}
        <button type="button" class="px-btn px-btn--full" id="btnProfileReportIssue" style="min-height:36px;font-size:7px;">
          ${renderPixelIcon('warning', '#FFB800', 10)}
          <span>REPORT AN ISSUE</span>
        </button>
      </section>

      <div style="display:flex;flex-direction:column;gap:8px;margin-top:auto;">
        <button
          type="button"
          class="px-btn ${wallet ? '' : 'px-btn--gold'} px-btn--full"
          id="btnConnectWallet"
          data-testid="connect-wallet-btn"
        >
          ${
            wallet
              ? `${renderPixelIcon('check', '#00B86B', 14)}<span>WALLET ${wallet}</span>`
              : `${renderPixelIcon('link', '#0B0E14', 14)}<span>CONNECT WALLET</span>`
          }
        </button>

        <button
          type="button"
          class="px-btn px-btn--pink px-btn--full"
          id="btnMintNft"
          data-testid="mint-nft-btn"
        >
          ${renderPixelIcon('diamond', '#FFFFFF', 14)}
          <span>${nft ? `MINTED ${nft.tokenId}` : 'MINT NFT (#0001)'}</span>
        </button>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="px-btn" id="btnProfileWallet">
            ${renderPixelIcon('coin', '#00E5FF', 14)}
            <span>WALLET</span>
          </button>
          <button type="button" class="px-btn px-btn--gold" id="btnProfileAuctions">
            ${renderPixelIcon('star', '#0B0E14', 14)}
            <span>AUCTIONS</span>
          </button>
        </div>

        <button
          type="button"
          class="px-btn px-btn--green px-btn--full"
          id="btnShareProfile"
          data-testid="share-stats-btn"
        >
          ${renderPixelIcon('camera', '#FFFFFF', 14)}
          <span>SHARE STATS CARD</span>
        </button>
      </div>
    `;

    const av = container.querySelector('#profileAvatar');
    const ctx = av?.getContext('2d');
    if (ctx) {
      const setGlow = Inventory.getPrimarySetGlowColor();
      if (setGlow) {
        ctx.fillStyle = setGlow;
        ctx.globalAlpha = 0.22;
        ctx.fillRect(4, 6, 88, 84);
        ctx.globalAlpha = 1;
      }
      renderCharacter(ctx, GameState.character, 0, 0, 6, { facing: 'down', showNumber: true });
    }

    container.querySelector('#btnProfBack').onclick = () => nav.go('home');
    const reportBtn = container.querySelector('#btnProfileReportIssue');
    if (reportBtn) {
      reportBtn.onclick = () => {
        const ticket = `tkt_${Date.now().toString(36)}`;
        Economy.recordTransaction({
          type: 'support_issue',
          currency: 'XTR',
          amount: 0,
          desc: `Profile issue reported (${ticket})`,
        });
        showToast(`TICKET ${ticket} LOGGED`, 'info');
      };
    }

    container.querySelector('#btnToggleCrt').onclick = () => {
      const next = !isCrtEnabled();
      setCrtEnabled(next);
      TelegramBridge.haptic('light');
      renderProfile();
    };

    container.querySelector('#btnToggleHideEmotes').onclick = () => {
      const next = !Inventory.isHideEmotes();
      Inventory.setHideEmotes(next);
      TelegramBridge.haptic('light');
      showToast(next ? 'OTHER EMOTES HIDDEN' : 'ALL EMOTES VISIBLE', 'info');
      renderProfile();
    };

    container.querySelector('#btnToggleHidePosters').onclick = () => {
      const next = !isHidePosters();
      setHidePosters(next);
      TelegramBridge.haptic('light');
      showToast(next ? 'LOBBY POSTERS HIDDEN' : 'LOBBY POSTERS SHOWN', 'info');
      renderProfile();
    };

    container.querySelector('#btnConnectWallet').onclick = () => {
      const addr = Economy.connectMockWallet();
      TelegramBridge.haptic('success');
      showToast(`Wallet connected: ${addr}`, 'gold');
      renderProfile();
    };

    container.querySelector('#btnMintNft').onclick = () => {
      Economy.connectMockWallet();
      const minted = Economy.mintNft(GameState.character, GameState.playerName);
      TelegramBridge.haptic('success');
      showToast(`Minted PIXEL SQUID ${minted.tokenId}!`, 'gold');
      renderProfile();
    };

    container.querySelector('#btnProfileWallet').onclick = () => nav.go('wallet');
    container.querySelector('#btnProfileAuctions').onclick = () => nav.go('auctions');
    container.querySelector('#btnShareProfile').onclick = () => {
      openShareCardModal({
        variant: GameState.stats.seasonsWon > 0 ? 'champion' : 'victory',
        character: GameState.character,
        playerName: GameState.playerName,
        round: Math.max(1, GameState.stats.roundsSurvived),
        roundName: 'Career Highlights',
        rank: GameState.stats.bestRank,
        totalPlayers: 500,
        survivedSeconds: GameState.stats.gamesPlayed * 12.5,
        xpEarned: GameState.stats.xp,
        tokensEarned: Economy.isAdmin() ? Economy.getBalance() : 0,
      });
    };
  };

  return {
    mount() {
      renderProfile();
    },
  };
}
