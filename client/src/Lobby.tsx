import { useState } from 'react';
import type { RoomView } from '../../server/rooms';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { variantSuit } from './Pages';
import { Chat } from './Chat';
import type { Run } from './socket';

export function Lobby({ view, run, onLeave }: { view: RoomView; run: Run; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  const isHost = view.me === view.hostId;
  const teams = VARIANTS[view.variant].teams;
  const mine = view.mySeat >= 0 ? view.seats[view.mySeat] : null;
  const seated = view.seats.filter((s) => s.playerId).length;
  const readyCount = view.seats.filter((s) => s.ready).length;
  const bots = view.seats.some((s) => s.bot);
  const empty = view.seats.filter((s) => !s.playerId);
  const fillBots = async () => {
    for (let i = 0; i < empty.length; i++) await run('room:addBot');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* panoya erişim yok */
    }
  };

  return (
    <div className="page lobby">
      <button className="back" onClick={onLeave}>
        ‹ Odadan çık
      </button>
      <h1 className="page-title">
        <span className="title-suit">{variantSuit(view.variant)}</span> {VARIANT_NAMES[view.variant]}
      </h1>

      <section className="code-box">
        <span className="cb-label">Oda kodu</span>
        <span className="cb-code">{view.code}</span>
        <button onClick={copy}>{copied ? 'Kopyalandı' : 'Kodu kopyala'}</button>
        <span className="hint">Masan "Açık masalar" listesinde görünüyor. Arkadaşların oradan "Masaya katıl" diyebilir ya da bu kodu girebilir.</span>
      </section>

      <div className={`seats n${view.seats.length}`}>
        {view.seats.map((s) => (
          <div key={s.seat} className={`seat ${s.playerId === view.me ? 'mine' : ''} ${s.ready ? 'ready' : ''}`}>
            <div className="seat-no">
              {s.seat + 1}. koltuk{teams ? ` · ${s.seat % 2 === 0 ? 'A' : 'B'} takımı` : ''}
            </div>
            {s.playerId ? (
              <>
                <div className="seat-name">
                  {s.bot && <span className="bot-tag">🤖</span>}
                  {s.name}
                  {s.playerId === view.hostId && <small> · odayı açan</small>}
                </div>
                <div className={`seat-state ${s.ready ? 'on' : ''}`}>
                  {s.ready ? '✓ Hazır' : s.connected ? 'Bekliyor' : 'Bağlı değil'}
                </div>
                {s.bot && isHost && (
                  <button className="link" onClick={() => run('room:removeBot', { seat: s.seat })}>
                    Botu kaldır
                  </button>
                )}
              </>
            ) : (
              <div className="seat-actions">
                <button onClick={() => run('room:sit', { seat: s.seat })}>Buraya otur</button>
                {isHost && <button onClick={() => run('room:addBot', { seat: s.seat })}>🤖 Bot ekle</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {teams && <p className="hint center">Karşılıklı oturanlar eştir: 1 ile 3 A takımı, 2 ile 4 B takımı. Boş koltuğa tıklayıp yer değiştirebilirsin.</p>}

      {mine ? (
        <button className={`big ready-btn ${mine.ready ? 'on' : 'primary'}`} onClick={() => run('room:ready', { ready: !mine.ready })}>
          {mine.ready ? '✓ Hazırım (geri al)' : 'Hazır'}
        </button>
      ) : (
        <p className="hint center">Masa dolu, izliyorsun. Bir koltuk boşalınca oturabilirsin.</p>
      )}
      {isHost && empty.length > 0 && (
        <p className="center">
          <button className="link" onClick={fillBots}>
            Boş koltukları botlarla doldur
          </button>
        </p>
      )}
      {bots && <p className="hint center">Masada bot var. Bu oyun istatistiklere ve "Yaz Bozcu Gel" skorlarına yazılmaz.</p>}
      <p className="hint center">
        {seated < view.seats.length
          ? `${view.seats.length - seated} kişi daha bekleniyor.`
          : `Herkes hazır deyince oyun başlar (${readyCount}/${view.seats.length}).`}
      </p>

      <div className="lobby-settings">
        <label>
          Oyun
          <select
            value={view.targetScore ? `p${view.targetScore}` : `h${view.handsTotal}`}
            disabled={!isHost}
            onChange={(e) => {
              const v = e.target.value;
              if (v[0] === 'p') run('room:target', { target: Number(v.slice(1)) });
              else run('room:hands', { hands: Number(v.slice(1)) });
            }}
          >
            <optgroup label="El sayılı">
              {[1, 3, 5, 7, 9, 11].map((n) => (
                <option key={n} value={`h${n}`}>
                  {n} el
                </option>
              ))}
            </optgroup>
            <optgroup label="Puanlı (ilk ulaşan kazanır)">
              {[75, 100, 120].map((n) => (
                <option key={n} value={`p${n}`}>
                  {n} puan
                </option>
              ))}
            </optgroup>
            {!view.targetScore && ![1, 3, 5, 7, 9, 11].includes(view.handsTotal) && <option value={`h${view.handsTotal}`}>{view.handsTotal} el</option>}
          </select>
        </label>
        {!isHost && <span className="hint">Oyun türünü odayı açan seçer.</span>}
        {view.spectators.length > 0 && <span className="hint">İzleyenler: {view.spectators.join(', ')}</span>}
      </div>
      <Chat view={view} run={run} mode="panel" />
    </div>
  );
}
