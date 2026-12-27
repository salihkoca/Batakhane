// Oda yönetimi: oyuncular, koltuklar, oyun durumu ve her oyuncuya özel görünüm.
// Socket bağımlılığı yoktur, böylece test edilebilir.

import { Card, Suit } from '../src/cards';
import {
  Bid,
  BidRange,
  bidRange,
  HandState,
  Phase,
  SpecialEvent,
  Trick,
  VARIANTS,
  Variant,
  bury,
  chooseTrump,
  legalPlays,
  placeBid,
  playCard,
  dummyOf,
  controllerOf,
} from '../src/engine';
import { HandResult, MatchState, StandingRow, advance, createMatch, standings } from '../src/match';
import { botAction } from '../src/bot';
import type { GameRecord } from './store';

export interface Player {
  id: string;
  name: string;
  connected: boolean;
  bot?: boolean;
}

/** İhale/söz için süre (ms). Süre dolunca pas geçilir; pas geçemeyen en düşük ihaleyi söyler. */
export const BID_MS = 10_000;
/** El başında karma ve dağıtım animasyonu (istemcideki SHUFFLE_MS ile aynı). */
export const DEAL_MS = 3_400;

const BOT_NAMES = ['Bot Rıza', 'Bot Cemil', 'Bot Nuri', 'Bot Hayri'];
export const isBot = (room: Room, id: string | null) => !!id && !!room.players.get(id)?.bot;
export const hasBots = (room: Room) => room.seats.some((id) => isBot(room, id));

export interface Room {
  code: string;
  variant: Variant;
  handsTotal: number;
  /** Puanlı oyun hedefi (75, 100, 120). null ise el sayılı oyun. */
  targetScore: number | null;
  hostId: string;
  players: Map<string, Player>;
  seats: (string | null)[];
  match: MatchState | null;
  /** Son tamamlanan el (sonraki ele geçilince de ekranda gösterilir). */
  lastTrick: Trick | null;
  /** Bu oyunda şimdiye kadar çıkan özel kartlar (tüm eller). */
  specialLog: (SpecialEvent & { handNo: number })[];
  finishedAt: number | null;
  /** "Hazır" diyen oyuncular. Masadaki herkes hazır olunca oyun başlar. */
  ready: Set<string>;
  /** Oda sohbeti (son mesajlar). */
  chat: ChatMessage[];
  createdAt: number;
  /** İhale süresi: sıradaki insan oyuncunun ne zamana kadar ihale/söz söylemesi gerektiği. */
  bidClock?: { key: string; deadline: number } | null;
}

export interface ChatMessage {
  id: number;
  playerId: string;
  name: string;
  text: string;
  at: number;
}

const CHAT_KEEP = 100;
const CHAT_MAX_LEN = 300;
let chatSeq = 0;

export type Action =
  | { type: 'bid'; bid: Bid }
  | { type: 'bury'; cards: Card[] }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; card: Card };

export class RoomError extends Error {}

const rooms = new Map<string, Room>();

export const HAND_OPTIONS = [1, 3, 5, 7, 9, 11];
export const TARGET_OPTIONS = [75, 100, 120];
export const DEFAULT_ROOM_HANDS = 11;

function clampHands(n: unknown): number {
  return Math.max(1, Math.min(60, Math.floor(Number(n)) || DEFAULT_ROOM_HANDS));
}

const running = (room: Room) => !!room.match && !room.finishedAt;

function newCode(): string {
  const letters = 'ABCDEFGHJKLMNPRSTUVYZ';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += letters[Math.floor(Math.random() * letters.length)];
    if (!rooms.has(c)) return c;
  }
}

export function getRoom(code: string): Room {
  const r = rooms.get(code.toUpperCase());
  if (!r) throw new RoomError('Oda bulunamadı');
  return r;
}

export function createRoom(host: Player, variant: Variant, handsTotal = DEFAULT_ROOM_HANDS): Room {
  if (!VARIANTS[variant]) throw new RoomError('Bilinmeyen oyun');
  const hands = clampHands(handsTotal);
  const room: Room = {
    code: newCode(),
    variant,
    handsTotal: hands,
    targetScore: null,
    hostId: host.id,
    players: new Map([[host.id, host]]),
    seats: Array(VARIANTS[variant].players).fill(null),
    match: null,
    lastTrick: null,
    specialLog: [],
    finishedAt: null,
    ready: new Set(),
    chat: [],
    createdAt: Date.now(),
  };
  room.seats[0] = host.id;
  rooms.set(room.code, room);
  return room;
}

