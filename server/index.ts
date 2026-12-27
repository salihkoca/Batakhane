// Batakhane sunucusu: giriş, skor geçmişi API'si, Socket.IO ile canlı oyun ve derlenmiş arayüz.

import { parseCookie } from 'cookie';
import express, { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, Socket } from 'socket.io';
import { RuleError, Variant, controllerOf } from '../src/engine';
import { AuthError, SESSION_COOKIE, login, publicUser, register } from './auth';
import {
  Action,
  Room,
  RoomError,
  act,
  createRoom,
  gameRecord,
  getRoom,
  joinRoom,
  leaveRoom,
  setHands,
  setTarget,
  setReady,
  sit,
  stand,
  viewFor,
  addBot,
  listTables,
  sendChat,
  botStep,
  hasBots,
  removeBot,
  syncBidClock,
  bidTimeout,
} from './rooms';
import { computeStats } from './stats';
import { Store, User, openStore } from './store';

const store: Store = await openStore();

const app = express();
app.use(express.json());
const http = createServer(app);
const io = new Server(http);

const secure = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
const cookieOpts = { httpOnly: true, sameSite: 'lax' as const, secure, maxAge: 1000 * 60 * 60 * 24 * 180, path: '/' };

async function userFromCookie(header: string | undefined): Promise<User | null> {
  const token = header ? parseCookie(header)[SESSION_COOKIE] : undefined;
  return token ? store.getSessionUser(token) : null;
}

function apiError(res: Response, e: unknown) {
  if (e instanceof AuthError) res.status(400).json({ error: e.message });
  else {
    console.error(e);
    res.status(500).json({ error: 'Sunucu hatası' });
  }
}

// ---------- API ----------

app.post('/api/register', async (req: Request, res: Response) => {
  try {
    const { user, token } = await register(store, req.body?.username, req.body?.password);
    res.cookie(SESSION_COOKIE, token, cookieOpts).json({ user: publicUser(user) });
  } catch (e) {
    apiError(res, e);
  }
});

app.post('/api/login', async (req: Request, res: Response) => {
  try {
    const { user, token } = await login(store, req.body?.username, req.body?.password);
    res.cookie(SESSION_COOKIE, token, cookieOpts).json({ user: publicUser(user) });
  } catch (e) {
    apiError(res, e);
  }
});

app.post('/api/logout', async (req: Request, res: Response) => {
  const token = req.headers.cookie ? parseCookie(req.headers.cookie)[SESSION_COOKIE] : undefined;
  if (token) await store.deleteSession(token);
  res.clearCookie(SESSION_COOKIE, { path: '/' }).json({ ok: true });
});

app.get('/api/me', async (req: Request, res: Response) => {
  const user = await userFromCookie(req.headers.cookie);
  res.json({ user: user ? publicUser(user) : null });
});

app.get('/api/games', async (req: Request, res: Response) => {
  if (!(await userFromCookie(req.headers.cookie))) return void res.status(401).json({ error: 'Giriş yap' });
  const games = await store.listGames();
  res.json({ games: games.slice(0, 200), stats: computeStats(games) });
});

app.get('/api/users', async (req: Request, res: Response) => {
  if (!(await userFromCookie(req.headers.cookie))) return void res.status(401).json({ error: 'Giriş yap' });
  const [users, games] = await Promise.all([store.listUsers(), store.listGames()]);
  const count = new Map<string, { games: number; kink: number }>();
  for (const g of games)
    for (const p of g.players) {
      const c = count.get(p.userId) ?? { games: 0, kink: 0 };
      c.games++;
      if (p.title === 'Kink') c.kink++;
      count.set(p.userId, c);
    }
  res.json({ users: users.map((u) => ({ ...u, ...(count.get(u.id) ?? { games: 0, kink: 0 }) })) });
});

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(join(dist, 'index.html')));
}

// ---------- Canlı oyun ----------

type Ack = (res: { ok: true; code?: string } | { ok: false; error: string }) => void;

interface Session {
  user: User;
  code: string | null;
}

io.use(async (socket, next) => {
  const user = await userFromCookie(socket.handshake.headers.cookie);
  if (!user) return next(new Error('Giriş yapmalısın'));
  (socket.data as Session) = { user, code: null };
  next();
});

/** Odadaki herkese kendi görünümünü gönderir, sıra bottaysa onun hamlesini zamanlar. */
async function broadcast(room: Room) {
  syncBidClock(room);
  const sockets = await io.in(room.code).fetchSockets();
  for (const s of sockets) s.emit('room:state', viewFor(room, (s.data as Session).user.id));
  scheduleBot(room);
  scheduleBidClock(room);
}

// ---------- İhale süresi ----------
// Sıradaki insan oyuncu 10 sn içinde ihale/söz söylemezse sunucu onun adına pas geçer.
const bidTimers = new Map<string, NodeJS.Timeout>();

function scheduleBidClock(room: Room) {
  const old = bidTimers.get(room.code);
  if (old) clearTimeout(old);
  bidTimers.delete(room.code);
  const clock = room.bidClock;
  if (!clock) return;
  bidTimers.set(
    room.code,
    setTimeout(async () => {
      bidTimers.delete(room.code);
      try {
        const { moved, finished } = bidTimeout(room);
        if (!moved) return;
        await saveIfFinished(room, finished);
        await broadcast(room);
      } catch (e) {
        console.error('Süre dolunca ihale yapılamadı', e);
      }
    }, Math.max(0, clock.deadline - Date.now()) + 50),
  );
}

// ---------- Botlar ----------
// Botlar sunucuda oynar. Hamleler insan gibi biraz beklenerek yapılır; masada bağlı
// insan kalmazsa botlar da durur, biri dönünce kaldıkları yerden devam ederler.
const botTimers = new Map<string, NodeJS.Timeout>();

