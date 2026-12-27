import { useEffect, useState } from 'react';
import type { OpenTable } from '../../server/rooms';
import type { Variant } from '../../src/engine';
import { VARIANT_NAMES } from '../../src/engine';
import { socket } from './socket';

/** Sunucudaki masaları birkaç saniyede bir yeniler. */
export function useTables() {
  const [tables, setTables] = useState<OpenTable[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => socket.emit('rooms:list', {}, (t: OpenTable[]) => alive && setTables(t));
    load();
    const iv = setInterval(load, 3000);
    socket.on('connect', load);
    return () => {
      alive = false;
      clearInterval(iv);
      socket.off('connect', load);
    };
  }, []);
  return tables;
}

/** Açık masalar listesi. variant verilirse sadece o oyunun masaları gösterilir. */
export function TablesPanel({ variant, onJoin }: { variant?: Variant; onJoin: (code: string) => void }) {
  const all = useTables();
  const tables = all?.filter((t) => !variant || t.variant === variant);
  return (
    <section className="card-panel tables-panel">
      <h2>Açık masalar</h2>
      {!tables && <p className="hint">Yükleniyor...</p>}
      {tables && tables.length === 0 && (
        <p className="hint">Şu an açık masa yok. "Oyuna Gel" ile sen aç, arkadaşların burada görsün.</p>
      )}
      {tables && tables.length > 0 && (
        <ul className="table-list">
          {tables.map((t) => {
            const joinable = !t.playing && t.free > 0;
            return (
              <li key={t.code} className={joinable ? 'open' : ''}>
                <div className="tl-main">
                  <span className="tl-title">
                    {!variant && <span className="tl-variant">{VARIANT_NAMES[t.variant]} · </span>}
                    {t.host} masası
                  </span>
                  <span className="tl-sub">
                    {t.players.join(', ') || 'Boş'}
                    {t.bots > 0 && ' · botlu'}
                  </span>
                </div>
                <span className={`tl-state ${joinable ? 'on' : ''}`}>
                  {t.playing ? `Oyunda · ${t.targetScore ? `${t.handNo}. el · ${t.targetScore} puan` : `${t.handNo}/${t.handsTotal}`}` : t.free > 0 ? `${t.seats - t.free}/${t.seats} · ${t.free} yer boş` : 'Dolu'}
                </span>
                <button className={joinable ? 'primary' : ''} onClick={() => onJoin(t.code)}>
                  {joinable ? 'Masaya katıl' : 'İzle'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
