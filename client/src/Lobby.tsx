import { useState } from 'react';
import type { RoomView } from '../../server/rooms';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import type { AckRes } from './socket';

export type Run = (event: string, payload?: unknown) => Promise<AckRes>;

export function Lobby({ view, run }: { view: RoomView; run: Run }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/?oda=${view.code}`;
  const isHost = view.me === view.hostId;
  const full = view.seats.every((s) => s.playerId);
  const teams = VARIANTS[view.variant].teams;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* panoya erişim yok */
    }
  };

  return (
    <div className="lobby">
      <h1>Batakhane</h1>
      <h2>
        {VARIANT_NAMES[view.variant]} · {view.handsTotal} el
      </h2>
      <div className="invite">
        <span>
          Oda kodu: <b className="code">{view.code}</b>
        </span>
        <button onClick={copy}>{copied ? 'Kopyalandı' : 'Davet linkini kopyala'}</button>
      </div>

      <div className="seats">
        {view.seats.map((s) => (
          <div key={s.seat} className={s.playerId === view.me ? 'seat mine' : 'seat'}>
            <div className="seat-no">
              {s.seat + 1}. koltuk{teams ? ` · ${s.seat % 2 === 0 ? 'A' : 'B'} takımı` : ''}
            </div>
            {s.playerId ? (
              <div className="seat-name">
                {s.name} {s.playerId === view.hostId && <small>(oda sahibi)</small>}
                {!s.connected && <small className="off"> bağlı değil</small>}
              </div>
            ) : (
              <button onClick={() => run('room:sit', { seat: s.seat })}>Buraya otur</button>
            )}
          </div>
        ))}
      </div>
      {teams && <p className="hint">Karşılıklı oturanlar eştir: 1 ile 3 A takımı, 2 ile 4 B takımı.</p>}
      {view.mySeat >= 0 && <button className="link" onClick={() => run('room:stand')}>Kalk, izleyici ol</button>}
      {view.spectators.length > 0 && <p className="hint">İzleyenler: {view.spectators.join(', ')}</p>}

      {isHost ? (
        <button className="primary" disabled={!full} onClick={() => run('game:start')}>
          {full ? 'Oyunu başlat' : 'Herkesin oturması bekleniyor'}
        </button>
      ) : (
        <p className="hint">Oda sahibi oyunu başlatacak.</p>
      )}
    </div>
  );
}
