import { describe, expect, it } from 'vitest';
import { Card, Rank, Suit, seededRng } from '../src/cards';
import {
  HandState,
  RuleError,
  VARIANTS,
  Variant,
  bidRange,
  bury,
  chooseTrump,
  dealHand,
  legalPlays,
  placeBid,
  playCard,
  scoreHand,
  startHand,
} from '../src/engine';
import { advance, createMatch, standings } from '../src/match';
import { botAction } from '../src/bot';

const c = (s: string): Card => {
  const suit = s[0] as Suit;
  const r = s.slice(1);
  const map: Record<string, number> = { J: 11, Q: 12, K: 13, A: 14 };
  return { suit, rank: (map[r] ?? Number(r)) as Rank };
};
const cs = (s: string) => s.split(' ').map(c);

/** Oyun aşamasında, belirli kartlarla bir el kurar. */
function playing(variant: Variant, hands: string[], trump: Suit, leader = 0, trumpBroken = false): HandState {
  const s = startHand(variant, 0, hands.map(cs));
  return { ...s, phase: 'playing', trump, trumpBroken, turn: leader, current: { leader, plays: [] }, highBid: 5, bidder: leader };
}

describe('özel kartlar', () => {
  it('Salih örneği: maça 9, maça 10, maça vale ile el alınır → Bacağa İş Yazdı ya', () => {
    let s = playing('gommeli', ['S9 H2', 'S10 H3', 'SJ H4'], 'H', 0, true);
    s = playCard(s, 0, c('S9'));
    s = playCard(s, 1, c('S10'));
    s = playCard(s, 2, c('SJ'));
    expect(s.tricks[0].winner).toBe(2);
    expect(s.specials).toEqual([{ kind: 'bacagaIsYazdi', player: 2, card: c('SJ'), trickIndex: 0 }]);
  });

  it('vale atılıp el kaybedilirse kart verilmez', () => {
    let s = playing('gommeli', ['SJ H2', 'SQ H3', 'S2 H4'], 'H', 0, true);
    s = playCard(s, 0, c('SJ'));
    s = playCard(s, 1, c('SQ'));
    s = playCard(s, 2, c('S2'));
    expect(s.specials.map((e) => e.kind)).not.toContain('bacagaIsYazdi');
  });

  it('kozla alınan vale de sayılır', () => {
    let s = playing('gommeli', ['SA H2', 'S3 H3', 'HJ D4'], 'H', 0, true);
    s = playCard(s, 0, c('SA'));
    s = playCard(s, 1, c('S3'));
    s = playCard(s, 2, c('HJ'));
    expect(s.specials).toEqual([{ kind: 'bacagaIsYazdi', player: 2, card: c('HJ'), trickIndex: 0 }]);
  });

  it('kız atılıp el alınamazsa → Offf Gızını Siktirtti', () => {
    let s = playing('gommeli', ['SQ H2', 'SK H3', 'S2 H4'], 'H', 0, true);
    s = playCard(s, 0, c('SQ'));
    s = playCard(s, 1, c('SK'));
    s = playCard(s, 2, c('S2'));
    expect(s.specials).toEqual([{ kind: 'kiziniSiktirdi', player: 0, card: c('SQ'), trickIndex: 0 }]);
  });

  it('renk yokken çöpe atılan kız sayılmaz', () => {
    let s = playing('gommeli', ['SA H2', 'S3 H3', 'DQ C4'], 'H', 0, true);
    s = playCard(s, 0, c('SA'));
    s = playCard(s, 1, c('S3'));
    s = playCard(s, 2, c('DQ'));
    expect(s.specials).toEqual([]);
  });

  it('kızla el alınırsa kart verilmez', () => {
    let s = playing('gommeli', ['SQ H2', 'S3 H3', 'S2 H4'], 'H', 0, true);
    s = playCard(s, 0, c('SQ'));
    s = playCard(s, 1, c('S3'));
    s = playCard(s, 2, c('S2'));
    expect(s.specials).toEqual([]);
  });
});

