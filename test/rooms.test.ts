import { beforeEach, describe, expect, it } from 'vitest';
import { _resetRooms, act, addBot, listTables, sendChat, botStep, createRoom, hasBots, removeBot, setTarget, gameRecord, syncBidClock, bidTimeout, BID_MS, DEAL_MS, getRoom, joinRoom, leaveRoom, setHands, setReady, sit, viewFor } from '../server/rooms';
import { VARIANTS, controllerOf } from '../src/engine';

const p = (id: string) => ({ id, name: id.toUpperCase(), connected: true });

describe('odalar', () => {
  beforeEach(() => _resetRooms());

  it('herkes hazır deyince oyun başlar ve başkalarının kartları gizlidir', () => {
    const room = createRoom(p('a'), 'gommeli', 2);
    joinRoom(room, p('b'));
    expect(setReady(room, 'a', true)).toBe(false);
    expect(setReady(room, 'b', true)).toBe(false);
    joinRoom(room, p('c'));
    expect(room.match).toBeNull();
    expect(viewFor(room, 'c').seats.map((s) => s.ready)).toEqual([true, true, false]);
    expect(setReady(room, 'c', true)).toBe(true);
    expect(room.ready.size).toBe(0);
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
    for (const id of ['a', 'b', 'c']) setReady(room, id, true);
    expect(() => sit(room, 'b', 2)).toThrow();
    room.players.get('b')!.connected = false;
    joinRoom(room, p('b'));
    expect(room.seats[1]).toBe('b');
    expect(room.players.get('b')!.connected).toBe(true);
  });

  it('bütün bir oyun oda üzerinden oynanır', () => {
    const room = createRoom(p('a'), 'esli', 2);
    for (const id of ['b', 'c', 'd']) joinRoom(room, p(id));
    for (const id of ['a', 'b', 'c', 'd']) setReady(room, id, true);
    let guard = 0;
    while (!room.finishedAt && guard++ < 5000) {
      const h = room.match!.hand;
      const id = room.seats[controllerOf(h, h.turn)]!;
      if (h.phase === 'bidding') act(room, id, { type: 'bid', bid: h.highBid === null ? VARIANTS.esli.minBid : 'pass' });
      else if (h.phase === 'trump') act(room, id, { type: 'trump', suit: 'H' });
      else act(room, id, { type: 'play', card: viewFor(room, id).game!.legal[0] });
    }
    expect(room.finishedAt).not.toBeNull();
    expect(viewFor(room, 'a').standings![0].title).toBe('Kink');
    expect(() => act(room, 'a', { type: 'bid', bid: 'pass' })).toThrow();
    const rec = gameRecord(room, 'g1');
    expect(rec.players.map((x) => x.team).sort()).toEqual(['A', 'A', 'B', 'B']);
    expect(rec.players.find((x) => x.userId === 'a')!.team).toBe('A');
    expect(rec.hands).toBe(2);
  });

  it("Eşli ya: ihaleyi alanın eşinin kartları açılır, onun yerine ihaleyi alan oynar", () => {
    const room = createRoom(p('a'), 'esli', 1);
    for (const id of ['b', 'c', 'd']) joinRoom(room, p(id));
    for (const id of ['a', 'b', 'c', 'd']) setReady(room, id, true);
    let h = room.match!.hand;
    // Herkes sırayla: ilk söyleyen 8 der, diğerleri pas.
    while (h.phase === 'bidding') {
      act(room, room.seats[h.turn]!, { type: 'bid', bid: h.highBid === null ? 8 : 'pass' });
      h = room.match!.hand;
    }
    const bidder = h.bidder!;
    const dummy = (bidder + 2) % 4;
    const bidderId = room.seats[bidder]!;
    const dummyId = room.seats[dummy]!;
    const otherId = room.seats[(bidder + 1) % 4]!;
    expect(viewFor(room, otherId).game!.dummy).toBeNull(); // koz seçilmeden açılmaz
    expect(viewFor(room, otherId).game!.dummyHand).toEqual([]);
    act(room, bidderId, { type: 'trump', suit: 'H' });
    // Oyun başladı: açık eşin kartlarını herkes görür.
    for (const id of ['a', 'b', 'c', 'd']) {
      const g = viewFor(room, id).game!;
      expect(g.dummy).toBe(dummy);
      expect(g.dummyHand).toEqual(room.match!.hand.hands[dummy]);
    }
    let guard = 0;
    let dummyPlays = 0;
    const handNo = room.match!.handNo;
    while (room.match!.handNo === handNo && !room.finishedAt && guard++ < 200) {
      h = room.match!.hand;
      if (h.turn === dummy) {
        const card = viewFor(room, bidderId).game!.legal[0];
        expect(viewFor(room, bidderId).game!.actor).toBe(bidder);
        expect(viewFor(room, dummyId).game!.legal).toEqual([]);
        expect(() => act(room, dummyId, { type: 'play', card })).toThrow('eşin oynuyor');
        act(room, bidderId, { type: 'play', card });
        dummyPlays++;
      } else {
        const id = room.seats[h.turn]!;
        if (h.turn === bidder) expect(() => act(room, dummyId, { type: 'play', card: viewFor(room, id).game!.legal[0] })).toThrow();
        act(room, id, { type: 'play', card: viewFor(room, id).game!.legal[0] });
      }
    }
    expect(dummyPlays).toBe(13);
  });

  it('ayrılan oyuncu koltuğunu boşaltır, oda sahibi devredilir, boş oda silinir', () => {
    const room = createRoom(p('a'), 'kozmaca');
    joinRoom(room, p('b'));
    expect(() => setHands(room, 'b', 5)).toThrow();
    setHands(room, 'a', 5);
    expect(room.handsTotal).toBe(5);
    leaveRoom(room, 'a');
    expect(room.hostId).toBe('b');
    expect(room.seats[0]).toBeNull();
    leaveRoom(room, 'b');
    expect(() => getRoom(room.code)).toThrow();
  });

  for (const variant of ['gommeli', 'kozmaca', 'esli'] as const) {
    it(`botlarla bütün bir oyun oynanır (${variant})`, () => {
      const room = createRoom(p('a'), variant, 3);
      const n = VARIANTS[variant].players;
      expect(() => addBot(room, 'x')).toThrow(); // sadece odayı açan
      for (let i = 1; i < n; i++) addBot(room, 'a');
      expect(() => addBot(room, 'a')).toThrow('Boş koltuk');
      expect(hasBots(room)).toBe(true);
      expect(viewFor(room, 'a').seats.filter((s) => s.bot && s.ready).length).toBe(n - 1);
      expect(setReady(room, 'a', true)).toBe(true);
      let guard = 0;
      while (!room.finishedAt && guard++ < 5000) {
        if (botStep(room).moved) continue;
        const h = room.match!.hand;
        const legal = viewFor(room, 'a').game!.legal;
        if (h.phase === 'bidding') {
          const r = viewFor(room, 'a').game!.bidRange!;
          act(room, 'a', { type: 'bid', bid: r.canPass ? 'pass' : r.min });
        } else if (h.phase === 'burying') act(room, 'a', { type: 'bury', cards: h.hands[h.turn].slice(0, 4) });
        else if (h.phase === 'trump') act(room, 'a', { type: 'trump', suit: 'H' });
        else act(room, 'a', { type: 'play', card: legal[0] });
      }
      expect(room.finishedAt).not.toBeNull();
      expect(room.match!.results.length).toBe(3);
    });
  }

  it('bot kaldırılabilir, sadece botlar kalırsa oda silinir', () => {
    const room = createRoom(p('a'), 'gommeli');
    addBot(room, 'a');
    addBot(room, 'a', 2);
    expect(room.seats.map((id) => !!id)).toEqual([true, true, true]);
    removeBot(room, 'a', 1);
    expect(room.seats[1]).toBeNull();
    expect(() => removeBot(room, 'a', 0)).toThrow();
    leaveRoom(room, 'a');
    expect(() => getRoom(room.code)).toThrow();
  });

  it('sohbet: odadakiler yazar, boş ve çok hızlı mesaj reddedilir', () => {
    const room = createRoom(p('a'), 'kozmaca');
    joinRoom(room, p('b'));
    sendChat(room, 'a', '  selam   millet ');
    expect(() => sendChat(room, 'x', 'ben yokum')).toThrow();
    expect(() => sendChat(room, 'b', '   ')).toThrow();
    for (let i = 0; i < 5; i++) sendChat(room, 'b', `m${i}`);
    expect(() => sendChat(room, 'b', 'fazla')).toThrow('hızlı');
    const v = viewFor(room, 'b');
    expect(v.chat[0]).toMatchObject({ name: 'A', text: 'selam millet' });
    expect(v.chat.length).toBe(6);
  });

  it('açık masalar listelenir: boş yeri olanlar önce, insansız odalar gizli', () => {
    const full = createRoom(p('a'), 'gommeli');
    joinRoom(full, p('b'));
    joinRoom(full, p('c'));
    const open = createRoom(p('d'), 'kozmaca');
    addBot(open, 'd');
    const t = listTables();
    expect(t.map((x) => x.code)).toEqual([open.code, full.code]);
    expect(t[0]).toMatchObject({ variant: 'kozmaca', host: 'D', free: 2, bots: 1, playing: false });
    expect(t[1].free).toBe(0);
    open.players.get('d')!.connected = false;
    expect(listTables().map((x) => x.code)).toEqual([full.code]);
  });

  it('ihale süresi dolunca sunucu pas geçer, ilk ihalede dağıtım süresi eklenir', () => {
    const room = createRoom(p('a'), 'gommeli', 1);
    joinRoom(room, p('b'));
    joinRoom(room, p('c'));
    for (const id of ['a', 'b', 'c']) setReady(room, id, true);
    const h = room.match!.hand;
    syncBidClock(room, 1000);
    expect(room.bidClock!.deadline).toBe(1000 + BID_MS + DEAL_MS);
    expect(viewFor(room, 'a').game!.bidMsLeft).not.toBeNull();
    // Süre dolmadan bir şey olmaz; aynı sıra için saat yeniden başlamaz.
    expect(bidTimeout(room, 1000 + BID_MS).moved).toBe(false);
    syncBidClock(room, 5000);
    expect(room.bidClock!.deadline).toBe(1000 + BID_MS + DEAL_MS);
    const first = h.turn;
    expect(bidTimeout(room, 1000 + BID_MS + DEAL_MS).moved).toBe(true);
    expect(room.match!.hand.bids[first]).toBe('pass');
    // Sonraki oyuncunun süresi 10 sn (dağıtım payı yok).
    syncBidClock(room, 20000);
    expect(room.bidClock!.deadline).toBe(20000 + BID_MS);
  });

  it('pas geçemeyen oyuncu adına en düşük söz söylenir, sıra bottayken süre işlemez', () => {
    const room = createRoom(p('a'), 'kozmaca', 1);
    for (const id of ['b', 'c', 'd']) joinRoom(room, p(id));
    for (const id of ['a', 'b', 'c', 'd']) setReady(room, id, true);
    const h = room.match!.hand;
    syncBidClock(room, 0);
    const seat = h.turn;
    expect(bidTimeout(room, BID_MS + DEAL_MS).moved).toBe(true);
    expect(room.match!.hand.bids[seat]).toBe(4);

    const r2 = createRoom(p('x'), 'gommeli', 1);
    addBot(r2, 'x');
    addBot(r2, 'x');
    setReady(r2, 'x', true);
    while (r2.seats[r2.match!.hand.turn] === 'x' && r2.match!.hand.phase === 'bidding') act(r2, 'x', { type: 'bid', bid: 'pass' });
    syncBidClock(r2, 0);
    expect(r2.match!.hand.phase).toBe('bidding');
    expect(r2.bidClock).toBeNull();
  });

  it('puanlı oyun seçilir; el sayısı seçilince puanlı oyun kalkar', () => {
    const room = createRoom(p('a'), 'gommeli');
    expect(room.handsTotal).toBe(11);
    joinRoom(room, p('b'));
    expect(() => setTarget(room, 'b', 100)).toThrow();
    expect(() => setTarget(room, 'a', 90)).toThrow();
    setTarget(room, 'a', 100);
    expect(viewFor(room, 'a').targetScore).toBe(100);
    joinRoom(room, p('c'));
    for (const id of ['a', 'b', 'c']) setReady(room, id, true);
    expect(room.match!.targetScore).toBe(100);
    const r2 = createRoom(p('x'), 'kozmaca');
    setTarget(r2, 'x', 75);
    setHands(r2, 'x', 5);
    expect(r2.targetScore).toBeNull();
    expect(r2.handsTotal).toBe(5);
  });
});
