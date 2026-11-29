// Batakhane sunucusu: Socket.IO ile canlı oyun, derlenmiş arayüzü de sunar.

import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, Socket } from 'socket.io';
import { RuleError, Variant } from '../src/engine';
import { Action, Room, RoomError, act, createRoom, getRoom, joinRoom, sit, stand, startGame, viewFor } from './rooms';

const app = express();
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' } });

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(join(dist, 'index.html')));
}

type Ack = (res: { ok: true; code?: string } | { ok: false; error: string }) => void;

interface Session {
  playerId: string;
  code: string | null;
}

function cleanName(name: unknown): string {
  return String(name ?? '').trim().slice(0, 20) || 'İsimsiz';
}

/** Odadaki herkese kendi görünümünü gönderir. */
async function broadcast(room: Room) {
  const sockets = await io.in(room.code).fetchSockets();
  for (const s of sockets) {
    const pid = (s.data as Session).playerId;
    s.emit('room:state', viewFor(room, pid));
  }
}

function handle(socket: Socket, ack: Ack | undefined, fn: () => Room | void) {
  try {
    const room = fn();
    if (room) void broadcast(room);
    ack?.({ ok: true, code: room?.code });
  } catch (e) {
    if (e instanceof RoomError || e instanceof RuleError) ack?.({ ok: false, error: e.message });
    else {
      console.error(e);
      ack?.({ ok: false, error: 'Sunucu hatası' });
    }
  }
}

io.on('connection', (socket) => {
  const session: Session = { playerId: String(socket.handshake.auth?.playerId ?? socket.id).slice(0, 64), code: null };
  socket.data = session;

  const enter = (room: Room, name: string) => {
    joinRoom(room, { id: session.playerId, name, connected: true });
    session.code = room.code;
    void socket.join(room.code);
    return room;
  };

  socket.on('room:create', (p: { name: string; variant: Variant; handsTotal: number }, ack: Ack) =>
    handle(socket, ack, () => {
      const room = createRoom({ id: session.playerId, name: cleanName(p?.name), connected: true }, p?.variant, p?.handsTotal);
      return enter(room, cleanName(p?.name));
    }),
  );

  socket.on('room:join', (p: { code: string; name: string }, ack: Ack) =>
    handle(socket, ack, () => enter(getRoom(String(p?.code ?? '')), cleanName(p?.name))),
  );

  const inRoom = (fn: (room: Room) => void) => () => {
    if (!session.code) throw new RoomError('Odada değilsin');
    const room = getRoom(session.code);
    fn(room);
    return room;
  };

  socket.on('room:sit', (p: { seat: number }, ack: Ack) =>
    handle(socket, ack, inRoom((r) => sit(r, session.playerId, Number(p?.seat)))),
  );
  socket.on('room:stand', (_p: unknown, ack: Ack) => handle(socket, ack, inRoom((r) => stand(r, session.playerId))));
  socket.on('game:start', (_p: unknown, ack: Ack) =>
    handle(socket, ack, inRoom((r) => startGame(r, session.playerId))),
  );
  socket.on('game:action', (a: Action, ack: Ack) =>
    handle(socket, ack, inRoom((r) => {
      act(r, session.playerId, a);
    })),
  );

  socket.on('disconnect', () => {
    if (!session.code) return;
    try {
      const room = getRoom(session.code);
      const p = room.players.get(session.playerId);
      if (p) p.connected = false;
      void broadcast(room);
    } catch {
      /* oda yok */
    }
  });
});

const port = Number(process.env.PORT ?? 3001);
http.listen(port, () => console.log(`Batakhane sunucusu http://localhost:${port}`));