export function joinRoom(room: Room, player: Player): void {
  const existing = room.players.get(player.id);
  if (existing) {
    existing.connected = true;
    existing.name = player.name || existing.name;
    return;
  }
  room.players.set(player.id, player);
  if (!room.match) {
    const free = room.seats.indexOf(null);
    if (free >= 0) room.seats[free] = player.id;
  }
}

export function sit(room: Room, playerId: string, seat: number): void {
  if (room.match && !room.finishedAt) throw new RoomError('Oyun sürerken yer değiştirilemez');
  if (seat < 0 || seat >= room.seats.length) throw new RoomError('Geçersiz koltuk');
  if (room.seats[seat] && room.seats[seat] !== playerId) throw new RoomError('Koltuk dolu');
  const old = room.seats.indexOf(playerId);
  if (old >= 0) room.seats[old] = null;
  room.seats[seat] = playerId;
  room.ready.delete(playerId);
}

export function stand(room: Room, playerId: string): void {
  if (room.match && !room.finishedAt) throw new RoomError('Oyun sürerken kalkılamaz');
  const old = room.seats.indexOf(playerId);
  if (old >= 0) room.seats[old] = null;
  room.ready.delete(playerId);
}

/** Odadan çıkar. Oyun sürerken masadaki oyuncu sadece "bağlı değil" olur, koltuğu korunur. */
export function leaveRoom(room: Room, playerId: string): void {
  const p = room.players.get(playerId);
  if (!p) return;
  if (running(room) && room.seats.includes(playerId)) {
    p.connected = false;
    return;
  }
  room.players.delete(playerId);
  room.ready.delete(playerId);
  const seat = room.seats.indexOf(playerId);
  if (seat >= 0) room.seats[seat] = null;
  const humans = [...room.players.values()].filter((x) => !x.bot);
  if (humans.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === playerId) room.hostId = humans[0].id;
}

export function setHands(room: Room, playerId: string, hands: unknown): void {
  if (playerId !== room.hostId) throw new RoomError('El sayısını sadece odayı açan değiştirebilir');
  if (running(room)) throw new RoomError('Oyun sürerken değiştirilemez');
  room.handsTotal = clampHands(hands);
  room.targetScore = null;
}

/** Puanlı oyun: 75, 100 ya da 120 puana ilk ulaşan kazanır. */
export function setTarget(room: Room, playerId: string, target: unknown): void {
  if (playerId !== room.hostId) throw new RoomError('Oyun türünü sadece odayı açan değiştirebilir');
  if (running(room)) throw new RoomError('Oyun sürerken değiştirilemez');
  const t = Number(target);
  if (!TARGET_OPTIONS.includes(t)) throw new RoomError('Geçersiz puan');
  room.targetScore = t;
}

/** Sohbete mesaj yazar. Odada olan herkes (izleyenler de) yazabilir. */
export function sendChat(room: Room, playerId: string, text: unknown): void {
  const p = room.players.get(playerId);
  if (!p) throw new RoomError('Odada değilsin');
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LEN);
  if (!clean) throw new RoomError('Boş mesaj gönderilemez');
  const now = Date.now();
  const recent = room.chat.filter((m) => m.playerId === playerId && now - m.at < 5000).length;
  if (recent >= 5) throw new RoomError('Biraz yavaş, çok hızlı yazıyorsun');
  room.chat.push({ id: ++chatSeq, playerId, name: p.name, text: clean, at: now });
  if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
}

export interface OpenTable {
  code: string;
  variant: Variant;
  host: string;
  players: string[];
  seats: number;
  free: number;
  bots: number;
  playing: boolean;
  handNo: number;
  handsTotal: number;
  targetScore: number | null;
  createdAt: number;
}

