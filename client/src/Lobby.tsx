import { useState } from 'react';
import type { RoomView } from '../../server/rooms';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { variantSuit } from './Pages';
import type { Run } from './socket';

export function Lobby({ view, run, onLeave }: { view: RoomView; run: Run; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  const isHost = view.me === view.hostId;
  const teams = VARIANTS[view.variant].teams;
  const mine = view.mySeat >= 0 ? view.seats[view.mySeat] : null;
  const seated = view.seats.filter((s) => s.playerId).length;
  const readyCount = view.seats.filter((s) => s.ready).length;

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
        <span className="hint">Arkadaşların "Kodu gir ag" kısmına bu kodu yazsın.</span>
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
                  {s.name}
                  {s.playerId === view.hostId && <small> · odayı açan</small>}
                </div>
                <div className={`seat-state ${s.ready ? 'on' : ''}`}>
                  {s.ready ? '✓ Hazır' : s.connected ? 'Bekliyor' : 'Bağlı değil'}
                </div>
              </>
            ) : (
              <button onClick={() => run('room:sit', { seat: s.seat })}>Buraya otur</button>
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
      <p className="hint center">
        {seated < view.seats.length
          ? `${view.seats.length - seated} kişi daha bekleniyor.`
          : `Herkes hazır deyince oyun başlar (${readyCount}/${view.seats.length}).`}
      </p>

      <div className="lobby-settings">
        <label>
          El sayısı
          <select value={view.handsTotal} disabled={!isHost} onChange={(e) => run('room:hands', { hands: Number(e.target.value) })}>
            {[3, 6, 9, 12, 15, 18, 24].map((n) => (
              <option key={n} value={n}>
                {n} el
              </option>
            ))}
          </select>
        </label>
        {!isHost && <span className="hint">El sayısını odayı açan seçer.</span>}
        {view.spectators.length > 0 && <span className="hint">İzleyenler: {view.spectators.join(', ')}</span>}
      </div>
    </div>
  );
}