describe('kart atma kuralları', () => {
  it('renge uyma ve yükseltme zorunlu', () => {
    let s = playing('gommeli', ['S9', 'S2 SK H5', 'S3'], 'H', 0, true);
    s = playCard(s, 0, c('S9'));
    expect(legalPlays(s, 1)).toEqual([c('SK')]);
  });

  it('yükseltemiyorsa rengin herhangi bir kartı', () => {
    let s = playing('gommeli', ['SA', 'S2 S5 H5', 'S3'], 'H', 0, true);
    s = playCard(s, 0, c('SA'));
    expect(legalPlays(s, 1)).toEqual(cs('S2 S5'));
  });

  it('renk yoksa koz zorunlu, kozla alınmış ele üstten koz', () => {
    let s = playing('gommeli', ['SA', 'H9 D5', 'H2 HK D3'], 'H', 0, true);
    s = playCard(s, 0, c('SA'));
    expect(legalPlays(s, 1)).toEqual([c('H9')]);
    s = playCard(s, 1, c('H9'));
    expect(legalPlays(s, 2)).toEqual([c('HK')]);
  });

  it('koz yoksa istediğini atar', () => {
    let s = playing('gommeli', ['SA', 'D5 C2', 'S3'], 'H', 0, true);
    s = playCard(s, 0, c('SA'));
    expect(legalPlays(s, 1)).toEqual(cs('D5 C2'));
  });

  it('koz açılmadan kozla başlanmaz, sadece koz kaldıysa başlanır', () => {
    const s = playing('gommeli', ['H5 S2', 'S3', 'S4'], 'H', 0, false);
    expect(legalPlays(s, 0)).toEqual([c('S2')]);
    const t = playing('gommeli', ['H5 H6', 'S3', 'S4'], 'H', 0, false);
    expect(legalPlays(t, 0)).toEqual(cs('H5 H6'));
  });

  it('eşlide koz açılmadan da kozla başlanabilir', () => {
    const s = playing('esli', ['H5 S2', 'S3', 'S4', 'S5'], 'H', 0, false);
    expect(legalPlays(s, 0)).toEqual(cs('H5 S2'));
  });

  it('kural dışı kart ve sıra dışı oyun reddedilir', () => {
    let s = playing('gommeli', ['S9', 'S2 SK', 'S3'], 'H', 0, true);
    expect(() => playCard(s, 1, c('S2'))).toThrow(RuleError);
    s = playCard(s, 0, c('S9'));
    expect(() => playCard(s, 1, c('S2'))).toThrow(RuleError);
  });
});

