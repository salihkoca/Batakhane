import { useEffect, useState } from 'react';

export type Page = 'home' | 'batak' | 'scores';

const Icon = {
  home: (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  cards: (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-8 8.5 12.5)" />
      <rect x="10" y="4" width="11" height="15" rx="2" transform="rotate(8 15.5 11.5)" />
    </svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />
    </svg>
  ),
  logout: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10" />
    </svg>
  ),
};

const ITEMS: { page: Page; label: string; icon: JSX.Element }[] = [
  { page: 'home', label: 'Ana Sayfa', icon: Icon.home },
  { page: 'batak', label: 'Batak mıdır ?', icon: Icon.cards },
  { page: 'scores', label: 'Yaz Bozcu Gel', icon: Icon.chart },
];

export function Menu({
  current,
  username,
  onNavigate,
  onLogout,
}: {
  current: Page | null;
  username: string;
  onNavigate: (p: Page) => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      {open && <div className="menu-backdrop" onClick={() => setOpen(false)} />}
      {open && (
        <nav className="menu-panel" aria-label="Menü">
          <div className="menu-head">
            <h2>Menü</h2>
            <button className="menu-close" onClick={() => setOpen(false)} aria-label="Kapat">
              ✕
            </button>
          </div>
          {ITEMS.map((it) => (
            <button
              key={it.page}
              className={`menu-item ${current === it.page ? 'on' : ''}`}
              onClick={() => {
                setOpen(false);
                onNavigate(it.page);
              }}
            >
              {it.icon}
              <span>{it.label}</span>
            </button>
          ))}
          <div className="menu-sep" />
          <div className="menu-label">HESAP</div>
          <div className="menu-user">
            <span className="menu-avatar">{username.slice(0, 1).toLocaleUpperCase('tr')}</span>
            <span className="menu-username">{username}</span>
            <button className="menu-logout" onClick={onLogout} title="Çıkış yap">
              {Icon.logout}
              <span>Çıkış</span>
            </button>
          </div>
        </nav>
      )}
      <button className="menu-pill" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="pill-icon">♠</span>
        MENÜ
      </button>
    </>
  );
}
