import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newDb } from 'pg-mem';
import { describe, expect, it } from 'vitest';
import { login, register } from '../server/auth';
import { computeStats } from '../server/stats';
import { FileStore, GameRecord, PgStore, Store } from '../server/store';

function pgStore(): Store {
  const { Pool } = newDb().adapters.createPg();
  return new PgStore(new Pool());
}

const fileStore = () => new FileStore(join(mkdtempSync(join(tmpdir(), 'bk-')), 'db.json'));

for (const [name, make] of [['dosya', fileStore], ['postgres', pgStore]] as const) {
  describe(`depo: ${name}`, () => {
    it('kayıt, giriş, oturum ve oyun kaydı', async () => {
      const store = make();
      await store.init();
      const { user, token } = await register(store, 'Salih', 'gizli123');
      await expect(register(store, 'salih', 'baska')).rejects.toThrow('alınmış');
      await expect(register(store, 'ab', '1234')).rejects.toThrow();
      await expect(register(store, 'ali', '12')).rejects.toThrow();
      expect((await store.getSessionUser(token))!.username).toBe('Salih');
      await expect(login(store, 'Salih', 'yanlis')).rejects.toThrow('yanlış');
      const again = await login(store, 'SALİH'.toLocaleLowerCase('tr'), 'gizli123');
      expect(again.user.id).toBe(user.id);
      await register(store, 'Ali', 'gizli456');
      const users = await store.listUsers();
      expect(users.map((u) => u.username)).toEqual(['Salih', 'Ali']);
      expect(Object.keys(users[0]).sort()).toEqual(['createdAt', 'id', 'username']);
      await store.deleteSession(token);
      expect(await store.getSessionUser(token)).toBeNull();

      const g: GameRecord = {
        id: 'g1',
        variant: 'kozmaca',
        playedAt: 1000,
        hands: 12,
        players: [
          { userId: user.id, username: 'Salih', seat: 0, total: 80, rank: 1, title: 'Kink', team: null, tricks: 20, bacagaIsYazdi: 2, kiziniSiktirdi: 0 },
        ],
      };
      await store.saveGame(g);
      await store.saveGame({ ...g, id: 'g2', playedAt: 2000 });
      const list = await store.listGames();
      expect(list.map((x) => x.id)).toEqual(['g2', 'g1']);
      expect(list[0].players[0].username).toBe('Salih');
    });
  });
}

it('dosya deposu yeniden açılınca verileri korur', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'bk-')), 'db.json');
  const a = new FileStore(path);
  await a.init();
  await register(a, 'veli', '1234');
  const b = new FileStore(path);
  await b.init();
  expect((await b.getUserByName('Veli'))?.username).toBe('veli');
});

describe('istatistik', () => {
  const pl = (userId: string, rank: number, title: any, team: 'A' | 'B' | null, extra = {}) => ({
    userId, username: userId, seat: 0, total: 10, rank, title, team, tricks: 1, bacagaIsYazdi: 0, kiziniSiktirdi: 0, ...extra,
  });

  it('galibiyetler, lakaplar, özel kartlar ve eşli galibiyetleri', () => {
    const games: GameRecord[] = [
      { id: '1', variant: 'gommeli', playedAt: 1, hands: 12, players: [pl('a', 1, 'Kink', null, { kiziniSiktirdi: 2 }), pl('b', 2, 'Barnahçı', null), pl('c', 3, 'Gavaşlayan', null)] },
      { id: '2', variant: 'gommeli', playedAt: 2, hands: 12, players: [pl('b', 1, 'Kink', null), pl('a', 2, 'Barnahçı', null), pl('c', 3, 'Gavaşlayan', null)] },
      { id: '3', variant: 'gommeli', playedAt: 3, hands: 12, players: [pl('a', 1, 'Kink', null), pl('c', 2, 'Barnahçı', null), pl('b', 3, 'Gavaşlayan', null)] },
      { id: '4', variant: 'esli', playedAt: 4, hands: 12, players: [pl('a', 1, 'Kink', 'A'), pl('c', 1, 'Kink', 'A'), pl('b', 2, 'Gavaşlayan', 'B'), pl('d', 2, 'Gavaşlayan', 'B')] },
      { id: '5', variant: 'esli', playedAt: 5, hands: 12, players: [pl('c', 1, 'Kink', 'B'), pl('a', 1, 'Kink', 'B'), pl('d', 2, 'Gavaşlayan', 'A'), pl('b', 2, 'Gavaşlayan', 'A')] },
    ];
    const s = computeStats(games);
    const g = s.byVariant.gommeli;
    expect(g.games).toBe(3);
    expect(g.players[0]).toMatchObject({ username: 'a', played: 3, wins: 2, barnahci: 1, kiziniSiktirdi: 2 });
    expect(g.players.find((x) => x.username === 'c')!.gavaslayan).toBe(2);
    expect(s.byVariant.kozmaca.games).toBe(0);
    expect(s.byVariant.esli.pairs).toEqual([
      { players: ['a', 'c'], played: 2, wins: 2 },
      { players: ['b', 'd'], played: 2, wins: 0 },
    ]);
  });
});
