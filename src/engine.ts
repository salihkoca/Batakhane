// Tek bir elin (dağıtımdan son ele kadar) kural motoru.
// Tüm fonksiyonlar saftır: durumu değiştirmez, yeni durum döndürür.
// Kurallar: "Batakhane Oyun Kuralları" belgesi.

import { Card, KIZ, Rank, Suit, VALE, fullDeck, sameCard, shuffle } from './cards';

export type Variant = 'gommeli' | 'kozmaca' | 'esli';

export interface VariantConfig {
  players: number;
  cardsEach: number;
  kitty: number;
  minBid: number;
  maxBid: number;
  /** true: ihale var; false: herkes söz verir (koz maça). */
  auction: boolean;
  fixedTrump: Suit | null;
  teams: boolean;
  /**
   * Zoruncu: dağıtanın sağındaki oyuncu (ihaleye ilk o başlar).
   * İhaleli oyunlarda: kimse 8 ve üstü demezse ihale zoruncuya bu değerle (7) kalır.
   * Koz maça'da: zoruncunun sözü en az bu kadar (4) olmalı.
   */
  forcedBid: number;
  /** true: koz açılmadan da kozla başlanabilir (eşli). */
  leadTrumpAnytime: boolean;
}

export const VARIANTS: Record<Variant, VariantConfig> = {
  gommeli: { players: 3, cardsEach: 16, kitty: 4, minBid: 8, maxBid: 16, auction: true, fixedTrump: null, teams: false, forcedBid: 7, leadTrumpAnytime: false },
  kozmaca: { players: 4, cardsEach: 13, kitty: 0, minBid: 0, maxBid: 13, auction: false, fixedTrump: 'S', teams: false, forcedBid: 4, leadTrumpAnytime: false },
  esli: { players: 4, cardsEach: 13, kitty: 0, minBid: 8, maxBid: 13, auction: true, fixedTrump: null, teams: true, forcedBid: 7, leadTrumpAnytime: true },
};

export const VARIANT_NAMES: Record<Variant, string> = {
  gommeli: 'Ağır Gömmeli',
  kozmaca: 'Koz Maça',
  esli: 'Eşli ya',
};

export type Phase = 'bidding' | 'burying' | 'trump' | 'playing' | 'done' | 'redeal';
export type Bid = number | 'pass';

export interface Play {
  player: number;
  card: Card;
}

export interface Trick {
  leader: number;
  plays: Play[];
  winner?: number;
}

export type SpecialKind = 'bacagaIsYazdi' | 'kiziniSiktirdi';

export const SPECIAL_NAMES: Record<SpecialKind, string> = {
  bacagaIsYazdi: 'Bacağa İş Yazdı ya',
  kiziniSiktirdi: 'Offf Gızını Siktirtti',
};

export interface SpecialEvent {
  kind: SpecialKind;
  player: number;
  card: Card;
  trickIndex: number;
}

export interface HandState {
  variant: Variant;
  n: number;
  dealer: number;
  phase: Phase;
  turn: number;
  hands: Card[][];
  kitty: Card[];
  buried: Card[];
  /** Gömmeli: koz söylendikten sonra açılıp ihaleyi alana geçen gömü kartları. */
  taken: Card[];
  bids: (Bid | null)[];
  highBid: number | null;
  bidder: number | null;
  trump: Suit | null;
  trumpBroken: boolean;
  current: Trick | null;
  tricks: Trick[];
  tricksWon: number[];
  specials: SpecialEvent[];
}

export class RuleError extends Error {}

const next = (s: HandState, p: number) => (p + 1) % s.n;

export function teamOf(player: number): number {
  return player % 2; // 0 ve 2 bir takım, 1 ve 3 bir takım
}

