import { beforeEach, describe, expect, it } from 'vitest';
import { _resetRooms, act, createRoom, joinRoom, sit, startGame, viewFor } from '../server/rooms';
import { VARIANTS } from '../src/engine';

const p = (id: string) => ({ id, name: id.toUpperCase(), connected: true });

describe('odalar', () => {
  beforeEach(() => _resetRooms());

  it('oyuncular otomatik oturur, oyun dolunca başlar ve başkalarının kartları gizlidir', () => {
    const room = createRoom(p('a'), 'gommeli', 2);
    joinRoom(room, p('b'));
    expect(() => startGame(room, 'a')).toThrow();
    joinRoom(room, p('c'));
    expect(() => startGame(room, 'b')).toThrow();
    startGame(room, 'a');
    const v = viewFor(room, 'b');
    expect(v.mySeat).toBe(1);
    expect(v.game!.myHand.length).toBe(16);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(room.match!.hand.hands[0][0]) + ',' + JSON.stringify(room.match!.hand.hands[0][1]));
    expect(v.seats[0].cardCount).toBe(16);
  });

  it('oyun sürerken yer değiştirilemez, tekrar bağlanan oyuncu koltuğunu korur', () => {
    const room = createRoom(p('a'), 'gommeli', 1);
    joinRoom(room, p('b'));
    joinRoom(room, p('c'));
    startGame(room, 'a');
    expect(() => sit(room, 'b', 2)).toThrow();
    room.players.get('b')!.connected = false;
    joinRoom(room, p('b'));
    expect(room.seats[1]).toBe('b');
    expect(room.players.get('b')!.connected).toBe(true);
  });

  it('bütün bir oyun oda üzerinden oynanır', () => {
    const room = createRoom(p('a'), 'esli', 2);
    for (const id of ['b', 'c', 'd']) joinRoom(room, p(id));
    startGame(room, 'a');
    let guard = 0;
    while (!room.finishedAt && guard++ < 5000) {
      const h = room.match!.hand;
      const id = room.seats[h.turn]!;
      if (h.phase === 'bidding') act(room, id, { type: 'bid', bid: h.highBid === null ? VARIANTS.esli.minBid : 'pass' });
      else if (h.phase === 'trump') act(room, id, { type: 'trump', suit: 'H' });
      else act(room, id, { type: 'play', card: viewFor(room, id).game!.legal[0] });
    }
    expect(room.finishedAt).not.toBeNull();
    expect(viewFor(room, 'a').standings![0].title).toBe('Kink');
    expect(() => act(room, 'a', { type: 'bid', bid: 'pass' })).toThrow();
  });
});
