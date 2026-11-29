import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Card, Suit } from '../../src/cards';
import { cardName, sameCard, sortHand, SUIT_NAMES } from '../../src/cards';
import { SPECIAL_NAMES, VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { CardBack, CardView, SUIT_SYMBOL } from './CardView';
import type { Run } from './Lobby';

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

export function Table({ view, run }: { view: RoomView; run: Run }) {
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

  const minBid = cfg.auction ? Math.max(cfg.minBid, (g.highBid ?? cfg.minBid - 1) + 1) : cfg.minBid;
  const bidOptions: number[] = [];
  for (let b = minBid; b <= cfg.maxBid; b++) bidOptions.push(b);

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
      <header className="topbar">
        <b>Batakhane</b>
        <span>
          {VARIANT_NAMES[view.variant]} · El {Math.min(g.handNo + 1, view.handsTotal)}/{view.handsTotal} · Oda {view.code}
        </span>
        <span className="trump">
          Koz: {g.trump ? <b className={g.trump === 'H' || g.trump === 'D' ? 'red' : ''}>{SUIT_SYMBOL[g.trump]} {SUIT_NAMES[g.trump]}</b> : '?'}
          {g.highBid !== null && g.bidder !== null && cfg.auction && (
            <> · İhale: {name(g.bidder)} {g.highBid}</>
          )}
        </span>
      </header>

      <div className={`felt n${n}`}>
        {view.seats.map((s) => {
          const p = pos(s.seat);
          if (p === 'bottom' && me >= 0) return null;
          return (
            <div key={s.seat} className={`opponent ${p} ${g.turn === s.seat && !view.finished ? 'active' : ''}`}>
              <div className="pname">
                {name(s.seat)}
                {!s.connected && <small className="off"> (koptu)</small>}
                {s.seat === g.dealer && <small className="dealer"> · dağıtıcı</small>}
              </div>
              <CardBack count={s.cardCount} />
              <div className="pinfo">
                {bidLabel(s.bid, cfg.auction)} · Aldığı: {s.tricksWon} · Puan: {s.total}
              </div>
            </div>
          );
        })}

        <div className={`trick ${trick ? '' : 'last'}`}>
          {shownTrick?.plays.map((pl) => (
            <div key={pl.player} className={`tcard ${pos(pl.player)} ${shownTrick.winner === pl.player ? 'won' : ''}`}>
              <CardView card={pl.card} small />
            </div>
          ))}
          {!trick && g.lastTrick && g.lastTrick.winner !== undefined && (
            <div className="trick-label">Son eli {name(g.lastTrick.winner)} aldı</div>
          )}
        </div>

        <div className="status">{phaseText()}</div>
      </div>

      {me >= 0 && (
        <div className={`me ${myTurn ? 'active' : ''}`}>
          <div className="pinfo">
            <b>{name(me)}</b> · {bidLabel(view.seats[me].bid, cfg.auction)} · Aldığın: {view.seats[me].tricksWon} · Puan:{' '}
            {view.seats[me].total}
            {cfg.teams && <> · Eşin: {name((me + 2) % 4)}</>}
          </div>

          {myTurn && g.phase === 'bidding' && (
            <div className="actions">
              {cfg.auction && <button onClick={() => act({ type: 'bid', bid: 'pass' })}>Pas</button>}
              {bidOptions.map((b) => (
                <button key={b} onClick={() => act({ type: 'bid', bid: b })}>
                  {b}
                </button>
              ))}
            </div>
          )}

          {myTurn && g.phase === 'burying' && (
            <div className="actions">
              <span>Gömmek için {cfg.kitty} kart seç ({selected.length}/{cfg.kitty})</span>
              <button className="primary" disabled={selected.length !== cfg.kitty} onClick={() => act({ type: 'bury', cards: selected })}>
                Göm
              </button>
            </div>
          )}

          {myTurn && g.phase === 'trump' && (
            <div className="actions">
              <span>Kozu seç:</span>
              {(['S', 'H', 'D', 'C'] as Suit[]).map((s) => (
                <button key={s} className={s === 'H' || s === 'D' ? 'red' : ''} onClick={() => act({ type: 'trump', suit: s })}>
                  {SUIT_SYMBOL[s]} {SUIT_NAMES[s]}
                </button>
              ))}
            </div>
          )}

          <div className="hand">
            {hand.map((c) => (
              <CardView
                key={`${c.suit}${c.rank}`}
                card={c}
                selected={selected.some((s) => sameCard(s, c))}
                disabled={g.phase === 'playing' && myTurn && !isLegal(c)}
                onClick={myTurn && (g.phase === 'burying' || g.phase === 'playing') ? () => onCard(c) : undefined}
              />
            ))}
          </div>
          {g.buried.length > 0 && (
            <div className="hint">
              Gömdüğün kartlar: {g.buried.map((c) => cardName(c)).join(', ')}
            </div>
          )}
        </div>
      )}

      <Scoreboard view={view} name={name} />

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

      {view.finished && view.standings && <FinalBoard view={view} run={run} />}
    </div>
  );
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

function FinalBoard({ view, run }: { view: RoomView; run: Run }) {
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
        {view.me === view.hostId ? (
          <button className="primary" onClick={() => run('game:start')}>
            Rövanş
          </button>
        ) : (
          <p className="hint">Rövanşı oda sahibi başlatır.</p>
        )}
      </div>
    </div>
  );
}
