import React, { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Card, Suit } from '../../src/cards';
import { cardName, sameCard, sortHand, SUIT_NAMES } from '../../src/cards';
import { SPECIAL_NAMES, VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { CardBack, CardBackView, CardView, SUIT_SYMBOL } from './CardView';
import { Chat } from './Chat';
import type { Run } from './socket';
import { playShuffle, setSoundOn, soundOn } from './sound';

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
  const myTurn = me >= 0 && g.turn === me && !view.finished;

  const [selected, setSelected] = useState<Card[]>([]);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [handSummary, setHandSummary] = useState<number | null>(null);
  const seenSpecials = useRef(g.specials.length);
  const seenResults = useRef(g.results.length);

  // Özel kart çıkınca büyük afiş
  useEffect(() => {
    if (g.specials.length > seenSpecials.current) {
      const e = g.specials[g.specials.length - 1];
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
  const isLegal = (c: Card) => g.legal.some((l) => sameCard(l, c));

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
  const shownTrick = trick ?? g.lastTrick;

  const range = g.bidRange;
  const bidOptions: number[] = [];
  if (range) for (let b = range.min; b <= range.max; b++) bidOptions.push(b);

  const phaseText = () => {
    if (view.finished) return 'Oyun bitti';
    const who = g.turn === me ? 'Sıra sende' : `Sıra: ${name(g.turn)}`;
    switch (g.phase) {
      case 'bidding':
        return `${cfg.auction ? 'İhale' : 'Söz'} · ${who}`;
      case 'burying':
        return `${name(g.turn)} gömüyü aldı, ${cfg.kitty} kart gömüyor`;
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
          <span className="counter">
            {Math.min(g.handNo + 1, view.handsTotal)}/{view.handsTotal}
          </span>
          <span className="room">Oda {view.code}</span>
        </div>
        <div className="tb-title">{VARIANT_NAMES[view.variant].toLocaleUpperCase('tr')}</div>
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
        </div>
      </header>

      <div className={`felt n${n}${shuffling !== null ? " shuffling" : ""}`}>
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
              />
              <CardBack count={s.cardCount} />
            </div>
          );
        })}

        <div className={`trick ${trick ? '' : 'last'}`}>
          {shownTrick?.plays.map((pl, i) => (
            <div
              key={pl.player}
              className={`tcard ${pos(pl.player)} ${shownTrick.winner === pl.player ? 'won' : ''}`}
              style={{ zIndex: i }}
            >
              <CardView card={pl.card} />
            </div>
          ))}
          {!trick && g.lastTrick && g.lastTrick.winner !== undefined && (
            <div className="trick-label">Son eli {name(g.lastTrick.winner)} aldı</div>
          )}
        </div>

        <div className={`status ${myTurn ? 'mine' : ''}`}>{shuffling !== null ? `${name(g.dealer)} kartları karıyor...` : phaseText()}</div>

        {shuffling !== null && <ShuffleDeck key={shuffling} targets={view.seats.map((s) => pos(s.seat))} />}
      </div>

      {me >= 0 && (
        <div className={`hand-area ${myTurn ? 'active' : ''}`}>
          {myTurn && g.phase === 'bidding' && (
            <div className="actions">
              <span className="act-label">
                {range?.forced
                  ? cfg.auction
                    ? 'Zoruncusun. Pas dersen ve kimse 8 demezse ihale sana 7 ile kalır:'
                    : `Zoruncusun, en az ${range.min} demelisin:`
                  : cfg.auction
                    ? 'İhale:'
                    : 'Kaç el alacaksın?'}
              </span>
              {range?.canPass && (
                <button className="pass" onClick={() => act({ type: 'bid', bid: 'pass' })}>
                  {range.forced ? 'Pas (7 bende)' : 'Pas'}
                </button>
              )}
              {bidOptions.map((b) => (
                <button key={b} className="num" onClick={() => act({ type: 'bid', bid: b })}>
                  {b}
                </button>
              ))}
            </div>
          )}

          {myTurn && g.phase === 'burying' && (
            <div className="actions">
              <span className="act-label">
                Gömmek için {cfg.kitty} kart seç ({selected.length}/{cfg.kitty})
              </span>
              <button className="primary" disabled={selected.length !== cfg.kitty} onClick={() => act({ type: 'bury', cards: selected })}>
                Göm
              </button>
            </div>
          )}

          {myTurn && g.phase === 'trump' && (
            <div className="actions">
              <span className="act-label">Kozu seç:</span>
              {(['S', 'H', 'D', 'C'] as Suit[]).map((s) => (
                <button key={s} className={`suit-btn ${s === 'H' || s === 'D' ? 'red' : ''}`} onClick={() => act({ type: 'trump', suit: s })}>
                  {SUIT_SYMBOL[s]} {SUIT_NAMES[s]}
                </button>
              ))}
            </div>
          )}

          <div className={`hand ${shuffling !== null ? 'deal-in' : ''}`}>
            {hand.map((c, i) => (
              <CardView
                key={`${c.suit}${c.rank}`}
                card={c}
                style={{ ...fanStyle(i, hand.length), '--i': i } as React.CSSProperties}
                selected={selected.some((s) => sameCard(s, c))}
                disabled={g.phase === 'playing' && myTurn && !isLegal(c)}
                onClick={myTurn && (g.phase === 'burying' || g.phase === 'playing') ? () => onCard(c) : undefined}
              />
            ))}
          </div>
          {g.buried.length > 0 && (
            <div className="hint">Gömdüğün kartlar: {g.buried.map((c) => cardName(c)).join(', ')}</div>
          )}
          {cfg.teams && <div className="hint">Eşin: {name((me + 2) % 4)}</div>}
        </div>
      )}

      <Scoreboard view={view} name={name} />

      <Chat view={view} run={run} mode="float" />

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
}) {
  const [c1, c2] = AVATAR_COLORS[props.seat % AVATAR_COLORS.length];
  return (
    <div className={`pbox ${props.active ? 'active' : ''} ${props.className ?? ''}`}>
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
const SHUFFLE_MS = 2600;
const DECK = 12;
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

function fanStyle(i: number, n: number) {
  const mid = (n - 1) / 2;
  const off = i - mid;
  const step = n > 14 ? 1.6 : 2.2;
  return {
    '--rot': `${off * step}deg`,
    '--lift': `${Math.abs(off) * Math.abs(off) * (n > 14 ? 0.3 : 0.45)}px`,
    '--ov': n > 17 ? '-48px' : n > 14 ? '-40px' : '-30px',
    zIndex: i,
  } as React.CSSProperties;
}

function bidLabel(bid: number | 'pass' | null, auction: boolean) {
  if (bid === null) return auction ? 'İhale: -' : 'Söz: -';
  if (bid === 'pass') return 'Pas';
  return `${auction ? 'İhale' : 'Söz'}: ${bid}`;
}

function Scoreboard({ view, name }: { view: RoomView; name: (s: number) => string }) {
  const g = view.game!;
  const [open, setOpen] = useState(false);
  const counts = view.seats.map((s) => ({
    bacaga: g.specials.filter((e) => e.kind === 'bacagaIsYazdi' && e.player === s.seat).length,
    kizini: g.specials.filter((e) => e.kind === 'kiziniSiktirdi' && e.player === s.seat).length,
  }));
  return (
    <div className="scoreboard">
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
              <td title="Kızını SİKTİRTİ">Kız</td>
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
              <th title="Kızını SİKTİRTİ">Kız</th>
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
