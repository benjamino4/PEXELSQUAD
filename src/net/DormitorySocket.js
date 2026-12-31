/**
 * DormitorySocket.js — Real-time WebSocket client for the Squid Game Dormitory
 * Waiting Lobby (/ws/dormitory). Handles room join, auto-reconnect, throttled
 * position/facing/state broadcasts, customization updates, emote sync, and
 * live multiplayer text chat.
 */

const MOVE_SEND_INTERVAL_MS = 70; // ~14Hz smooth delta broadcasts
const RECONNECT_MAX_MS = 8000;

export function createDormitorySocket({
  roomId = 'main_dorm',
  getLocalProfile,
  onRoomState,
  onPlayerJoined,
  onPlayerMoved,
  onPlayerUpdated,
  onPlayerLeft,
  onPlayerEmote,
  onChatMessage,
  onConnectionChange,
} = {}) {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return {
      isConnected: () => false,
      getSelfId: () => null,
      sendMove() {},
      sendCustomize() {},
      sendEmote() {},
      sendChat: () => false,
      destroy() {},
    };
  }

  let ws = null;
  let selfId = null;
  let destroyed = false;
  let connected = false;
  let reconnectAttempts = 0;
  let reconnectTimer = null;
  let lastMoveSentAt = 0;
  let lastMoveSig = '';
  let pendingMoveTimer = null;
  let queuedMove = null;

  const setConnected = (next) => {
    if (connected === next) return;
    connected = next;
    if (onConnectionChange) onConnectionChange(next);
  };

  const buildUrl = () => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const safeRoom = encodeURIComponent(String(roomId || 'main_dorm').replace(/[^a-zA-Z0-9_-]/g, ''));
    return `${proto}//${window.location.host}/ws/dormitory?room=${safeRoom}`;
  };

  const sendRaw = (obj) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  };

  const flushMove = () => {
    pendingMoveTimer = null;
    if (!queuedMove) return;
    const payload = queuedMove;
    queuedMove = null;
    const sig = `${Math.round(payload.x)}|${Math.round(payload.y)}|${payload.facing}|${payload.state}`;
    if (sig === lastMoveSig) return;
    lastMoveSig = sig;
    lastMoveSentAt = Date.now();
    sendRaw({
      type: 'player:move',
      x: Math.round(payload.x),
      y: Math.round(payload.y),
      facing: payload.facing,
      state: payload.state,
    });
  };

  const scheduleReconnect = () => {
    if (destroyed || reconnectTimer) return;
    const delay = Math.min(RECONNECT_MAX_MS, 1000 * Math.pow(2, reconnectAttempts));
    reconnectAttempts = Math.min(reconnectAttempts + 1, 5);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (destroyed) return;
    try {
      ws = new WebSocket(buildUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      if (destroyed) {
        ws.close();
        return;
      }
      reconnectAttempts = 0;
      setConnected(true);
      const profile = typeof getLocalProfile === 'function' ? getLocalProfile() : {};
      sendRaw({
        type: 'room:join',
        name: profile.name || 'Player',
        x: profile.x ?? 800,
        y: profile.y ?? 748,
        facing: profile.facing || 'down',
        state: profile.state || 'idle',
        rank: profile.rank ?? 50,
        wins: profile.wins ?? 0,
        config: profile.config || {},
      });
    };

    ws.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(String(evt.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      switch (msg.type) {
        case 'room:state':
          selfId = msg.selfId || null;
          if (onRoomState) onRoomState(msg);
          break;
        case 'player:joined':
          if (onPlayerJoined && msg.player) onPlayerJoined(msg.player);
          break;
        case 'player:moved':
          if (onPlayerMoved && msg.id) onPlayerMoved(msg);
          break;
        case 'player:updated':
          if (onPlayerUpdated && msg.player) onPlayerUpdated(msg.player);
          break;
        case 'player:left':
          if (onPlayerLeft && msg.id) onPlayerLeft(msg.id);
          break;
        case 'player:emote':
          if (onPlayerEmote && msg.id) onPlayerEmote(msg);
          break;
        case 'chat:message':
          if (onChatMessage && msg.message) onChatMessage(msg.message);
          break;
        default:
          break;
      }
    };

    ws.onclose = () => {
      setConnected(false);
      if (!destroyed) scheduleReconnect();
    };

    ws.onerror = () => {
      setConnected(false);
    };
  };

  connect();

  return {
    isConnected: () => connected,
    getSelfId: () => selfId,
    sendMove(x, y, facing, state = 'idle', immediate = false) {
      if (!connected) return;
      queuedMove = { x, y, facing, state };
      const elapsed = Date.now() - lastMoveSentAt;
      if (immediate || elapsed >= MOVE_SEND_INTERVAL_MS) {
        if (pendingMoveTimer) {
          clearTimeout(pendingMoveTimer);
          pendingMoveTimer = null;
        }
        flushMove();
      } else if (!pendingMoveTimer) {
        pendingMoveTimer = window.setTimeout(flushMove, MOVE_SEND_INTERVAL_MS - elapsed);
      }
    },
    sendCustomize(profile) {
      if (!connected || !profile) return;
      sendRaw({
        type: 'player:customize',
        name: profile.name || 'Player',
        rank: profile.rank ?? 50,
        wins: profile.wins ?? 0,
        config: profile.config || {},
      });
    },
    sendEmote(slot = 'emote_waiting') {
      if (!connected) return false;
      return sendRaw({ type: 'player:emote', slot });
    },
    sendChat(text) {
      const cleaned = String(text || '').trim().slice(0, 100);
      if (!cleaned) return false;
      return sendRaw({ type: 'chat:send', text: cleaned });
    },
    destroy() {
      destroyed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pendingMoveTimer) clearTimeout(pendingMoveTimer);
      reconnectTimer = null;
      pendingMoveTimer = null;
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore close errors
        }
        ws = null;
      }
      setConnected(false);
    },
  };
}
