// Kayıt, giriş ve oturum.

import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Store, User } from './store';

export class AuthError extends Error {}

export const SESSION_COOKIE = 'bk_session';

export function validateUsername(username: unknown): string {
  const u = String(username ?? '').trim();
  if (u.length < 3 || u.length > 16) throw new AuthError('Kullanıcı adı 3 ile 16 karakter arasında olmalı');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(u)) throw new AuthError('Kullanıcı adında sadece harf, rakam, nokta, tire ve alt çizgi olabilir');
  return u;
}

export function validatePassword(password: unknown): string {
  const p = String(password ?? '');
  if (p.length < 4) throw new AuthError('Şifre en az 4 karakter olmalı');
  if (p.length > 100) throw new AuthError('Şifre çok uzun');
  return p;
}

export async function register(store: Store, username: unknown, password: unknown): Promise<{ user: User; token: string }> {
  const name = validateUsername(username);
  const pass = validatePassword(password);
  const user: User = { id: randomUUID(), username: name, passwordHash: await bcrypt.hash(pass, 10), createdAt: Date.now() };
  if (!(await store.createUser(user))) throw new AuthError('Bu kullanıcı adı alınmış');
  return { user, token: await newSession(store, user.id) };
}

export async function login(store: Store, username: unknown, password: unknown): Promise<{ user: User; token: string }> {
  const user = await store.getUserByName(String(username ?? '').trim());
  if (!user || !(await bcrypt.compare(String(password ?? ''), user.passwordHash)))
    throw new AuthError('Kullanıcı adı ya da şifre yanlış');
  return { user, token: await newSession(store, user.id) };
}

async function newSession(store: Store, userId: string) {
  const token = randomBytes(32).toString('hex');
  await store.createSession(token, userId);
  return token;
}

export function publicUser(u: User) {
  return { id: u.id, username: u.username };
}
