/**
 * main.js — Application entry point for PIXEL SQUID.
 * Initializes TelegramBridge, registers Red Light / Green Light and Rhythm Sprint
 * in GameRegistry, attaches CharacterEngine & ServerBridge, wires all screens
 * in ScreenManager, and opens the Home screen.
 */

import { ensureServerBridge } from './engine/ClientSimulator.js';
import './engine/CharacterEngine.js';
import { GameRegistry } from './games/GameRegistry.js';
import { createDalgonaModule } from './games/DalgonaModule.js';
import { createFinalSquidArenaModule } from './games/FinalSquidArenaModule.js';
import { createGlassBridgeModule } from './games/GlassBridgeModule.js';
import { createLightsOutModule } from './games/LightsOutModule.js';
import { createRedLightModule } from './games/RedLightModule.js';
import { createRhythmSprintModule } from './games/RhythmSprintModule.js';
import { createTugOfWarModule } from './games/TugOfWarModule.js';
import { ArenaScreen } from './screens/ArenaScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { LobbyScreen } from './screens/LobbyScreen.js';
import { ResultScreen } from './screens/ResultScreen.js';
import { createScreenManager } from './screens/ScreenManager.js';
import { Economy } from './state/Economy.js';
import { GameState } from './state/GameState.js';
import { Inventory } from './state/Inventory.js';
import { PerfConfig } from './state/PerfConfig.js';
import { TelegramBridge } from './telegram/TelegramBridge.js';
import { parseTournamentDeepLink } from './tournament/TournamentCode.js';
import { TournamentManager } from './tournament/TournamentManager.js';
import { TournamentStore } from './tournament/TournamentStore.js';
import { openPasswordModal } from './ui/PasswordModal.js';
import { showToast } from './ui/Toast.js';

