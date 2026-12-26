/**
 * main.js — Application entry point for PIXEL SQUID.
 * Initializes TelegramBridge, registers Red Light / Green Light and Rhythm Sprint
 * in GameRegistry, attaches CharacterEngine & ServerBridge, wires all screens
 * in ScreenManager, and opens the Home screen.
 */

import { ensureServerBridge } from './engine/ClientSimulator.js';
import './engine/CharacterEngine.js';
import { GameRegistry } from './games/GameRegistry.js';
import { createRedLightModule } from './games/RedLightModule.js';
import { createRhythmSprintModule } from './games/RhythmSprintModule.js';
import { ArenaScreen } from './screens/ArenaScreen.js';
import { CreateTournamentScreen } from './screens/CreateTournamentScreen.js';
import { CustomizeScreen } from './screens/CustomizeScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { LeaderboardScreen } from './screens/LeaderboardScreen.js';
import { LobbyScreen } from './screens/LobbyScreen.js';
import { ProfileScreen } from './screens/ProfileScreen.js';
import { ResultScreen } from './screens/ResultScreen.js';
import { createScreenManager } from './screens/ScreenManager.js';
import { ShopScreen } from './screens/ShopScreen.js';
import { TournamentHubScreen } from './screens/TournamentHubScreen.js';
import { TournamentLobbyScreen } from './screens/TournamentLobbyScreen.js';
import { TournamentResultScreen } from './screens/TournamentResultScreen.js';
import { Economy } from './state/Economy.js';
import { GameState } from './state/GameState.js';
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

  // 2. Ensure initial $CLICK wallet & ServerBridge global hooks
  Economy.getBalance();
  ensureServerBridge();

  // 3. Register playable mini-games into GameRegistry
  GameRegistry.register('red_light', createRedLightModule());
  GameRegistry.register('rhythm_sprint', createRhythmSprintModule());

  // 4. Mount ScreenManager & register all 12 screens
  const screenRoot = document.getElementById('screen-root');
  if (!screenRoot) return;

  const nav = createScreenManager(screenRoot);
  nav.register('home', HomeScreen);
  nav.register('customize', CustomizeScreen);
  nav.register('lobby', LobbyScreen);
  nav.register('arena', ArenaScreen);
  nav.register('result', ResultScreen);
  nav.register('leaderboard', LeaderboardScreen);
  nav.register('profile', ProfileScreen);
  nav.register('shop', ShopScreen);
  nav.register('tournaments', TournamentHubScreen);
  nav.register('tournament-create', CreateTournamentScreen);
  nav.register('tournament-lobby', TournamentLobbyScreen);
  nav.register('tournament-result', TournamentResultScreen);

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
  const initialScreen = qs.get('screen') || 'home';
  nav.go(
    [
      'home',
      'customize',
      'lobby',
      'leaderboard',
      'profile',
      'shop',
      'tournaments',
      'tournament-create',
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
