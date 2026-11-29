import { useEffect, useState } from 'react';
import type { GameRecord } from '../../server/store';
import type { Stats } from '../../server/stats';
import type { Variant } from '../../src/engine';
import { VARIANT_NAMES, VARIANTS } from '../../src/engine';
import { api, Me } from './socket';

export const VARIANT_ORDER: Variant[] = ['gommeli', 'kozmaca', 'esli'];

const VARIANT_INFO: Record<Variant, { suit: string; line: string; rules: string[] }> = {
  gommeli: {
    suit: '♠',
    line: '3 kişi · gömülü 4 kart',
    rules: [
      'Herkese 16 kart, ortaya 4 kart gömü.',
      'İhale 8 ile başlar. Herkes pas geçerse ihale zoruncuya (dağıtıcı) 7 ile kalır.',
      'İhaleyi alan gömüyü alır, 4 kart gömer, kozu söyler. Koz açılmadan kozla başlanmaz.',
      'İhaleyi tutturan aldığı el kadar, batan ihale kadar eksi yazar.',
    ],
  },
  kozmaca: {
    suit: '♣',
    line: '4 kişi · koz hep maça',
    rules: [
      'Herkese 13 kart, koz her zaman maça.',
      'Herkes kaç el alacağını söyler, zoruncu (dağıtıcı) en az 4 demek zorunda.',
      'Maça açılmadan maçayla başlanmaz.',
      'Sözünü tam tutturan söz × 10 yazar. Bir fazla ya da eksik alan batar, söz × 10 eksi yazar.',
    ],
  },
  esli: {
    suit: '♥',
    line: '4 kişi · karşılıklı eşler',
    rules: [
      'Karşılıklı oturanlar eş. Herkese 13 kart.',
      'İhale 8 ile başlar. Herkes pas geçerse ihale zoruncuya (dağıtıcı) 7 ile kalır.',
      'İhaleyi alan kozu söyler. Eşlide koz açılmadan da kozla başlanabilir.',
      'Takımın elleri birlikte sayılır.',
    ],
  },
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

export function HomePage({ me, go }: { me: Me; go: (path: string) => void }) {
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
  onJoin,
  error,
  go,
}: {
  variant: Variant;
  onCreate: () => void;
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

      <div className="join-grid">
        <section className="card-panel action-panel">
          <h2>Oyuna Gel</h2>
          <p className="hint">Yeni oda aç, çıkan kodu arkadaşlarına gönder.</p>
          <button className="big primary" onClick={onCreate}>
            Oyuna Gel
          </button>
        </section>
        <section className="card-panel action-panel">
          <h2>Kodu gir ag</h2>
          <p className="hint">Arkadaşından aldığın 4 harfli kodu yaz.</p>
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
      </div>
      {error && <p className="error center">{error}</p>}

      <section className="card-panel">
        <h2>Kurallar kısaca</h2>
        <ul className="rules">
          {VARIANT_INFO[variant].rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>Vale ile el alana "Bacağa İş Yazdı ya", kızı atıp eli alamayana "Kızını SİKTİRTİ" kartı çıkar.</li>
        </ul>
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
                <th title="Kızını SİKTİRTİ">Kız</th>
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
