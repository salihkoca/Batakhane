import { useCallback, useEffect, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Variant } from '../../src/engine';
import { VARIANTS } from '../../src/engine';
import { AuthPage } from './Auth';
import { Lobby } from './Lobby';
import { Menu, Page } from './Menu';
import { BatakPage, HomePage, ScoresPage, VariantPage } from './Pages';
import { api, emit, Me, socket } from './socket';
import { Table } from './Table';

// Basit adres yönlendirmesi: #/  #/batak  #/batak/kozmaca  #/skor  #/oda/ABCD
type Route =
  | { name: 'home' }
  | { name: 'batak' }
  | { name: 'variant'; variant: Variant }
  | { name: 'scores' }
  | { name: 'room'; code: string };

function parseRoute(): Route {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'batak' && parts[1] && parts[1] in VARIANTS) return { name: 'variant', variant: parts[1] as Variant };
  if (parts[0] === 'batak') return { name: 'batak' };
  if (parts[0] === 'skor') return { name: 'scores' };
  if (parts[0] === 'oda' && parts[1]) return { name: 'room', code: decodeURIComponent(parts[1]).toLocaleUpperCase('tr') };
  return { name: 'home' };
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [route, setRoute] = useState<Route>(parseRoute);
  const [view, setView] = useState<RoomView | null>(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  const go = useCallback((hash: string) => {
    setError('');
    if (location.hash === hash) setRoute(parseRoute());
    else location.hash = hash;
  }, []);

  useEffect(() => {
    api.me().then(setMe, () => setMe(null));
    const onHash = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Giriş yapınca canlı bağlantıyı aç
  useEffect(() => {
    if (!me) return;
    const onState = (v: RoomView) => setView(v);
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('room:state', onState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.connect();
    return () => {
      socket.off('room:state', onState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [me]);

  // Oda adresindeysek (davet linki, sayfa yenileme ya da bağlantı kopması) odaya gir
  useEffect(() => {
    if (!me || !connected || route.name !== 'room') return;
    if (view?.code === route.code) return;
    void emit('room:join', { code: route.code }).then((res) => {
      if (!res.ok) {
        setError(res.error);
        setView(null);
      }
    });
  }, [me, connected, route, view?.code]);

  // Oda dışına çıkınca odadan ayrıl
  useEffect(() => {
    if (route.name !== 'room' && view) {
      void emit('room:leave');
      setView(null);
    }
  }, [route.name]);

  const run = async (event: string, payload?: unknown) => {
    setError('');
    const res = await emit(event, payload);
    if (!res.ok) setError(res.error);
    return res;
  };

  const createRoom = async (variant: Variant, withBots = false) => {
    const res = await run('room:create', { variant });
    if (!res.ok || !res.code) return;
    if (withBots) for (let i = 1; i < VARIANTS[variant].players; i++) await run('room:addBot');
    go(`#/oda/${res.code}`);
  };

  const joinRoom = async (code: string) => {
    const res = await run('room:join', { code });
    if (res.ok && res.code) go(`#/oda/${res.code}`);
  };

  const leave = () => {
    void emit('room:leave');
    setView(null);
    go(view ? `#/batak/${view.variant}` : '#/batak');
  };

  const logout = async () => {
    await api.logout().catch(() => undefined);
    setView(null);
    setMe(null);
    location.hash = '#/';
  };

  if (me === undefined) return <div className="splash">♠</div>;
  if (me === null) return <AuthPage onLogin={setMe} />;

  const menuPage: Page | null =
    route.name === 'home' ? 'home' : route.name === 'scores' ? 'scores' : route.name === 'room' ? null : 'batak';
  const inGame = route.name === 'room' && view?.started;

  let content: JSX.Element;
  switch (route.name) {
    case 'home':
      content = <HomePage me={me} go={go} onJoin={joinRoom} />;
      break;
    case 'batak':
      content = <BatakPage go={go} />;
      break;
    case 'variant':
      content = (
        <VariantPage variant={route.variant} onCreate={() => createRoom(route.variant)} onBots={() => createRoom(route.variant, true)} onJoin={joinRoom} error={error} go={go} />
      );
      break;
    case 'scores':
      content = <ScoresPage me={me} />;
      break;
    case 'room':
      content = !view ? (
        <div className="page">
          <p className="hint center">{error ? error : 'Odaya bağlanılıyor...'}</p>
          {error && (
            <button className="big" onClick={() => go('#/batak')}>
              Batak mıdır ?
            </button>
          )}
        </div>
      ) : view.started ? (
        <Table view={view} run={run} onLeave={leave} />
      ) : (
        <Lobby view={view} run={run} onLeave={leave} />
      );
      break;
  }

  return (
    <div className={`app ${inGame ? 'in-game' : 'shell'}`}>
      {!connected && <div className="banner warn">Sunucuya bağlanılıyor...</div>}
      {content}
      <Menu current={menuPage} username={me.username} onNavigate={(p) => go(p === 'home' ? '#/' : p === 'batak' ? '#/batak' : '#/skor')} onLogout={logout} />
      {error && route.name !== 'variant' && view && (
        <div className="toast error" onClick={() => setError('')}>
          {error}
        </div>
      )}
    </div>
  );
}
