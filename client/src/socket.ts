import { io, Socket } from 'socket.io-client';

// Giriş yaptıktan sonra bağlanılır; sunucu kimliği oturum çerezinden okur.
export const socket: Socket = io({ autoConnect: false, withCredentials: true });

export type AckRes = { ok: true; code?: string } | { ok: false; error: string };
export type Run = (event: string, payload?: unknown) => Promise<AckRes>;

export function emit(event: string, payload?: unknown): Promise<AckRes> {
  return new Promise((resolve) => socket.emit(event, payload ?? {}, (res: AckRes) => resolve(res)));
}

export interface Me {
  id: string;
  username: string;
}

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Bir şeyler ters gitti');
  return data;
}

export const api = {
  async me(): Promise<Me | null> {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    return (await r.json()).user;
  },
  login: (username: string, password: string) => post('/api/login', { username, password }).then((d) => d.user as Me),
  register: (username: string, password: string) => post('/api/register', { username, password }).then((d) => d.user as Me),
  logout: () => post('/api/logout'),
  async games() {
    const r = await fetch('/api/games', { credentials: 'same-origin' });
    if (!r.ok) throw new Error('Skorlar yüklenemedi');
    return r.json();
  },
  async users(): Promise<UserRow[]> {
    const r = await fetch('/api/users', { credentials: 'same-origin' });
    if (!r.ok) throw new Error('Kullanıcılar yüklenemedi');
    return (await r.json()).users;
  },
};

export interface UserRow {
  id: string;
  username: string;
  createdAt: number;
  games: number;
  kink: number;
}
