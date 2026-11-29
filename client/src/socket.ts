import { io, Socket } from 'socket.io-client';

function storage(key: string, fallback: () => string): string {
  try {
    const v = localStorage.getItem(key);
    if (v) return v;
    const nv = fallback();
    localStorage.setItem(key, nv);
    return nv;
  } catch {
    return fallback();
  }
}

export const playerId = storage('batakhane.playerId', () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()).slice(2),
);

export function savedName(): string {
  try {
    return localStorage.getItem('batakhane.name') ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string) {
  try {
    localStorage.setItem('batakhane.name', name);
  } catch {
    /* yok say */
  }
}

export const socket: Socket = io({ auth: { playerId } });

export type AckRes = { ok: true; code?: string } | { ok: false; error: string };

export function emit(event: string, payload?: unknown): Promise<AckRes> {
  return new Promise((resolve) => socket.emit(event, payload ?? {}, (res: AckRes) => resolve(res)));
}
