/**
 * LobbyWorld.js — Part 1 module entry point for the interactive pixel waiting lobby.
 * Re-exports the shared lobby room engine without duplicating implementation.
 */

export {
  LOBBY_WORLD_W,
  LOBBY_WORLD_H,
  LOBBY_FLOOR_BOUNDS,
  clampLobbyPos,
  getCountdownColorPhase,
  createInteractiveLobbyWorld,
  createInteractiveLobbyWorld as createLobbyWorld,
} from '../ui/InteractiveLobbyWorld.js';