function botDelay(room: Room): number {
  const h = room.match!.hand;
  if (h.phase === 'bidding' && h.bids.every((b) => b === null)) return 3800; // karma animasyonu
  if (h.phase === 'playing' && h.current && h.current.plays.length === 0 && h.tricks.length === 0 && h.taken.length > 0) return 2800; // açılan gömü görünsün
  if (h.phase === 'playing' && h.current && h.current.plays.length === 0 && h.tricks.length > 0) return 1600; // el toplanırken beklesinler
  return 900;
}

function scheduleBot(room: Room) {
  if (botTimers.has(room.code) || !room.match || room.finishedAt) return;
  const turnId = room.seats[controllerOf(room.match.hand, room.match.hand.turn)];
  if (!turnId || !room.players.get(turnId)?.bot) return;
  const humanHere = room.seats.some((id) => id && !room.players.get(id)?.bot && room.players.get(id)?.connected);
  if (!humanHere) return;
  botTimers.set(
    room.code,
    setTimeout(async () => {
      botTimers.delete(room.code);
      try {
        const { moved, finished } = botStep(room);
        if (!moved) return;
        await saveIfFinished(room, finished);
        await broadcast(room);
      } catch (e) {
        console.error('Bot hamlesi yapılamadı', e);
      }
    }, botDelay(room)),
  );
}

async function handle(ack: Ack | undefined, fn: () => Promise<Room | void> | Room | void) {
  try {
    const room = await fn();
    if (room) await broadcast(room);
    ack?.({ ok: true, code: room?.code });
  } catch (e) {
    if (e instanceof RoomError || e instanceof RuleError) ack?.({ ok: false, error: e.message });
    else {
      console.error(e);
      ack?.({ ok: false, error: 'Sunucu hatası' });
    }
  }
}

async function saveIfFinished(room: Room, finished: boolean) {
  if (!finished) return;
  if (hasBots(room)) return; // botlu oyunlar istatistiklere yazılmaz
  try {
    await store.saveGame(gameRecord(room, randomUUID()));
  } catch (e) {
    console.error('Oyun kaydedilemedi', e);
  }
}

io.on('connection', (socket: Socket) => {
  const session = socket.data as Session;
  const me = () => ({ id: session.user.id, name: session.user.username, connected: true });

  const leaveCurrent = async () => {
    if (!session.code) return;
    const code = session.code;
    session.code = null;
    await socket.leave(code);
    try {
      const room = getRoom(code);
      leaveRoom(room, session.user.id);
      await broadcast(room);
    } catch {
      /* oda yok */
    }
  };

  const enter = async (room: Room) => {
    if (session.code && session.code !== room.code) await leaveCurrent();
    joinRoom(room, me());
    session.code = room.code;
    await socket.join(room.code);
    return room;
  };

  socket.on('room:create', (p: { variant: Variant }, ack: Ack) =>
    handle(ack, () => enter(createRoom(me(), p?.variant))),
  );

  socket.on('room:join', (p: { code: string }, ack: Ack) =>
    handle(ack, () => enter(getRoom(String(p?.code ?? '').trim()))),
  );

  socket.on('room:leave', (_p: unknown, ack: Ack) => handle(ack, leaveCurrent));

  const inRoom = (fn: (room: Room) => unknown) => async () => {
    if (!session.code) throw new RoomError('Odada değilsin');
    const room = getRoom(session.code);
    await fn(room);
    return room;
  };

  socket.on('room:sit', (p: { seat: number }, ack: Ack) => handle(ack, inRoom((r) => sit(r, session.user.id, Number(p?.seat)))));
  socket.on('room:stand', (_p: unknown, ack: Ack) => handle(ack, inRoom((r) => stand(r, session.user.id))));
  socket.on('room:target', (p: { target: number }, ack: Ack) => handle(ack, inRoom((r) => setTarget(r, session.user.id, p?.target))));
  socket.on('room:hands', (p: { hands: number }, ack: Ack) => handle(ack, inRoom((r) => setHands(r, session.user.id, p?.hands))));
  socket.on('room:addBot', (p: { seat?: number }, ack: Ack) =>
    handle(ack, inRoom((r) => addBot(r, session.user.id, p?.seat === undefined ? undefined : Number(p.seat)))),
  );
  socket.on('room:removeBot', (p: { seat: number }, ack: Ack) =>
    handle(ack, inRoom((r) => removeBot(r, session.user.id, Number(p?.seat)))),
  );
  socket.on('room:chat', (p: { text: string }, ack: Ack) => handle(ack, inRoom((r) => sendChat(r, session.user.id, p?.text))));
  socket.on('rooms:list', (_p: unknown, ack: (tables: unknown) => void) => {
    if (typeof ack === 'function') ack(listTables());
  });
  socket.on('room:ready', (p: { ready: boolean }, ack: Ack) =>
    handle(ack, inRoom((r) => setReady(r, session.user.id, !!p?.ready))),
  );
  socket.on('game:action', (a: Action, ack: Ack) =>
    handle(ack, inRoom((r) => saveIfFinished(r, act(r, session.user.id, a)))),
  );

  socket.on('disconnect', () => {
    if (!session.code) return;
    try {
      const room = getRoom(session.code);
      const p = room.players.get(session.user.id);
      if (p) p.connected = false;
      void broadcast(room);
    } catch {
      /* oda yok */
    }
  });
});

const port = Number(process.env.PORT ?? 3001);
http.listen(port, () => console.log(`Batakhane sunucusu http://localhost:${port}`));