/** Yeni el: kartları karıştırır ve dağıtır. Dağıtıcının sağındaki (sıradaki) oyuncu başlar. */
export function dealHand(variant: Variant, dealer: number, rng: () => number = Math.random): HandState {
  const cfg = VARIANTS[variant];
  const deck = shuffle(fullDeck(), rng);
  const hands: Card[][] = [];
  for (let i = 0; i < cfg.players; i++) hands.push(deck.slice(i * cfg.cardsEach, (i + 1) * cfg.cardsEach));
  const kitty = deck.slice(cfg.players * cfg.cardsEach);
  return startHand(variant, dealer, hands, kitty);
}

/** Verilen kartlarla el başlatır (testler için de kullanılır). */
export function startHand(variant: Variant, dealer: number, hands: Card[][], kitty: Card[] = []): HandState {
  const cfg = VARIANTS[variant];
  if (hands.length !== cfg.players) throw new RuleError(`${cfg.players} oyuncu gerekli`);
  return {
    variant,
    n: cfg.players,
    dealer,
    phase: 'bidding',
    turn: (dealer + 1) % cfg.players,
    hands: hands.map((h) => h.slice()),
    kitty: kitty.slice(),
    buried: [],
    taken: [],
    bids: Array(cfg.players).fill(null),
    highBid: null,
    bidder: null,
    trump: cfg.fixedTrump,
    trumpBroken: false,
    current: null,
    tricks: [],
    tricksWon: Array(cfg.players).fill(0),
    specials: [],
  };
}

function clone(s: HandState): HandState {
  return structuredClone(s);
}

function assertTurn(s: HandState, phase: Phase, player: number) {
  if (s.phase !== phase) throw new RuleError(`Şu an ${phase} aşaması değil (aşama: ${s.phase})`);
  if (s.turn !== player) throw new RuleError('Sıra sende değil');
}

function startPlay(s: HandState, leader: number) {
  s.phase = 'playing';
  s.turn = leader;
  s.current = { leader, plays: [] };
}

export interface BidRange {
  min: number;
  max: number;
  canPass: boolean;
  /** Bu oyuncu şu an zoruncu mu (pas geçemez / en az forcedBid). */
  forced: boolean;
}

/**
 * Eşli ya: ihaleyi alanın eşi "açık" oynar. Kartları oyun başlayınca herkese açılır,
 * onun sırası gelince kartını ihaleyi alan oyuncu seçer. Diğer oyunlarda null.
 */
export function dummyOf(s: HandState): number | null {
  if (s.variant !== 'esli' || s.bidder === null) return null;
  if (s.phase !== 'playing' && s.phase !== 'done') return null;
  return (s.bidder + 2) % s.n;
}

/** Bu koltuğun kartını kim oynar: açık eşin yerine ihaleyi alan, diğerleri kendisi. */
export function controllerOf(s: HandState, seat: number): number {
  return dummyOf(s) === seat ? s.bidder! : seat;
}

/** Zoruncu: dağıtanın sağındaki oyuncu. */
export function zoruncuOf(s: HandState): number {
  return (s.dealer + 1) % s.n;
}

/**
 * Sırası gelen oyuncunun söyleyebileceği ihale/söz aralığı.
 * İhaleli oyunlarda zoruncunun pas demesi "7 bende kalsın" demektir.
 */
export function bidRange(s: HandState, player: number): BidRange {
  const cfg = VARIANTS[s.variant];
  const zoruncu = player === zoruncuOf(s);
  if (!cfg.auction) {
    return { min: zoruncu ? cfg.forcedBid : cfg.minBid, max: cfg.maxBid, canPass: false, forced: zoruncu };
  }
  return { min: Math.max(cfg.minBid, (s.highBid ?? 0) + 1), max: cfg.maxBid, canPass: true, forced: zoruncu && s.highBid === null };
}

