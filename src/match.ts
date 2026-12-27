// Bir oyunun (birden çok el) yönetimi, skor tablosu ve lakaplar.

import { HandState, SpecialKind, Variant, VARIANTS, dealHand, scoreHand, teamOf } from './engine';

export type Title = 'Kink' | 'Barnahçı' | 'Gavaşlayan';

export interface HandResult {
  dealer: number;
  bidder: number | null;
  bid: number | null;
  bids: (number | 'pass' | null)[];
  tricksWon: number[];
  scores: number[];
  specials: { kind: SpecialKind; player: number }[];
}

export interface MatchState {
  variant: Variant;
  players: string[];
  handsTotal: number;
  /** Puanlı oyun: biri (eşlide bir takım) bu puana ulaşınca oyun biter. null ise el sayısı kadar oynanır. */
  targetScore: number | null;
  handNo: number; // 0'dan başlar, tamamlanan el sayısı
  dealer: number;
  hand: HandState;
  results: HandResult[];
  totals: number[];
  finished: boolean;
}

export const DEFAULT_HANDS = 12;

export function createMatch(
  variant: Variant,
  players: string[],
  handsTotal = DEFAULT_HANDS,
  rng: () => number = Math.random,
  targetScore: number | null = null,
): MatchState {
  const n = VARIANTS[variant].players;
  if (players.length !== n) throw new Error(`${n} oyuncu gerekli`);
  return {
    variant,
    players: players.slice(),
    handsTotal,
    targetScore,
    handNo: 0,
    dealer: 0,
    hand: dealHand(variant, 0, rng),
    results: [],
    totals: Array(n).fill(0),
    finished: false,
  };
}

/**
 * El bittiyse (done) sonucu kaydeder ve sıradaki eli dağıtır.
 * Herkes pas dediyse (redeal) aynı dağıtıcıyla yeniden dağıtır, el sayılmaz.
 */
export function advance(m: MatchState, hand: HandState, rng: () => number = Math.random): MatchState {
  const s: MatchState = structuredClone({ ...m, hand });
  if (hand.phase === 'redeal') {
    s.hand = dealHand(s.variant, s.dealer, rng);
    return s;
  }
  if (hand.phase !== 'done') {
    return s; // el sürüyor
  }
  const scores = scoreHand(hand);
  s.results.push({
    dealer: hand.dealer,
    bidder: hand.bidder,
    bid: hand.highBid,
    bids: hand.bids,
    tricksWon: hand.tricksWon,
    scores,
    specials: hand.specials.map((e) => ({ kind: e.kind, player: e.player })),
  });
  s.totals = s.totals.map((t, i) => t + scores[i]);
  s.handNo++;
  const done = s.targetScore !== null ? Math.max(...s.totals) >= s.targetScore : s.handNo >= s.handsTotal;
  if (done) {
    s.finished = true;
    return s;
  }
  s.dealer = (s.dealer + 1) % s.players.length;
  s.hand = dealHand(s.variant, s.dealer, rng);
  return s;
}

export interface StandingRow {
  player: number;
  name: string;
  total: number;
  tricks: number;
  rank: number; // 1'den başlar
  title: Title | null;
  bacagaIsYazdi: number;
  kiziniSiktirdi: number;
}

/**
 * Skor tablosu. Sıralama: toplam puan, eşitlikte toplam alınan el.
 * Eşli batakta takımlar sıralanır, lakap takımın iki oyuncusuna da verilir
 * (iki takım olduğu için Barnahçı çıkmaz: kazanan Kink, kaybeden Gavaşlayan).
 */
export function standings(m: MatchState): StandingRow[] {
  const n = m.players.length;
  const tricks = Array(n).fill(0);
  const bacaga = Array(n).fill(0);
  const kizini = Array(n).fill(0);
  for (const r of m.results) {
    r.tricksWon.forEach((t, i) => (tricks[i] += t));
    for (const e of r.specials) (e.kind === 'bacagaIsYazdi' ? bacaga : kizini)[e.player]++;
  }

  // Sıralanacak birimler: tekli oyunda oyuncular, eşlide takımlar
  const units: number[][] = VARIANTS[m.variant].teams ? [[0, 2], [1, 3]] : m.players.map((_, i) => [i]);
  const unitTotal = (u: number[]) => m.totals[u[0]]; // takım arkadaşları aynı puana sahip
  const unitTricks = (u: number[]) => u.reduce((a, p) => a + tricks[p], 0);
  const order = units
    .slice()
    .sort((a, b) => unitTotal(b) - unitTotal(a) || unitTricks(b) - unitTricks(a));

  const rows: StandingRow[] = [];
  order.forEach((u, idx) => {
    let title: Title | null = null;
    if (idx === 0) title = 'Kink';
    else if (idx === order.length - 1) title = 'Gavaşlayan';
    else if (idx === 1) title = 'Barnahçı';
    for (const p of u) {
      rows.push({
        player: p,
        name: m.players[p],
        total: m.totals[p],
        tricks: tricks[p],
        rank: idx + 1,
        title,
        bacagaIsYazdi: bacaga[p],
        kiziniSiktirdi: kizini[p],
      });
    }
  });
  return rows;
}

export { teamOf };