describe('ihale', () => {
  it('gömmeli: ihale 8 ile başlar, ihaleyi alan önce 4 kart gömer, sonra koz söyler, en son gömü açılır', () => {
    let s = dealHand('gommeli', 0, seededRng(1));
    expect(s.hands.map((h) => h.length)).toEqual([16, 16, 16]);
    expect(s.kitty.length).toBe(4);
    expect(s.turn).toBe(1);
    expect(() => placeBid(s, 1, 7)).toThrow(RuleError);
    s = placeBid(s, 1, 8);
    s = placeBid(s, 2, 9);
    expect(() => placeBid(s, 0, 9)).toThrow(RuleError);
    s = placeBid(s, 0, 'pass');
    s = placeBid(s, 1, 'pass');
    expect(s.phase).toBe('burying');
    expect(s.bidder).toBe(2);
    // Gömüyü görmeden kendi 16 kartından gömer
    expect(s.hands[2].length).toBe(16);
    const kitty = s.kitty.slice();
    expect(kitty.length).toBe(4);
    const buried = s.hands[2].slice(0, 4);
    expect(() => bury(s, 2, [kitty[0], ...buried.slice(1)])).toThrow(RuleError); // gömü kartı gömülemez
    s = bury(s, 2, buried);
    // Gömdü, koz söyleyecek: gömü hâlâ yerde kapalı
    expect(s.phase).toBe('trump');
    expect(s.hands[2].length).toBe(12);
    expect(s.kitty).toEqual(kitty);
    expect(s.taken).toEqual([]);
    for (const c of buried) expect(s.hands[2]).not.toContainEqual(c);
    expect(s.buried).toEqual(buried);
    s = chooseTrump(s, 2, 'D');
    // Koz söylendi: gömü açılıp eline geçti
    expect(s.kitty).toEqual([]);
    expect(s.taken).toEqual(kitty);
    expect(s.hands[2].length).toBe(16);
    for (const c of kitty) expect(s.hands[2]).toContainEqual(c);
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(2);
  });

  it('kimse 8 demezse ihale zoruncuya (dağıtanın sağındaki) 7 ile kalır', () => {
    for (const variant of ['gommeli', 'esli'] as Variant[]) {
      const n = VARIANTS[variant].players;
      const dealer = n - 1;
      const zoruncu = 0; // dağıtanın sağı
      let s = dealHand(variant, dealer, seededRng(2));
      expect(s.turn).toBe(zoruncu);
      expect(bidRange(s, zoruncu)).toMatchObject({ min: 8, canPass: true, forced: true });
      for (let i = 0; i < n; i++) s = placeBid(s, (zoruncu + i) % n, 'pass');
      expect(s.bidder).toBe(zoruncu);
      expect(s.highBid).toBe(7);
      expect(s.bids[zoruncu]).toBe(7);
      expect(s.phase).toBe(variant === 'gommeli' ? 'burying' : 'trump');
    }
  });

  it('zoruncu pas dedikten sonra biri 8 derse ihale onda kalır', () => {
    let s = dealHand('esli', 3, seededRng(3));
    s = placeBid(s, 0, 'pass');
    s = placeBid(s, 1, 8);
    s = placeBid(s, 2, 'pass');
    expect(bidRange(s, 3)).toMatchObject({ min: 9, canPass: true });
    s = placeBid(s, 3, 'pass');
    expect(s.bidder).toBe(1);
    expect(s.highBid).toBe(8);
  });

  it('eşli: ihale 8 ile başlar', () => {
    let s = dealHand('esli', 0, seededRng(3));
    expect(() => placeBid(s, 1, 7)).toThrow(RuleError);
    s = placeBid(s, 1, 8);
    s = placeBid(s, 2, 'pass');
    s = placeBid(s, 3, 'pass');
    s = placeBid(s, 0, 'pass');
    expect(s.phase).toBe('trump');
    expect(s.bidder).toBe(1);
  });

  it('koz maça: herkes söz verir, zoruncu (dağıtanın sağı) en az 4 der, koz maça', () => {
    let s = dealHand('kozmaca', 0, seededRng(4));
    expect(bidRange(s, 1)).toMatchObject({ min: 4, forced: true });
    expect(() => placeBid(s, 1, 3)).toThrow(RuleError);
    s = placeBid(s, 1, 4);
    expect(bidRange(s, 2)).toMatchObject({ min: 0, forced: false });
    for (const [p, b] of [[2, 0], [3, 3], [0, 2]]) s = placeBid(s, p, b);
    expect(s.phase).toBe('playing');
    expect(s.trump).toBe('S');
    expect(s.turn).toBe(1);
  });
});

describe('puanlama', () => {
  const done = (variant: Variant, tricksWon: number[], extra: Partial<HandState>): HandState => ({
    ...startHand(variant, 0, Array(VARIANTS[variant].players).fill([])),
    phase: 'done',
    tricksWon,
    ...extra,
  });

  it('gömmeli', () => {
    expect(scoreHand(done('gommeli', [7, 5, 4], { bidder: 0, highBid: 6 }))).toEqual([7, 5, 4]);
    expect(scoreHand(done('gommeli', [5, 11, 0], { bidder: 0, highBid: 6 }))).toEqual([-6, 11, -6]);
  });

  it('koz maça', () => {
    // Tam tutturan söz × 10; fazla (+1) ya da az alan batar.
    expect(scoreHand(done('kozmaca', [4, 0, 6, 3], { bids: [3, 0, 7, 3] }))).toEqual([-30, 0, -70, 30]);
    expect(scoreHand(done('kozmaca', [5, 2, 4, 2], { bids: [5, 2, 4, 3] }))).toEqual([50, 20, 40, -30]);
  });

  it('eşli', () => {
    expect(scoreHand(done('esli', [4, 2, 4, 3], { bidder: 0, highBid: 8 }))).toEqual([8, 5, 8, 5]);
    expect(scoreHand(done('esli', [3, 2, 4, 4], { bidder: 2, highBid: 8 }))).toEqual([-8, 6, -8, 6]);
  });
});

