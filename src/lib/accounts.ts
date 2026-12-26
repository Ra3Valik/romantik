// Аккаунты, сессии и ключи нейросетей. Импортировать только на сервере.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { UserError, checkSecret, dataDir, db, hashSecret, limit, sha } from './store.ts'
import type { Assistant, Surprise } from './types.ts'

export type User = { id: number; email: string; keyHint: string; assistant: Assistant | null }
type UserRow = { id: number; email: string; password_hash: string; api_key: string; key_hint: string; key_provider: Assistant }
const DAY = 86400_000
export const SESSION_DAYS = 90

// --- Шифрование ключей: утечка одной лишь базы их не раскрывает ---

let secret: Buffer | undefined
function appSecret(): Buffer {
  if (secret) return secret
  if (process.env.APP_SECRET) return (secret = createHash('sha256').update(process.env.APP_SECRET).digest())
  db() // создаёт папку с данными
  const path = join(/* turbopackIgnore: true */ dataDir(), 'secret.key')
  if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
  return (secret = readFileSync(path))
}
export function encrypt(text: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', appSecret(), iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function decrypt(stored: string): string {
  const b = Buffer.from(stored, 'base64')
  const d = createDecipheriv('aes-256-gcm', appSecret(), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}

// --- Вход ---

const cleanEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().slice(0, 200) : '')
function checkPassword(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8) throw new UserError('Пароль должен быть не короче 8 символов')
  if (v.length > 200) throw new UserError('Слишком длинный пароль')
  return v
}

function startSession(userId: number): string {
  const token = randomBytes(24).toString('base64url')
  db().prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
  db().prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)')
    .run(sha(token), userId, Date.now() + SESSION_DAYS * DAY)
  return token
}

export function register(emailRaw: unknown, passwordRaw: unknown): string {
  const email = cleanEmail(emailRaw)
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new UserError('Проверьте адрес почты')
  const password = checkPassword(passwordRaw)
  if (db().prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new UserError('Этот адрес уже зарегистрирован. Войдите', 409)
  const { lastInsertRowid } = db().prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)')
    .run(email, hashSecret(password), new Date().toISOString())
  return startSession(Number(lastInsertRowid))
}

export function login(emailRaw: unknown, password: unknown): string {
  const email = cleanEmail(emailRaw)
  limit(`login:${email}`, 10, 10 * 60_000, 'Слишком много попыток. Попробуйте через 10 минут')
  const row = db().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined
  if (!row || typeof password !== 'string' || !checkSecret(password.slice(0, 200), row.password_hash)) {
    throw new UserError('Почта или пароль не подошли', 403)
  }
  return startSession(row.id)
}

export const logout = (session: string) => void db().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(session))

export function userBySession(session: string): User | null {
  if (!session) return null
  const row = db().prepare(
    'SELECT u.id, u.email, u.key_hint, u.key_provider FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?',
  ).get(sha(session), Date.now()) as UserRow | undefined
  return row ? { id: row.id, email: row.email, keyHint: row.key_hint, assistant: row.key_hint ? row.key_provider : null } : null
}

export function resetPassword(emailRaw: string, password: string) {
  const row = db().prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail(emailRaw)) as { id: number } | undefined
  if (!row) throw new UserError('Нет такого пользователя', 404)
  db().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashSecret(checkPassword(password)), row.id)
  db().prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id)
}

// --- Ключ нейросети ---

export const providerOf = (key: string): Assistant | null =>
  /^sk-ant-[\w-]{20,300}$/.test(key) ? 'claude' : /^sk-or-v1-[\w-]{20,300}$/.test(key) ? 'openrouter' : null

export function setApiKey(userId: number, key: string) {
  db().prepare('UPDATE users SET api_key = ?, key_hint = ?, key_provider = ? WHERE id = ?')
    .run(key && encrypt(key), key && key.slice(-4), providerOf(key) ?? 'claude', userId)
}
export function getApiKey(userId: number): string {
  const row = db().prepare('SELECT api_key FROM users WHERE id = ?').get(userId) as { api_key: string } | undefined
  if (!row?.api_key) throw new UserError('Сначала добавьте ключ нейросети в аккаунте', 403)
  return decrypt(row.api_key)
}

// --- Сюрпризы в аккаунте ---

/** Привязывает к аккаунту сюрпризы без владельца. Знание секретной ссылки и есть доказательство авторства */
export function claim(userId: number, tokens: unknown) {
  if (!Array.isArray(tokens)) return
  const q = db().prepare('UPDATE surprises SET user_id = ?, token_enc = ? WHERE token_hash = ? AND user_id IS NULL')
  for (const t of tokens.slice(0, 50)) if (typeof t === 'string') q.run(userId, encrypt(t), sha(t))
}

export function listSurprises(userId: number) {
  const rows = db().prepare('SELECT token_enc, data, published FROM surprises WHERE user_id = ? ORDER BY id DESC').all(userId) as
    { token_enc: string; data: string; published: number }[]
  return rows.map((r) => ({
    token: decrypt(r.token_enc), name: (JSON.parse(r.data) as Surprise).recipient, published: Boolean(r.published),
  }))
}
