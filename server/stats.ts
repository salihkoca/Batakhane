// Oynanmış oyunlardan istatistik hesaplama.

import type { Variant } from '../src/engine';
import type { GameRecord } from './store';

export interface PlayerStat {
  username: string;
  played: number;
  wins: number; // Kink sayısı = galibiyet
  kink: number;
  barnahci: number;
  gavaslayan: number;
  bacagaIsYazdi: number;
  kiziniSiktirdi: number;
  totalPoints: number;
}

export interface PairStat {
  players: [string, string];
  played: number;
  wins: number;
}

export interface Stats {
  byVariant: Record<Variant, { games: number; players: PlayerStat[]; pairs: PairStat[] }>;
}

const VARIANTS: Variant[] = ['gommeli', 'kozmaca', 'esli'];

export function computeStats(games: GameRecord[]): Stats {
  const byVariant = {} as Stats['byVariant'];
  for (const v of VARIANTS) {
    const list = games.filter((g) => g.variant === v);
    const players = new Map<string, PlayerStat>();
    const pairs = new Map<string, PairStat>();
    for (const g of list) {
      for (const p of g.players) {
        const k = p.userId;
        const s =
          players.get(k) ??
          { username: p.username, played: 0, wins: 0, kink: 0, barnahci: 0, gavaslayan: 0, bacagaIsYazdi: 0, kiziniSiktirdi: 0, totalPoints: 0 };
        s.username = p.username;
        s.played++;
        if (p.title === 'Kink') {
          s.kink++;
          s.wins++;
        }
        if (p.title === 'Barnahçı') s.barnahci++;
        if (p.title === 'Gavaşlayan') s.gavaslayan++;
        s.bacagaIsYazdi += p.bacagaIsYazdi;
        s.kiziniSiktirdi += p.kiziniSiktirdi;
        s.totalPoints += p.total;
        players.set(k, s);
      }
      if (v === 'esli') {
        for (const team of ['A', 'B'] as const) {
          const mates = g.players.filter((p) => p.team === team).sort((a, b) => a.username.localeCompare(b.username, 'tr'));
          if (mates.length !== 2) continue;
          const k = mates.map((m) => m.userId).join('|');
          const s = pairs.get(k) ?? { players: [mates[0].username, mates[1].username] as [string, string], played: 0, wins: 0 };
          s.played++;
          if (mates[0].rank === 1) s.wins++;
          pairs.set(k, s);
        }
      }
    }
    const sortStat = <T extends { wins: number; played: number }>(a: T, b: T) => b.wins - a.wins || a.played - b.played;
    byVariant[v] = {
      games: list.length,
      players: [...players.values()].sort(sortStat),
      pairs: [...pairs.values()].sort(sortStat),
    };
  }
  return { byVariant };
}