function bootstrap() {
  // 1. Initialize Telegram WebApp SDK cleanly (never crashes in browser)
  const tgInfo = TelegramBridge.init();
  GameState.setPlayerIdentity(tgInfo.playerName, tgInfo.user?.id || null);

  // 1b. Initialize performance profile & apply CRT scanline overlay preference
  PerfConfig.init();
  try {
    const appEl = document.getElementById('app');
    if (appEl) {
      const savedCrt = window.localStorage.getItem('pixel_squid_crt');
      const enabled = savedCrt === null ? true : savedCrt === '1';
      appEl.classList.toggle('crt-enabled', enabled);
    }
  } catch {
    // Ignore storage errors
  }

  // 2. Ensure initial Stars/wallet, sync equipped loadout & ServerBridge hooks
  Economy.getBalance();
  Inventory.syncCharacterFromEquipped();
  ensureServerBridge();

  // 3. Register playable mini-games into GameRegistry
  GameRegistry.register('red_light', createRedLightModule());
  GameRegistry.register('dalgona', createDalgonaModule());
  GameRegistry.register('glass_bridge', createGlassBridgeModule());
  GameRegistry.register('lights_out', createLightsOutModule());
  GameRegistry.register('squid_arena', createFinalSquidArenaModule());
  GameRegistry.register('rhythm_sprint', createRhythmSprintModule());
  GameRegistry.register('tug_of_war', createTugOfWarModule());

  // 4. Mount ScreenManager: core play screens stay eager; secondary screens lazy-load
  const screenRoot = document.getElementById('screen-root');
  if (!screenRoot) return;

  const nav = createScreenManager(screenRoot);
  nav.register('home', HomeScreen);
  nav.register('lobby', LobbyScreen);
  nav.register('arena', ArenaScreen);
  nav.register('result', ResultScreen);

  nav.registerLazy('customize', () => import('./screens/CustomizeScreen.js').then((m) => m.CustomizeScreen));
  nav.registerLazy('leaderboard', () => import('./screens/LeaderboardScreen.js').then((m) => m.LeaderboardScreen));
  nav.registerLazy('profile', () => import('./screens/ProfileScreen.js').then((m) => m.ProfileScreen));
  nav.registerLazy('shop', () => import('./screens/ShopScreen.js').then((m) => m.ShopScreen));
  nav.registerLazy('inventory', () => import('./screens/InventoryScreen.js').then((m) => m.InventoryScreen));
  nav.registerLazy('tournaments', () => import('./screens/TournamentHubScreen.js').then((m) => m.TournamentHubScreen));
  nav.registerLazy('tournament-create', () =>
    import('./screens/CreateTournamentScreen.js').then((m) => m.CreateTournamentScreen)
  );
  nav.registerLazy('tournament-lobby', () =>
    import('./screens/TournamentLobbyScreen.js').then((m) => m.TournamentLobbyScreen)
  );
  nav.registerLazy('tournament-result', () =>
    import('./screens/TournamentResultScreen.js').then((m) => m.TournamentResultScreen)
  );
  nav.registerLazy('auctions', () => import('./screens/NumberAuctionScreen.js').then((m) => m.NumberAuctionScreen));
  nav.registerLazy('wallet', () => import('./screens/WalletScreen.js').then((m) => m.WalletScreen));
  nav.registerLazy('admin', () => import('./screens/AdminScreen.js').then((m) => m.AdminScreen));

  // 5. Handle Telegram / URL startapp=tourney_<id> deep-linking
  const tgStartParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || '';
  const deepLink = parseTournamentDeepLink(window.location.search, tgStartParam);
  if (deepLink) {
    const target = TournamentStore.getById(deepLink.tournamentId);
    if (target) {
      if (TournamentManager.needsPasswordToOpen(target, deepLink.code)) {
        nav.go('tournaments', { tab: 'private' });
        openPasswordModal(target, {
          onSuccess: (code) => {
            const joinRes = TournamentManager.joinTournament(target.id, code);
            if (joinRes.ok) {
              showToast(`Joined ${target.name}!`, 'success');
              nav.go('tournament-lobby', { tournamentId: target.id });
            } else {
              showToast('Could not join private tournament', 'error');
            }
          },
        });
        return;
      }

      if (deepLink.code && !target.joinedByLocal) {
        TournamentManager.joinTournament(target.id, deepLink.code);
      }
      nav.go('tournament-lobby', { tournamentId: target.id });
      return;
    }
    showToast(`Tournament ${deepLink.tournamentId} not found`, 'error');
  }

  // Optional direct-to-screen / round query parameters for fast testing
  const qs = new URLSearchParams(window.location.search);
  const roundParam = Number(qs.get('round'));
  if (Number.isInteger(roundParam) && roundParam >= 1 && roundParam <= 6) {
    GameState.startNewSeason();
    GameState.season.roundIndex = roundParam - 1;
  }
  if (qs.get('admin') === '1' && Economy.isAdmin()) {
    nav.go('admin');
    return;
  }
  if (qs.get('game') === 'tug_of_war') {
    nav.go('arena', {
      roundSpec: {
        round: 1,
        totalRounds: 1,
        gameId: 'tug_of_war',
        name: 'Tug of War',
        subtitle: 'MEDIUM 100–300 · Team Clash',
        durationSec: 95,
      },
    });
    return;
  }
  if (qs.get('game') === 'dalgona') {
    nav.go('arena', {
      roundSpec: {
        round: 2,
        totalRounds: 3,
        gameId: 'dalgona',
        name: 'Dalgona Honeycomb',
        subtitle: 'Round 2 · Sweat & Tremor',
        durationSec: 45,
        practice: qs.get('practice') === '1',
      },
    });
    return;
  }
  if (qs.get('game') === 'glass_bridge') {
    nav.go('arena', {
      roundSpec: {
        round: 3,
        totalRounds: 4,
        gameId: 'glass_bridge',
        name: 'Glass Stepping Stones',
        subtitle: 'Round 3 · Carnival of Shadows',
        durationSec: 55,
        practice: qs.get('practice') === '1',
      },
    });
    return;
  }
  if (qs.get('game') === 'lights_out') {
    nav.go('arena', {
      roundSpec: {
        round: 3,
        totalRounds: 5,
        gameId: 'lights_out',
        name: 'Lights Out: Midnight Dormitory',
        subtitle: 'Round 3 · 5-Min Midnight Decrees',
        durationSec: qs.get('practice') === '1' ? 90 : 300,
        practice: qs.get('practice') === '1',
      },
    });
    return;
  }
  if (qs.get('game') === 'squid_arena') {
    nav.go('arena', {
      roundSpec: {
        round: 5,
        totalRounds: 5,
        gameId: 'squid_arena',
        name: 'The Royal Betrayal: Apex Court',
        subtitle: 'Final Round · Asymmetric Physics Finale',
        durationSec: 75,
        isFinal: true,
        practice: qs.get('practice') === '1',
      },
    });
    return;
  }
  const initialScreen = qs.get('screen') || 'home';
  nav.go(
    [
      'home',
      'customize',
      'lobby',
      'leaderboard',
      'profile',
      'shop',
      'inventory',
      'tournaments',
      'tournament-create',
      'auctions',
      'wallet',
      ...(Economy.isAdmin() ? ['admin'] : []),
    ].includes(initialScreen)
      ? initialScreen
      : 'home'
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
