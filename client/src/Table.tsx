import React, { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Card, Suit } from '../../src/cards';
import { cardName, HAND_ORDER, sameCard, sortHand, SUIT_NAMES } from '../../src/cards';
import { SPECIAL_NAMES, VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { CardBack, CardBackView, CardView, SUIT_SYMBOL } from './CardView';
import { Chat } from './Chat';
import type { Run } from './socket';
import { playClip, playShuffle, preloadClips, setSoundOn, soundOn } from './sound';

const POSITIONS: Record<number, string[]> = {
  3: ['bottom', 'right', 'left'],
  4: ['bottom', 'right', 'top', 'left'],
};

interface Banner {
  title: string;
  who: string;
  detail: string;
  kind: string;
}

export function Table({ view, run, onLeave }: { view: RoomView; run: Run; onLeave: () => void }) {
  const g = view.game!;
  const cfg = VARIANTS[view.variant];
  const n = view.seats.length;
  const me = view.mySeat;
  const base = me >= 0 ? me : 0;
  const pos = (seat: number) => POSITIONS[n][(seat - base + n) % n];
  const name = (seat: number) => view.seats[seat].name ?? `${seat + 1}. oyuncu`;
  // Eşli ya: ihaleyi alanın eşi açık oynar; onun sırasında kartı ihaleyi alan seçer.
  const dummy = g.dummy ?? null;
  const iAmDummy = me >= 0 && dummy === me;
  const myTurn = me >= 0 && g.turn === me && !iAmDummy && !view.finished;
  const dummyTurn = me >= 0 && dummy !== null && g.turn === dummy && g.bidder === me && !view.finished;

  const [selected, setSelected] = useState<Card[]>([]);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [gear, setGear] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [handSummary, setHandSummary] = useState<number | null>(null);
  const seenSpecials = useRef(g.specials.length);
  const seenResults = useRef(g.results.length);

  // Özel kart çıkınca büyük afiş
  useEffect(() => {
    if (g.specials.length > seenSpecials.current) {
      const e = g.specials[g.specials.length - 1];
      // Özel kart çıkınca Salih'in ses kaydı masadaki herkese çalar. Aynı turda ikisi birden
      // çıkarsa önce "Bacağa İş Yazdı ya", ardından "Offf Gızını Siktirtti" çalar.
      const fresh = g.specials.slice(seenSpecials.current);
      const bacak = fresh.some((x) => x.kind === 'bacagaIsYazdi');
      if (bacak) playClip('bacak');
      if (fresh.some((x) => x.kind === 'kiziniSiktirdi')) {
        if (bacak) setTimeout(() => playClip('kiz'), 3700);
        else playClip('kiz');
      }
      setBanner({
        title: SPECIAL_NAMES[e.kind],
        who: name(e.player),
        detail: cardName(e.card),
        kind: e.kind,
      });
      const t = setTimeout(() => setBanner(null), 4000);
      seenSpecials.current = g.specials.length;
      return () => clearTimeout(t);
    }
    seenSpecials.current = g.specials.length;
  }, [g.specials.length]);

  // El bitince puan özeti
  useEffect(() => {
    if (g.results.length > seenResults.current) {
      setHandSummary(g.results.length - 1);
      const t = setTimeout(() => setHandSummary(null), 5000);
      seenResults.current = g.results.length;
      return () => clearTimeout(t);
    }
    seenResults.current = g.results.length;
  }, [g.results.length]);

  useEffect(() => setSelected([]), [g.phase, g.handNo]);

  // Yeni el: karma animasyonu ve sesi (oyuna sonradan bağlanınca el ortasında oynatılmaz)
  const [shuffling, setShuffling] = useState<number | null>(null);
  const [sound, setSound] = useState(soundOn);
  // İhale sesleri. Odaya sonradan girince önceki ihaleler için çalmaz.
  // kink: Ağır Gömmeli'de 13 ve üstü ihale, Koz Maça'da 13 söz.
  // artirma: ihaleli oyunlarda (Gömmeli, Eşli) biri öncekinin söylediğini artırınca. İkisi birden
  // tutarsa yalnız kink çalar.
  const bidSeen = useRef<Set<string> | null>(null);
  const bidKeys = view.seats.filter((s) => typeof s.bid === 'number').map((s) => `${g.handNo}:${s.seat}:${s.bid}`);
  useEffect(() => {
    preloadClips();
  }, []);
  useEffect(() => {
    if (!bidSeen.current) {
      bidSeen.current = new Set(bidKeys);
      return;
    }
    const seen = bidSeen.current;
    const fresh = view.seats.filter((s) => typeof s.bid === 'number' && !seen.has(`${g.handNo}:${s.seat}:${s.bid}`));
    if (!fresh.length) return;
    const kink = fresh.some((s) => {
      const b = s.bid as number;
      return view.variant === 'gommeli' ? b >= 13 : view.variant === 'kozmaca' && b === 13;
    });
    // Başka bir oyuncunun daha önce sayı söylediği bir ihaleye yeni sayı: artırma.
    const raise =
      cfg.auction &&
      fresh.some((s) => view.seats.some((o) => o.seat !== s.seat && typeof o.bid === 'number' && seen.has(`${g.handNo}:${o.seat}:${o.bid}`)));
    for (const s of fresh) seen.add(`${g.handNo}:${s.seat}:${s.bid}`);
    if (kink) playClip('kink');
    else if (raise) playClip('artirma');
  }, [bidKeys.join('|')]);

  // İhale süresi: sunucu kalan süreyi gönderir, burada yerel saatle geri sayılır.
  // Son 5 saniyede sayaç kırmızı olur ve "dur dur dur" sesi masadaki herkese bir kez çalar.
  const bidDeadline = useRef<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    bidDeadline.current = g.bidMsLeft === null ? null : performance.now() + g.bidMsLeft;
    setNow(performance.now());
  }, [view]);
  const bidClockOn = g.phase === 'bidding' && g.bidMsLeft !== null && !view.finished;
  useEffect(() => {
    if (!bidClockOn) return;
    const t = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(t);
  }, [bidClockOn]);
  const msLeft = bidClockOn && bidDeadline.current !== null ? Math.max(0, bidDeadline.current - now) : null;
  const secsLeft = msLeft === null ? null : Math.min(10, Math.ceil(msLeft / 1000));
  const warnKey = `${g.handNo}:${g.turn}:${view.seats.map((s) => s.bid).join(',')}`;
  const warned = useRef<string | null>(null);
  useEffect(() => {
    if (secsLeft === null || secsLeft > 5 || secsLeft === 0 || warned.current === warnKey) return;
    warned.current = warnKey;
    playClip('sure');
  }, [secsLeft, warnKey]);
  const timer =
    secsLeft !== null && shuffling === null ? (
      <span className={`bid-timer${secsLeft <= 5 ? ' late' : ''}`} aria-label={`${secsLeft} saniye kaldı`}>
        {secsLeft}
      </span>
    ) : null;

  // Oyun bitince "oyun sonu" sesi bir kez çalar (biten oyuna sonradan girene çalmaz).
  const wasFinished = useRef(view.finished);
  useEffect(() => {
    if (view.finished && !wasFinished.current) playClip('son');
    wasFinished.current = view.finished;
  }, [view.finished]);

  const freshHand = g.phase === 'bidding' && view.seats.every((s) => s.bid === null) && g.currentTrick === null;
  useEffect(() => {
    if (view.finished || !freshHand) return;
    setShuffling(g.handNo);
    playShuffle(Math.min(g.myHand.length || 13, 16));
    const t = setTimeout(() => setShuffling(null), SHUFFLE_MS);
    return () => clearTimeout(t);
  }, [g.handNo, view.finished]);
  const toggleSound = () => {
    setSoundOn(!sound);
    setSound(!sound);
  };

  const act = (payload: unknown) => run('game:action', payload);
  const hand = sortHand(g.myHand);
  const narrow = useNarrow();
  const indexed = hand.map((c, i) => ({ c, i }));
  const half = Math.ceil(hand.length / 2);
  const rows = narrow && hand.length > 7 ? [indexed.slice(0, half), indexed.slice(half)] : [indexed];
  const isLegal = (c: Card) => g.legal.some((l) => sameCard(l, c));

  const onDummyCard = (c: Card) => {
    if (dummyTurn && isLegal(c)) void act({ type: 'play', card: c });
  };

  const onCard = (c: Card) => {
    if (!myTurn) return;
    if (g.phase === 'burying') {
      setSelected((sel) =>
        sel.some((s) => sameCard(s, c)) ? sel.filter((s) => !sameCard(s, c)) : sel.length < cfg.kitty ? [...sel, c] : sel,
      );
    } else if (g.phase === 'playing' && isLegal(c)) {
      void act({ type: 'play', card: c });
    }
  };

  const trick = g.currentTrick && g.currentTrick.plays.length > 0 ? g.currentTrick : null;
  // Biten el: önce tam görünür, sonra kartlar eli alana doğru kayıp kaybolur (soluk el kalmaz).
  const last = g.lastTrick;
  const lastKey = last ? `${g.handNo}:${last.leader}:${last.plays.map((p) => p.card.suit + p.card.rank).join(',')}` : '';
  // "Asa iş yazdı": elin ilk turunda As ile açılıp o tur As ile alınınca çalar.
  const tricksDone = view.seats.reduce((a, s) => a + s.tricksWon, 0);
  const asSeen = useRef<string | null>(lastKey);
  useEffect(() => {
    if (!last || lastKey === asSeen.current) return;
    asSeen.current = lastKey;
    const lead = last.plays[0];
    if (tricksDone === 1 && lead.card.rank === 14 && last.winner === lead.player) playClip('as');
    // "Yarmayın": el 8 ve altı bir kartla alınınca çalar. Aynı turda kız sikildiyse kız sesinden sonra çalar.
    const win = last.plays.find((p) => p.player === last.winner);
    if (win && win.card.rank <= 8) {
      const kiz = g.specials.some((x) => x.kind === 'kiziniSiktirdi' && x.handNo === g.handNo && x.trickIndex === tricksDone - 1);
      if (kiz) setTimeout(() => playClip('yarma'), 3700);
      else playClip('yarma');
    }
  }, [lastKey]);
  // Gömmeli: koz söylenince gömü açılır; açılan kartlar bir süre masanın ortasında görünür.
  const revealKey = g.phase === 'playing' && g.taken.length > 0 ? `${g.handNo}` : '';
  const [reveal, setReveal] = useState('');
  useEffect(() => {
    if (!revealKey) return;
    setReveal(revealKey);
    const t = setTimeout(() => setReveal(''), 2600);
    return () => clearTimeout(t);
  }, [revealKey]);
  const revealing = !!revealKey && reveal === revealKey;

  const [collect, setCollect] = useState<{ key: string; stage: 'show' | 'go' | 'gone' }>({ key: lastKey, stage: 'gone' });
  useEffect(() => {
    if (!lastKey) return;
    setCollect({ key: lastKey, stage: 'show' });
    const t1 = setTimeout(() => setCollect({ key: lastKey, stage: 'go' }), 950);
    const t2 = setTimeout(() => setCollect({ key: lastKey, stage: 'gone' }), 1450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [lastKey]);
  const lastVisible = !trick && last && collect.key === lastKey && collect.stage !== 'gone';
  const shownTrick = trick ?? (lastVisible ? last : null);

  const range = g.bidRange;
  // Pencerede bütün sayılar görünür, söylenemeyenler sönük kalır (ihale 8'den, koz maça 0'dan).
  const allBids: number[] = [];
  if (range) for (let b = cfg.auction ? cfg.minBid : 0; b <= range.max; b++) allBids.push(b);

  const phaseText = () => {
    if (view.finished) return 'Oyun bitti';
    const who = dummyTurn
      ? `Sıra sende: eşin ${name(g.turn)} yerine oyna`
      : g.turn === me && !iAmDummy
        ? 'Sıra sende'
        : dummy !== null && g.turn === dummy
          ? `Sıra: ${name(g.bidder!)}, eşi ${name(dummy)} yerine oynuyor`
          : `Sıra: ${name(g.turn)}`;
    switch (g.phase) {
      case 'bidding':
        return `${cfg.auction ? 'İhale' : 'Söz'} · ${who}`;
      case 'burying':
        return `${name(g.turn)} ihaleyi aldı, elinden ${cfg.kitty} kart gömüyor`;
      case 'trump':
        return `${name(g.turn)} kozu seçiyor`;
      default:
        return who;
    }
  };

  return (
    <div className="table-wrap">
      <header className="topbar wood">
        <div className="tb-left">
          <button
            className={`sq-btn back-btn ${leaveAsk ? 'ask' : ''}`}
            onClick={() => (leaveAsk || view.finished ? onLeave() : setLeaveAsk(true))}
            onBlur={() => setLeaveAsk(false)}
            aria-label="Odadan çık"
            title="Odadan çık"
          >
            {leaveAsk ? 'Çık?' : '‹'}
          </button>
          <span className="counter">
            {view.targetScore ? `${g.handNo + 1}. el · ${view.targetScore} puan` : `${Math.min(g.handNo + 1, view.handsTotal)}/${view.handsTotal}`}
          </span>
          <span className="room">Oda {view.code}</span>
        </div>
        <div className="tb-center">
          <div className="tb-title">{VARIANT_NAMES[view.variant].toLocaleUpperCase('tr')}</div>
          <div className="tb-sub">
            <span className="tb-trump">
              Koz{' '}
              {g.trump ? <b className={g.trump === 'H' || g.trump === 'D' ? 'red' : ''}>{SUIT_SYMBOL[g.trump]}</b> : '?'}
            </span>
            {g.highBid !== null && g.bidder !== null && cfg.auction && (
              <span className="tb-bid">
                {name(g.bidder)} · {g.highBid}
              </span>
            )}
          </div>
        </div>
        <div className="tb-right">
          <button className="sound-btn" onClick={toggleSound} title={sound ? 'Sesi kapat' : 'Sesi aç'} aria-label={sound ? 'Sesi kapat' : 'Sesi aç'}>
            {sound ? '🔊' : '🔇'}
          </button>
          <span className="trump-chip" title="Koz">
            {g.trump ? (
              <b className={g.trump === 'H' || g.trump === 'D' ? 'red' : ''}>{SUIT_SYMBOL[g.trump]}</b>
            ) : (
              '?'
            )}
          </span>
          {g.highBid !== null && g.bidder !== null && cfg.auction && (
            <span className="bid-chip">
              {name(g.bidder)} · {g.highBid}
            </span>
          )}
          <button className="sq-btn gear-btn" onClick={() => setGear((o) => !o)} aria-label="Ayarlar" title="Ayarlar">
            ⚙
          </button>
          {gear && (
            <div className="gear-menu" onClick={() => setGear(false)}>
              <button onClick={toggleSound}>{sound ? '🔇 Sesi kapat' : '🔊 Sesi aç'}</button>
              <button onClick={() => setScoreOpen((o) => !o)}>📋 Skor tablosu</button>
              <button onClick={onLeave}>‹ Odadan çık</button>
            </div>
          )}
        </div>
      </header>

      <div className={`felt n${n}${shuffling !== null ? " shuffling" : ""}${dummy !== null && g.phase === 'playing' ? ` dummy-${pos(dummy)}` : ''}`}>
        {view.seats.map((s) => {
          const p = pos(s.seat);
          const active = g.turn === s.seat && !view.finished;
          if (p === 'bottom' && me >= 0) {
            return (
              <PlayerBox
                key={s.seat}
                className="self"
                seat={s.seat}
                name={name(s.seat)}
                total={s.total}
                badges={[bidLabel(s.bid, cfg.auction), `${s.tricksWon} el`]}
                active={active}
                dealer={s.seat === g.dealer}
                connected={s.connected}
                team={cfg.teams ? (s.seat % 2 === 0 ? 'A' : 'B') : undefined}
                tricks={s.tricksWon}
                bid={s.bid}
                bubble={g.phase === 'bidding' && s.bid !== null ? (s.bid === 'pass' ? 'Pas' : String(s.bid)) : null}
              />
            );
          }
          return (
            <div key={s.seat} className={`opponent ${p}`}>
              <PlayerBox
                seat={s.seat}
                name={name(s.seat)}
                total={s.total}
                badges={[bidLabel(s.bid, cfg.auction), `${s.tricksWon} el`]}
                active={active}
                dealer={s.seat === g.dealer}
                connected={s.connected}
                team={cfg.teams ? (s.seat % 2 === 0 ? 'A' : 'B') : undefined}
                tricks={s.tricksWon}
                bid={s.bid}
                bubble={g.phase === 'bidding' && s.bid !== null ? (s.bid === 'pass' ? 'Pas' : String(s.bid)) : null}
              />
              {s.seat === dummy && g.phase === 'playing' ? (
                <DummyHand cards={g.dummyHand} playable={dummyTurn} isLegal={isLegal} onCard={onDummyCard} pos={p} />
              ) : (
                <CardBack count={s.cardCount} />
              )}
            </div>
          );
        })}

        <div className="felt-mark" aria-hidden="true">BATAKHANE</div>
        <Chat view={view} run={run} mode="float" />
        <button className="round-btn score-btn" onClick={() => setScoreOpen((o) => !o)} aria-label="Skor tablosu">
          📋
        </button>

        {g.kittyCount > 0 && !shownTrick && (
          <div className="kitty-pile" title="Gömü">
            {Array.from({ length: g.kittyCount }, (_, i) => (
              <CardBackView key={i} small style={{ transform: `translateX(${(i - (g.kittyCount - 1) / 2) * 30}px) rotate(${(i - (g.kittyCount - 1) / 2) * 4}deg)` }} />
            ))}
            <span className="kitty-label">Gömü</span>
          </div>
        )}
        {revealing && !shownTrick && (
          <div className="kitty-pile open" title="Açılan gömü">
            {g.taken.map((c, i) => (
              <CardView key={`${c.suit}${c.rank}`} card={c} small style={{ transform: `translateX(${(i - (g.taken.length - 1) / 2) * 46}px)`, '--i': i } as React.CSSProperties} />
            ))}
            <span className="kitty-label">Gömü açıldı · {name(g.bidder!)} aldı</span>
          </div>
        )}

        <div className={`trick ${!trick && lastVisible ? `done ${collect.stage} to-${pos(last!.winner!)}` : ''}`}>
          {shownTrick?.plays.map((pl, i) => (
            <div
              key={`${shownTrick.leader}-${shownTrick.plays[0].card.suit}${shownTrick.plays[0].card.rank}-${pl.player}`}
              className={`tcard ${pos(pl.player)} ${shownTrick.winner === pl.player ? 'won' : ''}`}
              // Atılan kart masaya hafif yamuk düşer (her kart için sabit açı).
              style={{ zIndex: i, '--tilt': `${((pl.card.rank * 7 + 'SHDC'.indexOf(pl.card.suit) * 5) % 11) - 5}deg` } as React.CSSProperties}
            >
              <CardView card={pl.card} />
            </div>
          ))}
          {lastVisible && collect.stage === 'show' && last!.winner !== undefined && (
            <div className="trick-label">{name(last!.winner)} aldı</div>
          )}
        </div>

        <div className={`status ${myTurn || dummyTurn ? 'mine' : ''}`}>{shuffling !== null ? `${name(g.dealer)} kartları karıyor...` : phaseText()}
          {timer}
        </div>

        {myTurn && shuffling === null && g.phase === 'bidding' && range && (
          <div className="pick-modal" role="dialog" aria-label={cfg.auction ? 'İhale seçimi' : 'Söz seçimi'}>
            <div className="pick-head">
              {cfg.auction ? 'İHALE SEÇİMİ' : 'SÖZ SEÇİMİ'}
              {timer}
            </div>
            <div className="pick-body">
              {range.forced && (
                <p className="pick-note">
                  {cfg.auction ? 'Zoruncusun. Pas dersen ve kimse 8 demezse ihale sana 7 ile kalır.' : `Zoruncusun, en az ${range.min} demelisin.`}
                </p>
              )}
              {!cfg.auction && !range.forced && <p className="pick-note">Kaç el alacaksın?</p>}
              <div className={`pick-grid ${cfg.auction ? 'c3' : 'c4'}`}>
                {allBids.map((b) => (
                  <button key={b} className="tile" disabled={b < range.min} onClick={() => act({ type: 'bid', bid: b })}>
                    {b}
                  </button>
                ))}
              </div>
              {range.canPass && (
                <button className="tile wide" onClick={() => act({ type: 'bid', bid: 'pass' })}>
                  {range.forced ? 'PAS (7 bende)' : 'PAS'}
                </button>
              )}
            </div>
          </div>
        )}

        {myTurn && g.phase === 'trump' && (
          <div className="pick-modal" role="dialog" aria-label="Koz seçimi">
            <div className="pick-head">KOZ SEÇİMİ</div>
            <div className="pick-body">
              <div className="pick-grid c2">
                {(['S', 'H', 'C', 'D'] as Suit[]).map((s) => (
                  <button key={s} className={`tile suit ${s === 'H' || s === 'D' ? 'red' : ''}`} onClick={() => act({ type: 'trump', suit: s })}>
                    <span className="ts-sym">{SUIT_SYMBOL[s]}</span>
                    <span className="ts-name">{SUIT_NAMES[s]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {shuffling !== null && <ShuffleDeck key={shuffling} targets={view.seats.map((s) => pos(s.seat))} />}
      </div>

      {me >= 0 && (
        <div className={`hand-area ${myTurn ? 'active' : ''}`}>
          {myTurn && g.phase === 'burying' && (
            <div className="bury-bar">
              <span>
                Önce elinden {cfg.kitty} kart göm, sonra kozu söyle. Yerdeki gömü koz söylenince açılıp sana geçecek. <b>({selected.length}/{cfg.kitty})</b>
              </span>
              <button className="wood-btn" disabled={selected.length !== cfg.kitty} onClick={() => act({ type: 'bury', cards: selected })}>
                GÖM
              </button>
            </div>
          )}

          <div className={`hand ${shuffling !== null ? 'deal-in' : ''} ${rows.length > 1 ? 'two-rows' : ''}`}>
            {rows.map((row, r) => (
              <div key={r} className="hand-row" style={{ '--per': Math.max(...rows.map((x) => x.length)) } as React.CSSProperties}>
                {row.map(({ c, i }) => (
                  <CardView
                    key={`${c.suit}${c.rank}`}
                    card={c}
                    // Alt sıra her zaman üst sıranın önünde durur; kartlar iç içe girmez.
                    style={{ ...fanStyle(rows.length > 1 ? i - r * rows[0].length : i, row.length), zIndex: i + 1, '--i': i } as React.CSSProperties}
                    selected={selected.some((s) => sameCard(s, c))}
                    highlight={revealing && me === g.bidder && g.taken.some((t) => sameCard(t, c))}
                    disabled={g.phase === 'playing' && myTurn && !isLegal(c)}
                    onClick={myTurn && (g.phase === 'burying' || g.phase === 'playing') ? () => onCard(c) : undefined}
                  />
                ))}
              </div>
            ))}
          </div>
          {revealing && me === g.bidder && (
            <div className="hint">Gömüden gelen kartlar: {g.taken.map((c) => cardName(c)).join(', ')} (parlayan kartlar)</div>
          )}
          {g.buried.length > 0 && (
            <div className="hint">Gömdüğün kartlar: {g.buried.map((c) => cardName(c)).join(', ')}</div>
          )}
          {iAmDummy && g.phase === 'playing' && (
            <div className="hint">Kartların açık, bu el senin yerine eşin {name(g.bidder!)} oynuyor.</div>
          )}
          {cfg.teams && <div className="hint">Eşin: {name((me + 2) % 4)}</div>}
        </div>
      )}

      <Scoreboard view={view} name={name} open={scoreOpen} setOpen={setScoreOpen} />

      {banner && (
        <div className={`special ${banner.kind}`}>
          <div className="special-title">{banner.title}</div>
          <div className="special-who">{banner.who}</div>
          <div className="special-detail">{banner.detail}</div>
        </div>
      )}

      {handSummary !== null && !view.finished && (
        <div className="toast" onClick={() => setHandSummary(null)}>
          {handSummary + 1}. el bitti:{' '}
          {g.results[handSummary].scores.map((sc, i) => `${name(i)} ${sc > 0 ? '+' : ''}${sc}`).join(' · ')}
        </div>
      )}

      {view.finished && view.standings && <FinalBoard view={view} run={run} onLeave={onLeave} />}
    </div>
  );
}

const AVATAR_COLORS = [
  ['#e08a3c', '#8a3f12'],
  ['#4f8fd8', '#1d3f78'],
  ['#c1528f', '#5e1840'],
  ['#5fb37a', '#1d5a33'],
];

/** Eşli ya: açık eşin kartları, renklere göre sıra sıra (maça, kupa, sinek, karo). */
function DummyHand({
  cards,
  playable,
  isLegal,
  onCard,
  pos,
}: {
  cards: Card[];
  playable: boolean;
  isLegal: (c: Card) => boolean;
  onCard: (c: Card) => void;
  pos: string;
}) {
  const sorted = sortHand(cards);
  const groups = HAND_ORDER.map((s) => sorted.filter((c) => c.suit === s)).filter((g) => g.length > 0);
  return (
    <div className={`dummy-hand ${pos} ${playable ? 'playable' : ''}`} aria-label="Açık kartlar">
      {groups.map((g) => (
        <div key={g[0].suit} className="dummy-suit">
          {g.map((c) => (
            <CardView
              key={`${c.suit}${c.rank}`}
              card={c}
              small
              disabled={playable && !isLegal(c)}
              onClick={playable ? () => onCard(c) : undefined}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toLocaleUpperCase('tr'))
    .join('');
}

function PlayerBox(props: {
  seat: number;
  name: string;
  total: number;
  badges: string[];
  active: boolean;
  dealer: boolean;
  connected: boolean;
  team?: string;
  className?: string;
  tricks: number;
  bid: number | 'pass' | null;
  bubble: string | null;
}) {
  const [c1, c2] = AVATAR_COLORS[props.seat % AVATAR_COLORS.length];
  return (
    <div className={`pbox ${props.active ? 'active' : ''} ${props.className ?? ''}`}>
      <div className="pstats" aria-hidden="true">
        <span className="ps-box" title="Aldığı el">{props.tricks}</span>
        <span className="ps-box bid" title="İhale / söz">{props.bid === null ? '' : props.bid === 'pass' ? '–' : props.bid}</span>
      </div>
      {props.bubble && <span className="bid-bubble">{props.bubble}</span>}
      <div className="avatar" style={{ background: `linear-gradient(145deg, ${c1}, ${c2})` }}>
        {initials(props.name)}
        {props.dealer && <span className="dealer-chip" title="Dağıtıcı">D</span>}
        {props.team && <span className="team-chip">{props.team}</span>}
      </div>
      <div className="pbox-body">
        <div className="pbox-name">
          {props.name}
          {!props.connected && <span className="off"> · koptu</span>}
        </div>
        <div className="pbox-score">{props.total} puan</div>
        <div className="pbox-badges">
          {props.badges.map((b) => (
            <span key={b}>{b}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Eldeki kartları hafif yelpaze şeklinde açar. */
const SHUFFLE_MS = 3400;
const DECK = 16;
const AWAY: Record<string, [number, number]> = { bottom: [0, 260], top: [0, -240], left: [-320, -40], right: [320, -40] };

/** Masanın ortasında deste: iki kez riffle, sonra kartlar oyunculara uçar. */
function ShuffleDeck({ targets }: { targets: string[] }) {
  return (
    <div className="shuffle-deck" aria-hidden="true">
      {Array.from({ length: DECK }, (_, i) => {
        const side = i % 2 === 0 ? 'l' : 'r';
        const [dx, dy] = AWAY[targets[i % targets.length]] ?? [0, 0];
        return (
          <div
            key={i}
            className={`sd-card sd-${side}`}
            style={{ '--k': Math.floor(i / 2), '--d': i, '--dx': `${dx}px`, '--dy': `${dy}px`, zIndex: i } as React.CSSProperties}
          >
            <CardBackView />
          </div>
        );
      })}
    </div>
  );
}

/** Telefon genişliğinde el iki sıra halinde gösterilir. */
function useNarrow() {
  const q = '(max-width: 640px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

function fanStyle(i: number, n: number) {
  const mid = (n - 1) / 2;
  const off = i - mid;
  // Az kartlı sıralarda (telefondaki iki sıra) yelpaze biraz daha açık durur.
  const step = n > 14 ? 1.6 : n > 8 ? 2.2 : 2.8;
  return {
    '--rot': `${off * step}deg`,
    // Dağıtımda el önce ortada toplu gelir, sonra yelpaze gibi açılır: kartın merkeze uzaklığı.
    '--off': -off,
    '--lift': `${Math.abs(off) * Math.abs(off) * (n > 14 ? 0.3 : 0.45)}px`,
    '--ovf': n > 17 ? -0.61 : n > 14 ? -0.54 : -0.44,
    zIndex: i,
  } as React.CSSProperties;
}

function bidLabel(bid: number | 'pass' | null, auction: boolean) {
  if (bid === null) return auction ? 'İhale: -' : 'Söz: -';
  if (bid === 'pass') return 'Pas';
  return `${auction ? 'İhale' : 'Söz'}: ${bid}`;
}

function Scoreboard({
  view,
  name,
  open,
  setOpen,
}: {
  view: RoomView;
  name: (s: number) => string;
  open: boolean;
  setOpen: (f: (o: boolean) => boolean) => void;
}) {
  const g = view.game!;
  const counts = view.seats.map((s) => ({
    bacaga: g.specials.filter((e) => e.kind === 'bacagaIsYazdi' && e.player === s.seat).length,
    kizini: g.specials.filter((e) => e.kind === 'kiziniSiktirdi' && e.player === s.seat).length,
  }));
  return (
    <div className={`scoreboard ${open ? 'open' : ''}`}>
      <button className="link" onClick={() => setOpen((o) => !o)}>
        {open ? 'Skor tablosunu gizle' : 'Skor tablosu'}
      </button>
      {open && (
        <table>
          <thead>
            <tr>
              <th>El</th>
              {view.seats.map((s) => (
                <th key={s.seat}>{name(s.seat)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.results.map((r, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {r.scores.map((sc, p) => (
                  <td key={p} className={sc < 0 ? 'neg' : ''}>
                    {sc}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="total">
              <td>Toplam</td>
              {view.seats.map((s) => (
                <td key={s.seat}>{s.total}</td>
              ))}
            </tr>
            <tr>
              <td title="Bacağa İş Yazdı ya">Vale</td>
              {counts.map((c, i) => (
                <td key={i}>{c.bacaga}</td>
              ))}
            </tr>
            <tr>
              <td title="Offf Gızını Siktirtti">Kız</td>
              {counts.map((c, i) => (
                <td key={i}>{c.kizini}</td>
              ))}
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

function FinalBoard({ view, run, onLeave }: { view: RoomView; run: Run; onLeave: () => void }) {
  const rows = view.standings!;
  return (
    <div className="overlay">
      <div className="final">
        <h2>Oyun bitti</h2>
        <table>
          <thead>
            <tr>
              <th>Sıra</th>
              <th>Oyuncu</th>
              <th>Puan</th>
              <th>Lakap</th>
              <th title="Bacağa İş Yazdı ya">Vale</th>
              <th title="Offf Gızını Siktirtti">Kız</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.player} className={r.title ? `t-${r.title}` : ''}>
                <td>{r.rank}</td>
                <td>{r.name}</td>
                <td>{r.total}</td>
                <td className="title">{r.title ?? ''}</td>
                <td>{r.bacagaIsYazdi}</td>
                <td>{r.kiziniSiktirdi}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {view.seats.some((s) => s.bot) && <p className="hint center">Botlu oyun olduğu için istatistiklere yazılmadı.</p>}
        {view.mySeat >= 0 && (
          <button className="primary" onClick={() => run('room:ready', { ready: !view.seats[view.mySeat].ready })}>
            {view.seats[view.mySeat].ready ? 'Hazırım (geri al)' : 'Rövanş için Hazır'}
          </button>
        )}
        <p className="hint">
          Rövanş herkes hazır deyince başlar. Hazır: {view.seats.filter((s) => s.ready).map((s) => s.name).join(', ') || 'henüz kimse'}
        </p>
        <button className="link" onClick={() => onLeave()}>
          Odadan çık
        </button>
      </div>
    </div>
  );
}