/** Lobide gösterilen masalar: içinde bağlı en az bir insan olan bütün odalar. */
export function listTables(): OpenTable[] {
  const out: OpenTable[] = [];
  for (const room of rooms.values()) {
    const humans = [...room.players.values()].filter((x) => !x.bot && x.connected);
    if (humans.length === 0) continue;
    const seatedNames = room.seats.filter(Boolean).map((id) => room.players.get(id!)!.name);
    out.push({
      code: room.code,
      variant: room.variant,
      host: room.players.get(room.hostId)?.name ?? '',
      players: seatedNames,
      seats: room.seats.length,
      free: room.seats.filter((x) => x === null).length,
      bots: room.seats.filter((id) => isBot(room, id)).length,
      playing: running(room),
      handNo: room.match ? (room.targetScore ? room.match.handNo + 1 : Math.min(room.match.handNo + 1, room.handsTotal)) : 0,
      handsTotal: room.handsTotal,
      targetScore: room.targetScore,
      createdAt: room.createdAt,
    });
  }
  // Önce katılınabilir masalar, sonra en yeniler
  return out.sort((a, b) => Number(a.playing || a.free === 0) - Number(b.playing || b.free === 0) || b.createdAt - a.createdAt);
}

/** Odayı açan boş bir koltuğa bot oturtur. */
export function addBot(room: Room, playerId: string, seat?: number): void {
  if (playerId !== room.hostId) throw new RoomError('Bot ekleyebilmek için odayı açan sen olmalısın');
  if (running(room)) throw new RoomError('Oyun sürerken bot eklenemez');
  const free = seat !== undefined && room.seats[seat] === null ? seat : room.seats.indexOf(null);
  if (free < 0) throw new RoomError('Boş koltuk yok');
  const used = new Set([...room.players.values()].map((x) => x.name));
  const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${free + 1}`;
  const id = `bot:${room.code}:${free}:${Date.now()}`;
  room.players.set(id, { id, name, connected: true, bot: true });
  room.seats[free] = id;
}

/** Odayı açan bir botu masadan kaldırır. */
export function removeBot(room: Room, playerId: string, seat: number): void {
  if (playerId !== room.hostId) throw new RoomError('Botu sadece odayı açan kaldırabilir');
  if (running(room)) throw new RoomError('Oyun sürerken bot kaldırılamaz');
  const id = room.seats[seat];
  if (!isBot(room, id)) throw new RoomError('Bu koltukta bot yok');
  room.seats[seat] = null;
  room.players.delete(id!);
}

/** Sıra bir bottaysa onun hamlesini yapar. Hamle yapıldıysa true döner. */
export function botStep(room: Room): { moved: boolean; finished: boolean } {
  const m = room.match;
  if (!m || room.finishedAt) return { moved: false, finished: false };
  const id = room.seats[controllerOf(m.hand, m.hand.turn)];
  if (!isBot(room, id)) return { moved: false, finished: false };
  return { moved: true, finished: act(room, id!, botAction(m.hand, m.hand.turn)) };
}

/**
 * İhale süresini sıradaki oyuncuya göre günceller. İhale aşamasında sıra bir insandaysa
 * yeni sıra için 10 sn başlatır (elin ilk ihalesinde dağıtım animasyonu kadar fazladan).
 * Sıra değişmediyse süreyi olduğu gibi bırakır.
 */
export function syncBidClock(room: Room, now = Date.now()): void {
  const m = room.match;
  const h = m?.hand;
  if (!m || !h || room.finishedAt || h.phase !== 'bidding' || isBot(room, room.seats[h.turn])) {
    room.bidClock = null;
    return;
  }
  const key = `${m.handNo}:${h.turn}:${JSON.stringify(h.bids)}`;
  if (room.bidClock?.key === key) return;
  const first = h.bids.every((b) => b === null);
  room.bidClock = { key, deadline: now + BID_MS + (first ? DEAL_MS : 0) };
}

/** Süre dolduysa sıradaki oyuncu adına pas geçer (pas geçemiyorsa en düşük ihaleyi söyler). */
export function bidTimeout(room: Room, now = Date.now()): { moved: boolean; finished: boolean } {
  const m = room.match;
  const h = m?.hand;
  const clock = room.bidClock;
  if (!m || !h || !clock || now < clock.deadline || h.phase !== 'bidding') return { moved: false, finished: false };
  if (clock.key !== `${m.handNo}:${h.turn}:${JSON.stringify(h.bids)}`) return { moved: false, finished: false };
  const id = room.seats[h.turn];
  if (!id) return { moved: false, finished: false };
  const r = bidRange(h, h.turn);
  room.bidClock = null;
  return { moved: true, finished: act(room, id, { type: 'bid', bid: r.canPass ? 'pass' : r.min }) };
}

/** Hazır / hazır değil. Masadaki herkes hazır olunca oyun başlar; başladıysa true döner. */
export function setReady(room: Room, playerId: string, ready: boolean): boolean {
  if (running(room)) throw new RoomError('Oyun zaten sürüyor');
  if (!room.seats.includes(playerId)) throw new RoomError('Önce masaya otur');
  if (ready) room.ready.add(playerId);
  else room.ready.delete(playerId);
  if (room.seats.every((id) => id !== null && (room.ready.has(id) || isBot(room, id)))) {
    startGame(room);
    return true;
  }
  return false;
}

export function startGame(room: Room): void {
  if (running(room)) throw new RoomError('Oyun zaten sürüyor');
  if (room.seats.some((s) => s === null)) throw new RoomError('Bütün koltuklar dolmalı');
  const names = room.seats.map((id) => room.players.get(id!)!.name);
  room.match = createMatch(room.variant, names, room.handsTotal, Math.random, room.targetScore);
  room.lastTrick = null;
  room.specialLog = [];
  room.finishedAt = null;
  room.ready.clear();
}

/** Oyuncunun hamlesini uygular. Oyun bitince true döner. */
export function act(room: Room, playerId: string, action: Action): boolean {
  const m = room.match;
  if (!m || room.finishedAt) throw new RoomError('Oyun başlamadı');
  const seat = room.seats.indexOf(playerId);
  if (seat < 0) throw new RoomError('Masada değilsin');

  let h: HandState = m.hand;
  switch (action.type) {
    case 'bid':
      h = placeBid(h, seat, action.bid);
      break;
    case 'bury':
      h = bury(h, seat, action.cards);
      break;
    case 'trump':
      h = chooseTrump(h, seat, action.suit);
      break;
    case 'play': {
      const before = h.tricks.length;
      // Eşli ya: açık eşin sırasında kartı ihaleyi alan seçer; açık eş kendisi oynayamaz.
      const dummy = dummyOf(h);
      if (dummy !== null && seat === dummy) throw new RoomError('Kartlarını eşin oynuyor');
      const actor = dummy !== null && h.turn === dummy && seat === h.bidder ? dummy : seat;
      h = playCard(h, actor, action.card);
      if (h.tricks.length > before) {
        room.lastTrick = h.tricks[h.tricks.length - 1];
        for (const e of h.specials.slice(m.hand.specials.length)) room.specialLog.push({ ...e, handNo: m.handNo });
      }
      break;
    }
    default:
      throw new RoomError('Bilinmeyen hamle');
  }
  room.match = advance(m, h);
  if (room.match.finished) {
    room.finishedAt = Date.now();
    return true;
  }
  return false;
}

/** Biten oyunun kalıcı kaydı. */
export function gameRecord(room: Room, id: string): GameRecord {
  const m = room.match!;
  const teams = VARIANTS[room.variant].teams;
  return {
    id,
    variant: room.variant,
    playedAt: room.finishedAt ?? Date.now(),
    hands: m.results.length,
    players: standings(m).map((r) => ({
      userId: room.seats[r.player]!,
      username: r.name,
      seat: r.player,
      total: r.total,
      rank: r.rank,
      title: r.title,
      team: teams ? (r.player % 2 === 0 ? 'A' : 'B') : null,
      tricks: r.tricks,
      bacagaIsYazdi: r.bacagaIsYazdi,
      kiziniSiktirdi: r.kiziniSiktirdi,
    })),
  };
}

// ---------- Oyuncuya özel görünüm (başkalarının kartları gizli) ----------

export interface SeatView {
  seat: number;
  playerId: string | null;
  name: string | null;
  connected: boolean;
  ready: boolean;
  bot: boolean;
  cardCount: number;
  bid: Bid | null;
  tricksWon: number;
  total: number;
}

export interface RoomView {
  code: string;
  variant: Variant;
  handsTotal: number;
  targetScore: number | null;
  hostId: string;
  me: string;
  mySeat: number;
  spectators: string[];
  seats: SeatView[];
  started: boolean;
  finished: boolean;
  game: null | {
    handNo: number;
    dealer: number;
    phase: Phase;
    turn: number;
    trump: Suit | null;
    trumpBroken: boolean;
    highBid: number | null;
    bidder: number | null;
    currentTrick: Trick | null;
    lastTrick: Trick | null;
    myHand: Card[];
    legal: Card[];
    /** Eşli ya: kartları açık oynanan eş (ihaleyi alanın eşi), yoksa null. */
    dummy: number | null;
    /** Açık eşin kartları (herkese görünür). */
    dummyHand: Card[];
    /** Sıradaki kartı oynayacak koltuk (açık eşin sırasında ihaleyi alan). */
    actor: number;
    bidRange: BidRange | null;
    /** İhale süresinden kalan (ms), bu görünüm hazırlandığı anda. Süre yoksa null. */
    bidMsLeft: number | null;
    buried: Card[];
    /** Yerde kapalı duran gömü kartı sayısı. */
    kittyCount: number;
    /** Gömmeli: koz söylendikten sonra açılıp ihaleyi alana geçen gömü kartları (herkese açık). */
    taken: Card[];
    results: HandResult[];
    specials: (SpecialEvent & { handNo: number })[];
  };
  standings: StandingRow[] | null;
  chat: ChatMessage[];
}

export function viewFor(room: Room, playerId: string): RoomView {
  const m = room.match;
  const h = m?.hand;
  const mySeat = room.seats.indexOf(playerId);
  const seated = new Set(room.seats.filter(Boolean));
  return {
    code: room.code,
    variant: room.variant,
    handsTotal: room.handsTotal,
    targetScore: room.targetScore,
    hostId: room.hostId,
    me: playerId,
    mySeat,
    spectators: [...room.players.values()].filter((p) => !seated.has(p.id)).map((p) => p.name),
    seats: room.seats.map((id, seat) => {
      const p = id ? room.players.get(id) : undefined;
      return {
        seat,
        playerId: id,
        name: p?.name ?? null,
        connected: p?.connected ?? false,
        ready: id ? room.ready.has(id) || isBot(room, id) : false,
        bot: isBot(room, id),
        cardCount: h ? h.hands[seat].length : 0,
        bid: h ? h.bids[seat] : null,
        tricksWon: h ? h.tricksWon[seat] : 0,
        total: m ? m.totals[seat] : 0,
      };
    }),
    started: !!m,
    finished: !!room.finishedAt,
    game:
      m && h
        ? {
            handNo: m.handNo,
            dealer: h.dealer,
            phase: h.phase,
            turn: h.turn,
            trump: h.phase === 'bidding' && !VARIANTS[room.variant].fixedTrump ? null : h.trump,
            trumpBroken: h.trumpBroken,
            highBid: h.highBid,
            bidder: h.bidder,
            currentTrick: h.current,
            lastTrick: room.lastTrick,
            myHand: mySeat >= 0 ? h.hands[mySeat] : [],
            legal:
              mySeat >= 0 && controllerOf(h, h.turn) === mySeat && h.phase === 'playing' ? legalPlays(h, h.turn)
              : mySeat >= 0 && h.turn === mySeat && dummyOf(h) !== mySeat ? legalPlays(h, mySeat) : [],
            dummy: dummyOf(h),
            dummyHand: dummyOf(h) !== null ? h.hands[dummyOf(h)!] : [],
            actor: controllerOf(h, h.turn),
            bidRange: mySeat >= 0 && h.turn === mySeat && h.phase === 'bidding' ? bidRange(h, mySeat) : null,
            bidMsLeft: room.bidClock ? Math.max(0, room.bidClock.deadline - Date.now()) : null,
            buried: mySeat >= 0 && mySeat === h.bidder ? h.buried : [],
            kittyCount: h.kitty.length,
            // Gömmeli: koz söylendikten sonra açılan gömü herkese görünür.
            taken: h.taken ?? [],
            results: m.results,
            specials: room.specialLog,
          }
        : null,
    standings: m ? standings(m) : null,
    chat: room.chat.slice(-50),
  };
}

export function _resetRooms() {
  rooms.clear();
}
