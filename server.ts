import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const WORLD_W = 1600;
const WORLD_H = 1200;
const MAX_ROOM_PLAYERS = 80;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;
const CHAT_RATE_LIMIT_MS = 550;
const CHAT_MAX_LEN = 100;
const ALLOWED_FACING = new Set(['up', 'down', 'left', 'right', 'front', 'back']);
const ALLOWED_STATES = new Set(['idle', 'running']);
const ALLOWED_EMOTES = new Set(['emote_waiting', 'emote_taunt', 'emote_gg']);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

interface PlayerConfig {
  bodyColor: string;
  skinTone: string;
  number: number;
  numberCode: string;
  hair: string;
  hairColor: string;
  mask: string;
  accessory: string;
  jacket: string;
  shoes: string;
  plateStyle: string;
}

interface RoomPlayer {
  id: string;
  name: string;
  roomId: string;
  x: number;
  y: number;
  facing: string;
  state: string;
  rank: number;
  wins: number;
  config: PlayerConfig;
  ws: WebSocket;
  lastChatAt: number;
  lastMoveAt: number;
  isAlive: boolean;
}

interface ChatRecord {
  id: string;
  playerId: string;
  playerName: string;
  numberCode: string;
  color: string;
  text: string;
  ts: number;
}

function clamp(num: unknown, min: number, max: number, fallback: number): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'main_dorm';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned || 'main_dorm';
}

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  return HEX_RE.test(s) ? s.toUpperCase() : fallback;
}

function sanitizeToken(raw: unknown, maxLen = 20, fallback = 'none'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeConfig(raw: unknown): PlayerConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = Math.round(clamp(src.number, 1, 999, 42));
  const rawCode = typeof src.numberCode === 'string'
    ? src.numberCode.replace(/[^0-9SC]/gi, '').toUpperCase().slice(0, 3)
    : '';
  return {
    bodyColor: sanitizeHex(src.bodyColor, '#00B86B'),
    skinTone: sanitizeHex(src.skinTone, '#F5C6A0'),
    number: num,
    numberCode: rawCode || String(num).padStart(3, '0'),
    hair: sanitizeToken(src.hair, 18, 'short'),
    hairColor: sanitizeHex(src.hairColor, '#1F2937'),
    mask: sanitizeToken(src.mask, 18, 'none'),
    accessory: sanitizeToken(src.accessory, 18, 'none'),
    jacket: sanitizeToken(src.jacket, 18, 'none'),
    shoes: sanitizeHex(src.shoes, '#FFFFFF'),
    plateStyle: sanitizeToken(src.plateStyle, 16, 'plain'),
  };
}

function normalizeFacing(raw: unknown): string {
  if (typeof raw !== 'string') return 'down';
  const low = raw.toLowerCase();
  if (low === 'front') return 'down';
  if (low === 'back') return 'up';
  return ALLOWED_FACING.has(low) ? low : 'down';
}

function toPublicPlayer(p: RoomPlayer) {
  return {
    id: p.id,
    name: p.name,
    x: p.x,
    y: p.y,
    facing: p.facing,
    state: p.state,
    rank: p.rank,
    wins: p.wins,
    config: p.config,
  };
}

const rooms = new Map<string, Map<string, RoomPlayer>>();
const roomHistory = new Map<string, ChatRecord[]>();

function getRoom(roomId: string): Map<string, RoomPlayer> {
  let room = rooms.get(roomId);
  if (!room) {
    room = new Map();
    rooms.set(roomId, room);
  }
  return room;
}

