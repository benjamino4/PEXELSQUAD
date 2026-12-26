/**
 * ProfileScreen.js — Displays local character preview, lifetime stats,
 * mock wallet connection ("0xABC...123"), NFT minting (saves pixel_squid_nft
 * with tokenId #0001), and shareable stats card.
 */

import { formatPlayerNumber, renderCharacter } from '../engine/CharacterEngine.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { TelegramBridge } from '../telegram/TelegramBridge.js';
import { openShareCardModal } from '../ui/ShareCard.js';
import { showToast } from '../ui/Toast.js';

export function ProfileScreen(container, nav) {
  const renderProfile = () => {
    const wallet = Economy.getWallet();
    const nft = Economy.getMintedNft();
    const s = GameState.stats;

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnProfBack">
          ← HOME
        </button>
        <h2 class="topbar-title">PROFILE</h2>
        <div class="balance-badge">🪙 ${Economy.getBalance()}</div>
      </div>

      <section class="px-card creator-stage">
        <div class="creator-preview-box">
          <canvas id="profileAvatar" class="pixelated" width="96" height="96"></canvas>
        </div>
        <div class="creator-meta">
          <div style="font-size:16px;font-weight:900;">${GameState.playerName}</div>
          <div class="mono" style="font-size:12px;color:var(--accent-green);">
            PLAYER #${formatPlayerNumber(GameState.character.number)} · ${s.xp} XP
          </div>
          <div class="mono" style="font-size:11px;color:${wallet ? 'var(--accent-cyan)' : 'var(--text-muted)'};">
            WALLET: ${wallet || 'NOT CONNECTED'}
          </div>
          ${
            nft
              ? `<div class="mono" style="font-size:11px;color:var(--accent-gold);">NFT MINTED: ${nft.tokenId}</div>`
              : ''
          }
        </div>
      </section>

      <section class="px-card" style="margin-bottom:12px;">
        <div class="stat-grid-2">
          <div class="stat-cell">
            <span class="stat-cell-label">GAMES PLAYED</span>
            <span class="stat-cell-val">${s.gamesPlayed}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">ROUNDS SURVIVED</span>
            <span class="stat-cell-val" style="color:var(--accent-green);">${s.roundsSurvived}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">SEASONS WON</span>
            <span class="stat-cell-val" style="color:var(--accent-gold);">${s.seasonsWon}</span>
          </div>
          <div class="stat-cell">
            <span class="stat-cell-label">BEST RANK</span>
            <span class="stat-cell-val">#${s.bestRank}</span>
          </div>
        </div>
      </section>

      <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto;">
        <button
          type="button"
          class="px-btn ${wallet ? '' : 'px-btn--gold'} px-btn--full"
          id="btnConnectWallet"
          data-testid="connect-wallet-btn"
        >
          ${wallet ? `✓ WALLET CONNECTED (${wallet})` : '🔗 CONNECT WALLET'}
        </button>

        <button
          type="button"
          class="px-btn px-btn--pink px-btn--full"
          id="btnMintNft"
          data-testid="mint-nft-btn"
        >
          ${nft ? `✨ MINTED ${nft.tokenId} (UPDATE)` : '💎 MINT NFT (#0001)'}
        </button>

        <button
          type="button"
          class="px-btn px-btn--green px-btn--full"
          id="btnShareProfile"
          data-testid="share-stats-btn"
        >
          📸 SHARE STATS CARD
        </button>
      </div>
    `;

    const av = container.querySelector('#profileAvatar');
    const ctx = av?.getContext('2d');
    if (ctx) {
      renderCharacter(ctx, GameState.character, 0, 0, 8, { facing: 'down', showNumber: true });
    }

    container.querySelector('#btnProfBack').onclick = () => nav.go('home');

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
        tokensEarned: Economy.getBalance(),
      });
    };
  };

  return {
    mount() {
      renderProfile();
    },
  };
}
