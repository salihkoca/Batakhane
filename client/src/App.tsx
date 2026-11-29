import { useEffect, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Variant } from '../../src/engine';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { emit, saveName, savedName, socket } from './socket';
import { Lobby } from './Lobby';
import { Table } from './Table';

function codeFromUrl(): string {
  return new URLSearchParams(location.search).get('oda')?.toUpperCase() ?? '';
}

export function App() {
  const [view, setView] = useState<RoomView | null>(null);
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState(codeFromUrl());
  const [variant, setVariant] = useState<Variant>('gommeli');
  const [hands, setHands] = useState(12);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    const onState = (v: RoomView) => {
      setView(v);
      try {
        sessionStorage.setItem('batakhane.joined', v.code);
      } catch {
        /* yok say */
      }
      const url = new URL(location.href);
      url.searchParams.set('oda', v.code);
      history.replaceState(null, '', url);
    };
    const onConnect = () => {
      setConnected(true);
      // Bağlantı koparsa ya da sayfa yenilenirse, bu sekme daha önce girdiği odaya geri döner.
      // Davet linkiyle yeni açılan sekme ise önce adını sorar.
      const c = codeFromUrl();
      const n = savedName();
      let joined = '';
      try {
        joined = sessionStorage.getItem('batakhane.joined') ?? '';
      } catch {
        /* yok say */
      }
      if (c && n && joined === c) void emit('room:join', { code: c, name: n });
    };
    const onDisconnect = () => setConnected(false);
    socket.on('room:state', onState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    if (socket.connected) onConnect();
    return () => {
      socket.off('room:state', onState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  const run = async (event: string, payload?: unknown) => {
    setError('');
    const res = await emit(event, payload);
    if (!res.ok) setError(res.error);
    return res;
  };

  const needName = () => {
    if (!name.trim()) {
      setError('Önce adını yaz');
      return true;
    }
    saveName(name.trim());
    return false;
  };

  if (!view) {
    return (
      <div className="home">
        <h1>Batakhane</h1>
        <p className="tagline">Gömmeli, koz maça, eşli batak. Kink kim, Gavaşlayan kim, masada belli olur.</p>
        {!connected && <p className="warn">Sunucuya bağlanılıyor...</p>}
        <label>
          Adın
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="ör. Salih" />
        </label>

        <div className="panels">
          <section className="panel">
            <h2>Odaya katıl</h2>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="Oda kodu" />
            <button
              onClick={() => !needName() && run('room:join', { code, name: name.trim() })}
              disabled={code.length !== 4}
            >
              Katıl
            </button>
          </section>

          <section className="panel">
            <h2>Yeni oda aç</h2>
            <div className="variants">
              {(Object.keys(VARIANTS) as Variant[]).map((v) => (
                <label key={v} className={variant === v ? 'chip on' : 'chip'}>
                  <input type="radio" checked={variant === v} onChange={() => setVariant(v)} />
                  {VARIANT_NAMES[v]} <small>({VARIANTS[v].players} kişi)</small>
                </label>
              ))}
            </div>
            <label>
              El sayısı
              <input type="number" min={1} max={60} value={hands} onChange={(e) => setHands(Number(e.target.value))} />
            </label>
            <button onClick={() => !needName() && run('room:create', { name: name.trim(), variant, handsTotal: hands })}>
              Oda aç
            </button>
          </section>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="app">
      {!connected && <div className="banner warn">Bağlantı koptu, yeniden bağlanılıyor...</div>}
      {view.started ? <Table view={view} run={run} /> : <Lobby view={view} run={run} />}
      {error && (
        <div className="toast error" onClick={() => setError('')}>
          {error}
        </div>
      )}
    </div>
  );
}