/** Rastgele ama kurallara uygun hamlelerle bütün bir oyunu oynatır. */
function simulate(variant: Variant, seed: number) {
  const rng = seededRng(seed);
  const n = VARIANTS[variant].players;
  let m = createMatch(variant, Array.from({ length: n }, (_, i) => `Oyuncu ${i + 1}`), 12, rng);
  let guard = 0;
  while (!m.finished && guard++ < 10000) {
    let h = m.hand;
    const p = h.turn;
    const cfg = VARIANTS[variant];
    if (h.phase === 'bidding') {
      const r = bidRange(h, p);
      const b = !r.canPass || (rng() < 0.4 && r.min <= r.max) ? r.min + (cfg.auction ? 0 : Math.floor(rng() * 3)) : 'pass';
      h = placeBid(h, p, b);
    } else if (h.phase === 'burying') h = bury(h, p, h.hands[p].slice(0, 4));
    else if (h.phase === 'trump') h = chooseTrump(h, p, (['S', 'H', 'D', 'C'] as Suit[])[Math.floor(rng() * 4)]);
    else if (h.phase === 'playing') {
      const legal = legalPlays(h, p);
      h = playCard(h, p, legal[Math.floor(rng() * legal.length)]);
    }
    if (h.phase === 'done') expect(h.tricksWon.reduce((a, b) => a + b, 0)).toBe(VARIANTS[variant].cardsEach);
    m = advance(m, h, rng);
  }
  return m;
}

describe('tam oyun simülasyonu', () => {
  for (const variant of ['gommeli', 'kozmaca', 'esli'] as Variant[]) {
    it(`${variant}: 12 el hatasız oynanır ve lakaplar verilir`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const m = simulate(variant, seed);
        expect(m.finished).toBe(true);
        expect(m.results.length).toBe(12);
        const rows = standings(m);
        expect(rows.length).toBe(VARIANTS[variant].players);
        expect(rows[0].title).toBe('Kink');
        expect(rows[rows.length - 1].title).toBe('Gavaşlayan');
        if (variant !== 'esli') expect(rows[1].title).toBe('Barnahçı');
      }
    });
  }
});

describe('puanlı oyun', () => {
  for (const variant of ['gommeli', 'kozmaca', 'esli'] as Variant[]) {
    for (const target of [75, 100, 120]) {
      it(`${variant}: ${target} puana ilk ulaşan olunca oyun biter`, () => {
        let finished = 0;
        for (let seed = 1; seed <= 3; seed++) {
          let m = createMatch(variant, Array.from({ length: VARIANTS[variant].players }, (_, i) => `O${i}`), 12, seededRng(seed), target);
          const rng = seededRng(seed + 100);
          while (!m.finished && m.results.length < 80) {
            let h = m.hand;
            const p = h.turn;
            const a = botAction(h, p);
            if (a.type === 'bid') h = placeBid(h, p, a.bid);
            else if (a.type === 'bury') h = bury(h, p, a.cards);
            else if (a.type === 'trump') h = chooseTrump(h, p, a.suit);
            else h = playCard(h, p, a.card);
            m = advance(m, h, rng);
          }
          if (!m.finished) {
            // Koz Maça'da herkes batmaya devam ederse kimse hedefe ulaşamaz; oyun sürer.
            expect(Math.max(...m.totals)).toBeLessThan(target);
            continue;
          }
          finished++;
          expect(Math.max(...m.totals)).toBeGreaterThanOrEqual(target);
          // Bir önceki elin sonunda kimse hedefe ulaşmamıştı.
          const before = m.totals.map((t, i) => t - m.results[m.results.length - 1].scores[i]);
          expect(Math.max(...before)).toBeLessThan(target);
          expect(standings(m)[0].total).toBe(Math.max(...m.totals));
        }
        expect(finished).toBeGreaterThan(0);
      });
    }
  }
});

describe('skor tablosu', () => {
  it('eşitlikte daha çok el alan önde', () => {
    const m = createMatch('gommeli', ['A', 'B', 'C'], 1, seededRng(9));
    m.totals = [10, 10, -5];
    m.results = [{ dealer: 0, bidder: 0, bid: 5, bids: [], tricksWon: [6, 8, 2], scores: [10, 10, -5], specials: [{ kind: 'kiziniSiktirdi', player: 2 }] }];
    const rows = standings(m);
    expect(rows.map((r) => [r.name, r.title])).toEqual([['B', 'Kink'], ['A', 'Barnahçı'], ['C', 'Gavaşlayan']]);
    expect(rows[2].kiziniSiktirdi).toBe(1);
  });
});
