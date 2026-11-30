// Kartlar, deste ve karıştırma.

export type Suit = 'S' | 'H' | 'D' | 'C'; // Maça, Kupa, Karo, Sinek
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11 Vale, 12 Kız, 13 Papaz, 14 As

export interface Card {
  suit: Suit;
  rank: Rank;
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
/** Eldeki dizilim: maça, kupa, sinek, karo. */
export const HAND_ORDER: Suit[] = ['S', 'H', 'C', 'D'];
export const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export const VALE: Rank = 11;
export const KIZ: Rank = 12;

export const SUIT_NAMES: Record<Suit, string> = { S: 'Maça', H: 'Kupa', D: 'Karo', C: 'Sinek' };
export const RANK_NAMES: Partial<Record<Rank, string>> = { 11: 'Vale', 12: 'Kız', 13: 'Papaz', 14: 'As' };

export function cardName(c: Card): string {
  return `${SUIT_NAMES[c.suit]} ${RANK_NAMES[c.rank] ?? c.rank}`;
}

export function sameCard(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit, rank });
  return deck;
}

/** Deterministik rastgele sayı üreteci (testler ve tekrar oynatma için). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sortHand(hand: Card[]): Card[] {
  return hand.slice().sort((a, b) => HAND_ORDER.indexOf(a.suit) - HAND_ORDER.indexOf(b.suit) || b.rank - a.rank);
}
