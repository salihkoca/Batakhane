import { useState } from 'react';
import { api, Me } from './socket';

export function AuthPage({ onLogin }: { onLogin: (u: Me) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && password !== password2) return setError('Şifreler aynı değil');
    setBusy(true);
    try {
      const u = mode === 'login' ? await api.login(username, password) : await api.register(username, password);
      onLogin(u);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-suits">♠ ♥ ♦ ♣</span>
          <h1>Batakhane</h1>
          <p>Kink kim, Gavaşlayan kim, masada belli olur.</p>
        </div>
        <div className="seg">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')} type="button">
            Giriş yap
          </button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')} type="button">
            Kayıt ol
          </button>
        </div>
        <form onSubmit={submit}>
          <label>
            Kullanıcı adı
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={16} required />
          </label>
          <label>
            Şifre
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>
          {mode === 'register' && (
            <label>
              Şifre (tekrar)
              <input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" required />
            </label>
          )}
          {error && <p className="error">{error}</p>}
          <button className="big primary" disabled={busy}>
            {mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
          </button>
        </form>
      </div>
    </div>
  );
}
