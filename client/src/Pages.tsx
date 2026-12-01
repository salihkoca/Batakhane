import { useEffect, useState } from 'react';
import type { GameRecord } from '../../server/store';
import type { Stats } from '../../server/stats';
import type { Variant } from '../../src/engine';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { RULES } from './rules';
import { api, Me, UserRow } from './socket';
import { TablesPanel } from './Tables';

export const VARIANT_ORDER: Variant[] = ['gommeli', 'kozmaca', 'esli'];

const VARIANT_INFO: Record<Variant, { suit: string; line: string }> = {
  gommeli: { suit: '♠', line: '3 kişi · gömülü 4 kart · ihale 8 ile başlar' },
  kozmaca: { suit: '♣', line: '4 kişi · koz hep maça · tam söz' },
  esli: { suit: '♥', line: '4 kişi · karşılıklı eşler · ihale 8 ile başlar' },
};

export function variantSuit(v: Variant) {
  return VARIANT_INFO[v].suit;
}

function fmtDate(ms: number) {
  return new Date(ms).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function useGames() {
  const [data, setData] = useState<{ games: GameRecord[]; stats: Stats } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.games().then(setData, (e) => setError(e.message));
  }, []);
  return { data, error };
}

// ---------------- Ana Sayfa ----------------

export function HomePage({ me, go, onJoin }: { me: Me; go: (path: string) => void; onJoin: (code: string) => void }) {
  const { data } = useGames();
  const mine = data?.games.filter((g) => g.players.some((p) => p.userId === me.id)) ?? [];
  const wins = (v: Variant) => mine.filter((g) => g.variant === v && g.players.find((p) => p.userId === me.id)?.title === 'Kink').length;

  return (
    <div className="page">
      <header className="hero">
        <span className="brand-suits">♠ ♥ ♦ ♣</span>
        <h1>Batakhane</h1>
        <p>Hoş geldin, {me.username}.</p>
      </header>

      <div className="big-links">
        <button className="big-link" onClick={() => go('#/batak')}>
          <span className="bl-suit">♠</span>
          <span className="bl-title">Batak mıdır ?</span>
          <span className="bl-sub">Oyun seç, oda aç ya da koda katıl</span>
        </button>
        <button className="big-link" onClick={() => go('#/skor')}>
          <span className="bl-suit red">♥</span>
          <span className="bl-title">Yaz Bozcu Gel</span>
          <span className="bl-sub">Eski oyunların skorları ve istatistikler</span>
        </button>
      </div>

      <TablesPanel onJoin={onJoin} />

      <section className="card-panel">
        <h2>Senin karnen</h2>
        <div className="mini-stats">
          {VARIANT_ORDER.map((v) => (
            <div key={v} className="mini-stat">
              <span className="ms-label">{VARIANT_NAMES[v]}</span>
              <span className="ms-value">{wins(v)}</span>
              <span className="ms-sub">galibiyet · {mine.filter((g) => g.variant === v).length} oyun</span>
            </div>
          ))}
        </div>
      </section>

      <UsersPanel meId={me.id} />

      {data && data.games.length > 0 && (
        <section className="card-panel">
          <h2>Son oyunlar</h2>
          {data.games.slice(0, 3).map((g) => (
            <GameRow key={g.id} g={g} meId={me.id} />
          ))}
          <button className="link" onClick={() => go('#/skor')}>
            Hepsini gör
          </button>
        </section>
      )}
    </div>
  );
}