function getRoomChat(roomId: string): ChatRecord[] {
  let list = roomHistory.get(roomId);
  if (!list) {
    list = [];
    roomHistory.set(roomId, list);
  }
  return list;
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(roomId: string, payload: Record<string, unknown>, excludeId: string | null = null) {
  const room = rooms.get(roomId);
  if (!room) return;
  const raw = JSON.stringify(payload);
  for (const [id, peer] of room.entries()) {
    if (excludeId && id === excludeId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(raw);
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    let onlinePlayers = 0;
    for (const r of rooms.values()) onlinePlayers += r.size;
    res.json({ ok: true, rooms: rooms.size, onlinePlayers });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws/dormitory',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws/dormitory', `http://${req.headers.host || 'localhost'}`);
    const roomId = sanitizeRoomId(reqUrl.searchParams.get('room'));
    let currentPlayer: RoomPlayer | null = null;
    const flaggedWs = ws as WebSocket & { __isAlive?: boolean };
    flaggedWs.__isAlive = true;
    ws.on('pong', () => {
      flaggedWs.__isAlive = true;
      if (currentPlayer) currentPlayer.isAlive = true;
    });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      const type = String(msg.type || '');

      if (type === 'ping') {
        safeSend(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'room:join') {
        const room = getRoom(roomId);
        if (!currentPlayer && room.size >= MAX_ROOM_PLAYERS) {
          safeSend(ws, { type: 'room:error', error: 'ROOM_FULL' });
          ws.close(1013, 'Room full');
          return;
        }
        const playerId = currentPlayer ? currentPlayer.id : `p_${crypto.randomBytes(6).toString('hex')}`;
        const player: RoomPlayer = {
          id: playerId,
          name: sanitizeText(msg.name, 20, 'Player'),
          roomId,
          x: Math.round(clamp(msg.x, 48, WORLD_W - 48, 800)),
          y: Math.round(clamp(msg.y, 192, WORLD_H - 52, 748)),
          facing: normalizeFacing(msg.facing),
          state: ALLOWED_STATES.has(String(msg.state)) ? String(msg.state) : 'idle',
          rank: Math.round(clamp(msg.rank, 1, 99999, 50)),
          wins: Math.round(clamp(msg.wins, 0, 99999, 0)),
          config: sanitizeConfig(msg.config),
          ws,
          lastChatAt: currentPlayer ? currentPlayer.lastChatAt : 0,
          lastMoveAt: Date.now(),
          isAlive: true,
        };
        currentPlayer = player;
        room.set(playerId, player);

        const players = Array.from(room.values()).map(toPublicPlayer);
        safeSend(ws, {
          type: 'room:state',
          selfId: playerId,
          roomId,
          players,
          chatHistory: getRoomChat(roomId).slice(-18),
        });
        broadcast(roomId, {
          type: 'player:joined',
          player: toPublicPlayer(player),
        }, playerId);
        return;
      }

      if (!currentPlayer) return;
      const now = Date.now();

      if (type === 'player:move') {
        if (now - currentPlayer.lastMoveAt < 30) return; // gentle 33Hz cap
        currentPlayer.lastMoveAt = now;
        currentPlayer.x = Math.round(clamp(msg.x, 48, WORLD_W - 48, currentPlayer.x));
        currentPlayer.y = Math.round(clamp(msg.y, 192, WORLD_H - 52, currentPlayer.y));
        currentPlayer.facing = normalizeFacing(msg.facing);
        currentPlayer.state = ALLOWED_STATES.has(String(msg.state)) ? String(msg.state) : 'idle';
        broadcast(roomId, {
          type: 'player:moved',
          id: currentPlayer.id,
          x: currentPlayer.x,
          y: currentPlayer.y,
          facing: currentPlayer.facing,
          state: currentPlayer.state,
        }, currentPlayer.id);
        return;
      }

      if (type === 'player:customize') {
        currentPlayer.name = sanitizeText(msg.name, 20, currentPlayer.name);
        currentPlayer.config = sanitizeConfig(msg.config);
        currentPlayer.rank = Math.round(clamp(msg.rank, 1, 99999, currentPlayer.rank));
        currentPlayer.wins = Math.round(clamp(msg.wins, 0, 99999, currentPlayer.wins));
        broadcast(roomId, {
          type: 'player:updated',
          player: toPublicPlayer(currentPlayer),
        }, currentPlayer.id);
        return;
      }

      if (type === 'player:emote') {
        const slot = ALLOWED_EMOTES.has(String(msg.slot)) ? String(msg.slot) : 'emote_waiting';
        broadcast(roomId, {
          type: 'player:emote',
          id: currentPlayer.id,
          slot,
          ts: now,
        }, currentPlayer.id);
        return;
      }

      if (type === 'chat:send') {
        if (now - currentPlayer.lastChatAt < CHAT_RATE_LIMIT_MS) return;
        const text = sanitizeText(msg.text, CHAT_MAX_LEN, '');
        if (!text) return;
        currentPlayer.lastChatAt = now;
        const rec: ChatRecord = {
          id: `c_${crypto.randomBytes(5).toString('hex')}`,
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          numberCode: currentPlayer.config.numberCode,
          color: currentPlayer.config.bodyColor,
          text,
          ts: now,
        };
        const history = getRoomChat(roomId);
        history.push(rec);
        if (history.length > 30) history.shift();
        broadcast(roomId, { type: 'chat:message', message: rec }, null);
      }
    });

    ws.on('close', () => {
      if (!currentPlayer) return;
      const room = rooms.get(roomId);
      if (room) {
        room.delete(currentPlayer.id);
        if (room.size === 0) {
          rooms.delete(roomId);
          roomHistory.delete(roomId);
        }
      }
      broadcast(roomId, { type: 'player:left', id: currentPlayer.id }, null);
      currentPlayer = null;
    });

  });

  // Periodic heartbeat to clear stale connections cleanly
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const flagged = client as WebSocket & { __isAlive?: boolean };
      if (flagged.__isAlive === false) {
        client.terminate();
        continue;
      }
      flagged.__isAlive = false;
      client.ping();
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PIXEL SQUID server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