/** İhale (gömmeli, eşli) ya da söz (koz maça). */
export function placeBid(state: HandState, player: number, bid: Bid): HandState {
  assertTurn(state, 'bidding', player);
  const cfg = VARIANTS[state.variant];
  const s = clone(state);

  const range = bidRange(state, player);

  if (!cfg.auction) {
    if (bid === 'pass' || !Number.isInteger(bid) || bid < range.min || bid > range.max)
      throw new RuleError(
        range.forced ? `Zoruncu en az ${range.min} demek zorunda` : `Söz ${range.min} ile ${range.max} arasında olmalı`,
      );
    s.bids[player] = bid;
    if (s.bids.every((b) => b !== null)) startPlay(s, (s.dealer + 1) % s.n);
    else s.turn = next(s, player);
    return s;
  }

  if (bid === 'pass') {
    s.bids[player] = 'pass';
  } else {
    if (!Number.isInteger(bid) || bid > range.max) throw new RuleError(`İhale en fazla ${range.max} olabilir`);
    if (bid < range.min)
      throw new RuleError(s.highBid !== null ? `İhale ${s.highBid}'den büyük olmalı` : `İhale en az ${range.min} ile başlar`);
    s.bids[player] = bid;
    s.highBid = bid;
    s.bidder = player;
  }

  const passed = s.bids.filter((b) => b === 'pass').length;
  if (passed === s.n) {
    // Kimse 8 ve üstü demedi: ihale zoruncuya 7 ile kalır.
    s.bidder = zoruncuOf(s);
    s.highBid = cfg.forcedBid;
    s.bids[s.bidder] = cfg.forcedBid;
    finishAuction(s);
    return s;
  }
  if ((passed === s.n - 1 && s.bidder !== null) || s.highBid === cfg.maxBid) {
    finishAuction(s);
    return s;
  }
  let t = next(s, player);
  while (s.bids[t] === 'pass') t = next(s, t);
  s.turn = t;
  return s;
}

function finishAuction(s: HandState) {
  const bidder = s.bidder!;
  s.turn = bidder;
  if (s.kitty.length > 0) {
    // Önce kendi elinden gömer, gömüyü sonra alır (bkz. bury).
    s.phase = 'burying';
  } else {
    s.phase = 'trump';
  }
}

/** Gömmeli: ihaleyi alan önce elinden 4 kart gömer, sonra kozu söyler, en son yerdeki 4 gömü kartı açılıp ona geçer. */
export function bury(state: HandState, player: number, cards: Card[]): HandState {
  assertTurn(state, 'burying', player);
  const need = VARIANTS[state.variant].kitty;
  if (cards.length !== need) throw new RuleError(`${need} kart gömmelisin`);
  const s = clone(state);
  for (const c of cards) {
    const i = s.hands[player].findIndex((h) => sameCard(h, c));
    if (i < 0) throw new RuleError('Gömülen kart elinde yok');
    s.hands[player].splice(i, 1);
    s.buried.push(c);
  }
  // Gömdükten sonra kozu söyler; yerdeki gömü koz söylendikten sonra açılır (bkz. chooseTrump).
  s.phase = 'trump';
  return s;
}

/** İhaleyi alan kozu söyler ve ilk ele başlar. */
export function chooseTrump(state: HandState, player: number, suit: Suit): HandState {
  assertTurn(state, 'trump', player);
  const s = clone(state);
  s.trump = suit;
  if (s.kitty.length > 0) {
    // Gömmeli: koz söylendi, yerdeki gömü açılır ve ihaleyi alanın eline geçer.
    s.taken = s.kitty.slice();
    s.hands[player].push(...s.kitty);
    s.kitty = [];
  }
  startPlay(s, player);
  return s;
}

/** Elde şu an kazanan oyun. */
export function winningPlay(plays: Play[], trump: Suit | null): Play {
  const led = plays[0].card.suit;
  let best = plays[0];
  for (const p of plays.slice(1)) {
    const b = best.card;
    const c = p.card;
    const beats =
      (c.suit === trump && b.suit !== trump) || (c.suit === b.suit && c.rank > b.rank);
    if (beats && (c.suit === led || c.suit === trump)) best = p;
  }
  return best;
}