function UsersPanel({ meId }: { meId: string }) {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.users().then(setUsers, (e) => setError(e.message));
  }, []);
  return (
    <section className="card-panel">
      <h2>Kullanıcılar{users ? ` (${users.length})` : ''}</h2>
      {error && <p className="error">{error}</p>}
      {users && (
        <ul className="user-list">
          {users.map((u) => (
            <li key={u.id} className={u.id === meId ? 'me' : ''}>
              <span className="ul-avatar">{u.username.slice(0, 1).toLocaleUpperCase('tr')}</span>
              <span className="ul-name">{u.username}</span>
              <span className="ul-sub">
                {u.games} oyun · {u.kink} Kink · {new Date(u.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------- Batak mıdır ? ----------------

export function BatakPage({ go }: { go: (path: string) => void }) {
  return (
    <div className="page">
      <h1 className="page-title">Batak mıdır ?</h1>
      <p className="page-sub">Ne oynuyoruz?</p>
      <div className="variant-list">
        {VARIANT_ORDER.map((v) => (
          <button key={v} className={`variant-btn v-${v}`} onClick={() => go(`#/batak/${v}`)}>
            <span className="vb-suit">{VARIANT_INFO[v].suit}</span>
            <span className="vb-text">
              <span className="vb-title">{VARIANT_NAMES[v]}</span>
              <span className="vb-sub">{VARIANT_INFO[v].line}</span>
            </span>
            <span className="vb-arrow">›</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------- Oyun sayfası: Oyuna Gel / Kodu gir ag ----------------

export function VariantPage({
  variant,
  onCreate,
  onBots,
  onJoin,
  error,
  go,
}: {
  variant: Variant;
  onCreate: () => void;
  onBots: () => void;
  onJoin: (code: string) => void;
  error: string;
  go: (path: string) => void;
}) {
  const [code, setCode] = useState('');
  return (
    <div className="page">
      <button className="back" onClick={() => go('#/batak')}>
        ‹ Batak mıdır ?
      </button>
      <h1 className="page-title">
        <span className="title-suit">{VARIANT_INFO[variant].suit}</span> {VARIANT_NAMES[variant]}
      </h1>
      <p className="page-sub">{VARIANT_INFO[variant].line}</p>

      <TablesPanel variant={variant} onJoin={onJoin} />

      <div className="join-grid">
        <section className="card-panel action-panel">
          <h2>Oyuna Gel</h2>
          <p className="hint">Yeni masa aç. Masan herkesin "Açık masalar" listesinde görünür.</p>
          <button className="big primary" onClick={onCreate}>
            Oyuna Gel
          </button>
        </section>
        <section className="card-panel action-panel">
          <h2>Kodu gir ag</h2>
          <p className="hint">Masa listede yoksa arkadaşından aldığın 4 harfli kodu yaz.</p>
          <form
            className="code-form"
            onSubmit={(e) => {
              e.preventDefault();
              onJoin(code);
            }}
          >
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜ]/g, ''))}
              maxLength={4}
              placeholder="ABCD"
              aria-label="Oda kodu"
            />
            <button className="big" disabled={code.length !== 4}>
              Bağlan
            </button>
          </form>
        </section>
        <section className="card-panel action-panel">
          <h2>Botlarla oyna</h2>
          <p className="hint">Tek başına botlara karşı oyna. Bu oyunlar istatistiklere yazılmaz.</p>
          <button className="big" onClick={onBots}>
            Botlarla oyna
          </button>
        </section>
      </div>
      {error && <p className="error center">{error}</p>}

      <section className="card-panel rules-panel">
        <h2>Oyunun kuralları</h2>
        {RULES[variant].map((sec) => (
          <div key={sec.title} className="rule-sec">
            <h3>{sec.title}</h3>
            <ul className="rules">
              {sec.items.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

// ---------------- Yaz Bozcu Gel ----------------

function GameRow({ g, meId }: { g: GameRecord; meId: string }) {
  const players = g.players.slice().sort((a, b) => a.rank - b.rank || a.seat - b.seat);
  return (
    <div className="game-row">
      <div className="gr-head">
        <span className={`gr-variant v-${g.variant}`}>
          {VARIANT_INFO[g.variant].suit} {VARIANT_NAMES[g.variant]}
        </span>
        <span className="gr-date">{fmtDate(g.playedAt)}</span>
      </div>
      <div className="gr-players">
        {players.map((p) => (
          <span key={p.userId} className={`gr-player ${p.userId === meId ? 'me' : ''} ${p.title ? `t-${p.title}` : ''}`}>
            <b>{p.username}</b> {p.total}
            {p.title && <em>{p.title}</em>}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ScoresPage({ me }: { me: Me }) {
  const { data, error } = useGames();
  const [tab, setTab] = useState<'history' | Variant>('history');

  return (
    <div className="page">
      <h1 className="page-title">Yaz Bozcu Gel</h1>
      <p className="page-sub">Yazılan bozulmaz.</p>
      <div className="seg wide">
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>
          Geçmiş
        </button>
        {VARIANT_ORDER.map((v) => (
          <button key={v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>
            {VARIANT_NAMES[v]}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="hint">Yükleniyor...</p>}

      {data && tab === 'history' && (
        <section className="card-panel">
          {data.games.length === 0 ? (
            <p className="hint">Henüz bitmiş oyun yok. İlk oyunu oynayın, buraya yazılsın.</p>
          ) : (
            data.games.map((g) => <GameRow key={g.id} g={g} meId={me.id} />)
          )}
        </section>
      )}

      {data && tab !== 'history' && <VariantStats variant={tab} stats={data.stats} meId={me.username} />}
    </div>
  );
}

function VariantStats({ variant, stats, meId }: { variant: Variant; stats: Stats; meId: string }) {
  const s = stats.byVariant[variant];
  if (s.games === 0) return <section className="card-panel"><p className="hint">{VARIANT_NAMES[variant]} henüz hiç oynanmadı.</p></section>;
  const teams = VARIANTS[variant].teams;
  return (
    <>
      {teams && (
        <section className="card-panel">
          <h2>Eşler</h2>
          <div className="table-scroll">
            <table className="stats">
              <thead>
                <tr>
                  <th className="left">Eşler</th>
                  <th>Oyun</th>
                  <th>Galibiyet</th>
                  <th>Oran</th>
                </tr>
              </thead>
              <tbody>
                {s.pairs.map((p) => (
                  <tr key={p.players.join('|')}>
                    <td className="left">
                      {p.players[0]} & {p.players[1]}
                    </td>
                    <td>{p.played}</td>
                    <td className="strong">{p.wins}</td>
                    <td>%{Math.round((100 * p.wins) / p.played)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="card-panel">
        <h2>{teams ? 'Oyuncular' : `${VARIANT_NAMES[variant]} · ${s.games} oyun`}</h2>
        <div className="table-scroll">
          <table className="stats">
            <thead>
              <tr>
                <th className="left">Oyuncu</th>
                <th>Oyun</th>
                <th>Galibiyet</th>
                <th>Kink</th>
                {!teams && <th>Barnahçı</th>}
                <th>Gavaşlayan</th>
                <th title="Bacağa İş Yazdı ya">Vale</th>
                <th title="Offf Gızını Siktirtti">Kız</th>
                <th>Puan</th>
              </tr>
            </thead>
            <tbody>
              {s.players.map((p) => (
                <tr key={p.username} className={p.username === meId ? 'me' : ''}>
                  <td className="left">{p.username}</td>
                  <td>{p.played}</td>
                  <td className="strong">{p.wins}</td>
                  <td>{p.kink}</td>
                  {!teams && <td>{p.barnahci}</td>}
                  <td>{p.gavaslayan}</td>
                  <td>{p.bacagaIsYazdi}</td>
                  <td>{p.kiziniSiktirdi}</td>
                  <td>{p.totalPoints}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
