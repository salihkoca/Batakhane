// Bot oyuncu: ihale/söz, gömü, koz ve kart seçimi için basit ama mantıklı kurallar.
// Saf fonksiyonlar; sadece oyuncunun kendi görebileceği bilgileri kullanır
// (kendi eli, masada açılmış kartlar, verilen sözler).

import { Card, SUITS, Suit } from './cards';
import { Bid, HandState, VARIANTS, bidRange, legalPlays, teamOf, winningPlay } from './engine';

export type BotAction =
  | { type: 'bid'; bid: Bid }
  | { type: 'bury'; cards: Card[] }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; card: Card };

const bySuit = (hand: Card[], s: Suit) => hand.filter((c) => c.suit === s).sort((a, b) => b.rank - a.rank);

/** Bu el ve bu kozla kabaca kaç el alınır. */
export function estimateTricks(hand: Card[], trump: Suit | null): number {
  let est = 0;
  const trumpLen = trump ? bySuit(hand, trump).length : 0;
  let shortSuitBonus = 0;
  for (const s of SUITS) {
    const cards = bySuit(hand, s);
    const len = cards.length;
    const has = (r: number) => cards.some((c) => c.rank === r);
    if (s === trump) {
      est += (has(14) ? 1 : 0) + (has(13) ? (len >= 2 ? 0.9 : 0.4) : 0) + (has(12) ? (len >= 3 ? 0.7 : 0.2) : 0);
      est += has(11) && len >= 4 ? 0.4 : 0;
      est += Math.max(0, len - 3) * 0.85;
    } else {
      est += (has(14) ? 0.95 : 0) + (has(13) ? (len >= 2 ? 0.7 : 0.15) : 0) + (has(12) && len >= 3 ? 0.35 : 0);
      if (trump && len <= 1) shortSuitBonus += (2 - len) * 0.55;
    }
  }
  // Kozla kesme: kısa renkler, ancak yeterince koz varsa işe yarar.
  if (trumpLen >= 3) est += Math.min(shortSuitBonus, (trumpLen - 2) * 0.7);
  return est;
}

function bestTrump(hand: Card[]): { suit: Suit; est: number } {
  let best = { suit: SUITS[0], est: -1 };
  for (const s of SUITS) {
    const est = estimateTricks(hand, s) + bySuit(hand, s).length * 0.01; // eşitlikte uzun renk
    if (est > best.est) best = { suit: s, est };
  }
  return best;
}

function decideBid(h: HandState, seat: number): Bid {
  const cfg = VARIANTS[h.variant];
  const range = bidRange(h, seat);
  const hand = h.hands[seat];
  if (!cfg.auction) {
    const est = estimateTricks(hand, cfg.fixedTrump);
    return Math.max(range.min, Math.min(range.max, Math.round(est)));
  }
  let est = bestTrump(hand).est;
  if (cfg.kitty) est += 2.6; // gömüden gelecek kartlar ve 16 kartlık uzun eller
  if (cfg.teams) {
    const partnerBid = h.bids[(seat + 2) % h.n];
    est += typeof partnerBid === 'number' ? 4.2 : 3.2; // eşin katkısı
  }
  const can = Math.floor(est + 0.25);
  return can >= range.min ? range.min : range.canPass ? 'pass' : range.min;
}

function decideBury(h: HandState, seat: number): Card[] {
  const hand = h.hands[seat];
  const need = VARIANTS[h.variant].kitty;
  const trump = bestTrump(hand).suit;
  const len = (s: Suit) => hand.filter((c) => c.suit === s).length;
  const pool = hand
    .filter((c) => c.suit !== trump && c.rank !== 14)
    .sort((a, b) => len(a.suit) - len(b.suit) || a.rank - b.rank);
  const rest = hand.filter((c) => !pool.includes(c)).sort((a, b) => a.rank - b.rank);
  return [...pool, ...rest].slice(0, need);
}

const beats = (plays: { player: number; card: Card }[], seat: number, card: Card, trump: Suit | null) =>
  winningPlay([...plays, { player: seat, card }], trump).player === seat;

function decidePlay(h: HandState, seat: number): Card {
  const legal = legalPlays(h, seat);
  const hand = h.hands[seat];
  const trump = h.trump;
  const cfg = VARIANTS[h.variant];
  const plays = h.current!.plays;
  const low = (cs: Card[]) => cs.slice().sort((a, b) => (a.suit === trump ? 1 : 0) - (b.suit === trump ? 1 : 0) || a.rank - b.rank)[0];
  const high = (cs: Card[]) => cs.slice().sort((a, b) => b.rank - a.rank)[0];

  // Açılmış kartlar: elimdekilerle birlikte, bir kartın renginde en büyük olup olmadığını bilmek için.
  const gone = new Set<string>();
  for (const t of h.tricks) for (const p of t.plays) gone.add(p.card.suit + p.card.rank);
  for (const p of plays) gone.add(p.card.suit + p.card.rank);
  for (const c of hand) gone.add(c.suit + c.rank);
  const isMaster = (c: Card) => {
    for (let r = c.rank + 1; r <= 14; r++) if (!gone.has(c.suit + r)) return false;
    return true;
  };
  const trumpsOut = trump ? 13 - [...gone].filter((k) => k[0] === trump).length : 0;

  // Koz maça'da sözünü tamamladıysan fazla el almamaya çalış.
  const soz = h.bids[seat];
  const wantLose = !cfg.auction && typeof soz === 'number' && h.tricksWon[seat] >= soz;

  if (plays.length === 0) {
    if (wantLose) return low(legal);
    const myTeamBid =
      h.bidder !== null && (h.bidder === seat || (cfg.teams && teamOf(h.bidder) === teamOf(seat)));
    const masterTrumps = legal.filter((c) => c.suit === trump && isMaster(c));
    if (myTeamBid && trumpsOut > 0 && masterTrumps.length) return high(masterTrumps);
    const masters = legal.filter((c) => c.suit !== trump && isMaster(c));
    if (masters.length) return high(masters);
    // En uzun koz dışı rengin en küçüğü
    const nonTrump = legal.filter((c) => c.suit !== trump);
    const pool = nonTrump.length ? nonTrump : legal;
    const longest = SUITS.map((s) => pool.filter((c) => c.suit === s)).sort((a, b) => b.length - a.length)[0];
    return low(longest.length ? longest : pool);
  }

  const winning = legal.filter((c) => beats(plays, seat, c, trump));
  const losing = legal.filter((c) => !winning.includes(c));
  const last = plays.length === h.n - 1;

  if (wantLose) return losing.length ? high(losing) : high(legal);

  const cur = winningPlay(plays, trump);
  const partnerWins = cfg.teams && teamOf(cur.player) === teamOf(seat);
  if (partnerWins && (last || isMaster(cur.card) || cur.card.suit === trump)) return low(losing.length ? losing : legal);

  if (winning.length) {
    const sure = winning.filter((c) => isMaster(c) || (c.suit === trump && plays[0].card.suit !== trump));
    if (last) return low(winning);
    if (sure.length) return low(sure);
    return low(winning);
  }
  return low(legal);
}

/** Sırası gelen bot ne yapar? */
export function botAction(h: HandState, seat: number): BotAction {
  switch (h.phase) {
    case 'bidding':
      return { type: 'bid', bid: decideBid(h, seat) };
    case 'burying':
      return { type: 'bury', cards: decideBury(h, seat) };
    case 'trump':
      return { type: 'trump', suit: bestTrump(h.hands[seat]).suit };
    default:
      return { type: 'play', card: decidePlay(h, seat) };
  }
}