/** Oyuncunun şu an atabileceği kartlar. */
export function legalPlays(s: HandState, player: number): Card[] {
  if (s.phase !== 'playing' || !s.current) return [];
  const hand = s.hands[player];
  const trump = s.trump;
  const plays = s.current.plays;

  if (plays.length === 0) {
    if (s.trumpBroken || VARIANTS[s.variant].leadTrumpAnytime) return hand.slice();
    const nonTrump = hand.filter((c) => c.suit !== trump);
    return nonTrump.length ? nonTrump : hand.slice();
  }

  const led = plays[0].card.suit;
  const win = winningPlay(plays, trump).card;

  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) {
    if (win.suit === led) {
      const higher = follow.filter((c) => c.rank > win.rank);
      if (higher.length) return higher;
    }
    return follow;
  }

  const trumps = hand.filter((c) => c.suit === trump);
  if (trumps.length) {
    if (win.suit === trump) {
      const higher = trumps.filter((c) => c.rank > win.rank);
      if (higher.length) return higher;
    }
    return trumps;
  }
  return hand.slice();
}

export function playCard(state: HandState, player: number, card: Card): HandState {
  assertTurn(state, 'playing', player);
  if (!legalPlays(state, player).some((c) => sameCard(c, card))) throw new RuleError('Bu kartı atamazsın');
  const s = clone(state);
  const trick = s.current!;
  s.hands[player] = s.hands[player].filter((c) => !sameCard(c, card));
  trick.plays.push({ player, card });
  if (card.suit === s.trump) s.trumpBroken = true;

  if (trick.plays.length < s.n) {
    s.turn = next(s, player);
    return s;
  }

  // El tamamlandı
  const winner = winningPlay(trick.plays, s.trump);
  trick.winner = winner.player;
  s.tricksWon[winner.player]++;
  const trickIndex = s.tricks.length;
  const led = trick.plays[0].card.suit;

  if (winner.card.rank === VALE) {
    s.specials.push({ kind: 'bacagaIsYazdi', player: winner.player, card: winner.card, trickIndex });
  }
  for (const p of trick.plays) {
    const countsAsPlayed = p.card.suit === led || p.card.suit === s.trump; // çöpe atılan kız sayılmaz
    if (p.card.rank === KIZ && p.player !== winner.player && countsAsPlayed) {
      s.specials.push({ kind: 'kiziniSiktirdi', player: p.player, card: p.card, trickIndex });
    }
  }

  s.tricks.push(trick);
  if (s.hands.every((h) => h.length === 0)) {
    s.phase = 'done';
    s.current = null;
  } else {
    startPlay(s, winner.player);
  }
  return s;
}

/** Bittiğinde elin puanları (oyuncu başına). Eşli batakta iki takım arkadaşı aynı puanı alır. */
export function scoreHand(s: HandState): number[] {
  if (s.phase !== 'done') throw new RuleError('El bitmedi');
  const won = s.tricksWon;

  switch (s.variant) {
    case 'gommeli': {
      const bid = s.highBid!;
      return won.map((t, p) => {
        if (p === s.bidder) return t >= bid ? t : -bid;
        return t > 0 ? t : -bid;
      });
    }
    case 'kozmaca':
      return won.map((t, p) => {
        // Tam sözü tutturmak gerekir: fazla da alsan az da alsan batarsın.
        const soz = s.bids[p] as number;
        return t === soz ? soz * 10 : -soz * 10;
      });
    case 'esli': {
      const bid = s.highBid!;
      const bidTeam = teamOf(s.bidder!);
      const teamTricks = [won[0] + won[2], won[1] + won[3]];
      const teamScore = [0, 1].map((team) =>
        team === bidTeam ? (teamTricks[team] >= bid ? teamTricks[team] : -bid) : teamTricks[team],
      );
      return won.map((_, p) => teamScore[teamOf(p)]);
    }
  }
}

export type { Card, Rank, Suit };
