// Kalıcı veri: kullanıcılar, oturumlar ve oynanmış oyunlar.
// DATABASE_URL varsa PostgreSQL (yayında), yoksa JSON dosyası (geliştirme) kullanılır.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Variant } from '../src/engine';
import type { Title } from '../src/match';

export interface User {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: number;
}

export interface GamePlayer {
  userId: string;
  username: string;
  seat: number;
  total: number;
  rank: number;
  title: Title | null;
  team: 'A' | 'B' | null;
  tricks: number;
  bacagaIsYazdi: number;
  kiziniSiktirdi: number;
}

export interface GameRecord {
  id: string;
  variant: Variant;
  playedAt: number;
  hands: number;
  players: GamePlayer[];
}

export interface Store {
  init(): Promise<void>;
  createUser(user: User): Promise<boolean>; // kullanıcı adı alınmışsa false
  getUserByName(username: string): Promise<User | null>;
  getUserById(id: string): Promise<User | null>;
  createSession(token: string, userId: string): Promise<void>;
  getSessionUser(token: string): Promise<User | null>;
  deleteSession(token: string): Promise<void>;
  saveGame(game: GameRecord): Promise<void>;
  listGames(): Promise<GameRecord[]>; // en yeni önce
  listUsers(): Promise<PublicUserRow[]>; // kayıt sırasına göre, şifre özeti olmadan
}

export interface PublicUserRow {
  id: string;
  username: string;
  createdAt: number;
}

const key = (username: string) => username.toLocaleLowerCase('tr');

// ---------------- JSON dosyası ----------------

interface FileData {
  users: User[];
  sessions: { token: string; userId: string; createdAt: number }[];
  games: GameRecord[];
}

export class FileStore implements Store {
  private data: FileData = { users: [], sessions: [], games: [] };
  constructor(private path: string) {}

  async init() {
    if (existsSync(this.path)) this.data = JSON.parse(readFileSync(this.path, 'utf8'));
  }

  private save() {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data));
    renameSync(tmp, this.path);
  }

  async createUser(user: User) {
    if (this.data.users.some((u) => key(u.username) === key(user.username))) return false;
    this.data.users.push(user);
    this.save();
    return true;
  }
  async getUserByName(username: string) {
    return this.data.users.find((u) => key(u.username) === key(username)) ?? null;
  }
  async getUserById(id: string) {
    return this.data.users.find((u) => u.id === id) ?? null;
  }
  async createSession(token: string, userId: string) {
    this.data.sessions.push({ token, userId, createdAt: Date.now() });
    this.save();
  }
  async getSessionUser(token: string) {
    const s = this.data.sessions.find((x) => x.token === token);
    return s ? this.getUserById(s.userId) : null;
  }
  async deleteSession(token: string) {
    this.data.sessions = this.data.sessions.filter((s) => s.token !== token);
    this.save();
  }
  async saveGame(game: GameRecord) {
    this.data.games.push(game);
    this.save();
  }
  async listGames() {
    return this.data.games.slice().sort((a, b) => b.playedAt - a.playedAt);
  }
  async listUsers() {
    return this.data.users
      .map(({ id, username, createdAt }) => ({ id, username, createdAt }))
      .sort((a, b) => a.createdAt - b.createdAt);
  }
}

// ---------------- PostgreSQL ----------------

interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    variant TEXT NOT NULL,
    played_at BIGINT NOT NULL,
    hands INTEGER NOT NULL,
    players JSONB NOT NULL
  )`,
];

export class PgStore implements Store {
  constructor(private db: Queryable) {}

  /** Şema: tablolar yoksa oluşturulur (her ifade ayrı sorgu; Neon HTTP sürücüsü tek ifade kabul eder). */
  async init() {
    for (const stmt of SCHEMA) await this.db.query(stmt);
  }

  private toUser(r: any): User {
    return { id: r.id, username: r.username, passwordHash: r.password_hash, createdAt: Number(r.created_at) };
  }

  async createUser(user: User) {
    const existing = await this.db.query('SELECT id FROM users WHERE username_key = $1', [key(user.username)]);
    if (existing.rows.length) return false;
    await this.db.query(
      'INSERT INTO users (id, username, username_key, password_hash, created_at) VALUES ($1, $2, $3, $4, $5)',
      [user.id, user.username, key(user.username), user.passwordHash, user.createdAt],
    );
    return true;
  }
  async getUserByName(username: string) {
    const r = await this.db.query('SELECT * FROM users WHERE username_key = $1', [key(username)]);
    return r.rows[0] ? this.toUser(r.rows[0]) : null;
  }
  async getUserById(id: string) {
    const r = await this.db.query('SELECT * FROM users WHERE id = $1', [id]);
    return r.rows[0] ? this.toUser(r.rows[0]) : null;
  }
  async createSession(token: string, userId: string) {
    await this.db.query('INSERT INTO sessions (token, user_id, created_at) VALUES ($1, $2, $3)', [token, userId, Date.now()]);
  }
  async getSessionUser(token: string) {
    const r = await this.db.query('SELECT user_id FROM sessions WHERE token = $1', [token]);
    return r.rows[0] ? this.getUserById(r.rows[0].user_id) : null;
  }
  async deleteSession(token: string) {
    await this.db.query('DELETE FROM sessions WHERE token = $1', [token]);
  }
  async saveGame(game: GameRecord) {
    await this.db.query('INSERT INTO games (id, variant, played_at, hands, players) VALUES ($1, $2, $3, $4, $5)', [
      game.id,
      game.variant,
      game.playedAt,
      game.hands,
      JSON.stringify(game.players),
    ]);
  }
  async listGames() {
    const r = await this.db.query('SELECT * FROM games ORDER BY played_at DESC');
    return r.rows.map((x) => ({
      id: x.id,
      variant: x.variant,
      playedAt: Number(x.played_at),
      hands: x.hands,
      players: typeof x.players === 'string' ? JSON.parse(x.players) : x.players,
    }));
  }
  async listUsers() {
    const r = await this.db.query('SELECT id, username, created_at FROM users ORDER BY created_at');
    return r.rows.map((x) => ({ id: x.id, username: x.username, createdAt: Number(x.created_at) }));
  }
}

/**
 * Veritabanı seçimi:
 * - DATABASE_URL + node-postgres (varsayılan): Render gibi sürekli çalışan sunucular için
 *   önerilen yol. Neon'un havuzlu (-pooler) adresi kullanılır, SSL ayarı adresteki sslmode'dan gelir.
 * - DATABASE_URL + DB_DRIVER=neon-http: Neon'un HTTPS sürücüsü. Doğrudan Postgres bağlantısı
 *   (5432) açılamayan, sadece HTTPS proxy'si olan ortamlar için (HTTPS_PROXY'ye uyar).
 * - DATABASE_URL yoksa: JSON dosyası (sadece yerelde denemek için).
 */
export async function openStore(): Promise<Store> {
  let store: Store;
  const url = process.env.DATABASE_URL;
  if (url && process.env.DB_DRIVER === 'neon-http') {
    const { neon, neonConfig } = await import('@neondatabase/serverless');
    const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
    if (proxy) {
      const { ProxyAgent, fetch: proxyFetch } = await import('undici');
      const dispatcher = new ProxyAgent(proxy);
      neonConfig.fetchFunction = (input: any, init: any) => proxyFetch(input, { ...init, dispatcher });
    }
    const sql = neon(url, { fullResults: true });
    store = new PgStore({ query: (text, params) => sql.query(text, (params ?? []) as any[]) as any });
    console.log('Veritabanı: Neon Postgres (HTTPS sürücüsü)');
  } else if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000 });
    pool.on('error', (e) => console.error('Veritabanı bağlantı hatası', e));
    store = new PgStore(pool);
    console.log('Veritabanı: Neon Postgres (node-postgres, havuzlu bağlantı)');
  } else {
    const path = process.env.DATA_FILE ?? 'data/batakhane.json';
    store = new FileStore(path);
    console.log(`Veritabanı: ${path} (DATABASE_URL yok, dosya kullanılıyor)`);
  }
  await store.init();
  return store;
}
