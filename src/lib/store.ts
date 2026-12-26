// Хранение: SQLite и папка с файлами. Импортировать только на сервере.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { blockProblem, cleanSurprise, isCorrect, isTask, normalizeAnswer, toPublic, visibleBlocks } from './surprise.ts'
import { eventText, send, telegramEnabled } from './telegram.ts'
import type { EventKind, InviteResponse, PublicState, Surprise, SurpriseEvent } from './types.ts'

export class UserError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

type Row = {
  id: number; slug: string; data: string; lock_hash: string; published: number; author_visitor: string
  tg_chat: string; tg_tz: string
}
type Visit = { unlocked: string; solved: string; responses: string; opened: number }

export const dataDir = () => process.env.DATA_DIR || join(/* turbopackIgnore: true */ process.cwd(), 'data')
const uploadsDir = () => join(dataDir(), 'uploads')

const cache = globalThis as unknown as { romantikDb?: DatabaseSync }

export function db(): DatabaseSync {
  if (cache.romantikDb) return cache.romantikDb
  mkdirSync(uploadsDir(), { recursive: true })
  const d = new DatabaseSync(join(dataDir(), 'romantik.db'))
  d.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS surprises (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL UNIQUE,
      data TEXT NOT NULL, lock_hash TEXT NOT NULL DEFAULT '', published INTEGER NOT NULL DEFAULT 0,
      author_visitor TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS visits (
      surprise_id INTEGER NOT NULL REFERENCES surprises(id) ON DELETE CASCADE, visitor TEXT NOT NULL,
      unlocked TEXT NOT NULL DEFAULT '', solved TEXT NOT NULL DEFAULT '[]',
      responses TEXT NOT NULL DEFAULT '{}', opened INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (surprise_id, visitor)
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, surprise_id INTEGER NOT NULL REFERENCES surprises(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_by_surprise ON events (surprise_id, id);
    CREATE TABLE IF NOT EXISTS files (
      name TEXT PRIMARY KEY, surprise_id INTEGER NOT NULL REFERENCES surprises(id) ON DELETE CASCADE,
      at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS failures (
      surprise_id INTEGER NOT NULL REFERENCES surprises(id) ON DELETE CASCADE, at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '', key_hint TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hits (key TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS hits_by_key ON hits (key, at);
  `)
  const columns = d.prepare('PRAGMA table_info(surprises)').all().map((c) => c.name)
  if (!columns.includes('user_id')) {
    d.exec(`
      ALTER TABLE surprises ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE surprises ADD COLUMN token_enc TEXT NOT NULL DEFAULT '';
    `)
  }
  if (!columns.includes('tg_chat')) {
    d.exec(`
      ALTER TABLE surprises ADD COLUMN tg_chat TEXT NOT NULL DEFAULT '';
      ALTER TABLE surprises ADD COLUMN tg_tz TEXT NOT NULL DEFAULT '';
      ALTER TABLE surprises ADD COLUMN tg_code TEXT NOT NULL DEFAULT '';
    `)
  }
  if (!d.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'key_provider')) {
    d.exec("ALTER TABLE users ADD COLUMN key_provider TEXT NOT NULL DEFAULT 'claude'")
  }
  cache.romantikDb = d
  return d
}

export const sha = (v: string) => createHash('sha256').update(v).digest('hex')
const parse = (row: Row) => JSON.parse(row.data) as Surprise

export function hashSecret(secret: string): string {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${scryptSync(secret, salt, 32).toString('hex')}`
}
export function checkSecret(secret: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  return timingSafeEqual(scryptSync(secret, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
}
const lockSecret = (kind: string, v: string) => (kind === 'question' ? normalizeAnswer(v) : v.trim())

/** Не больше max действий с одним ключом за окно времени */
export function limit(key: string, max: number, windowMs: number, text = 'Слишком часто. Попробуйте позже') {
  const now = Date.now()
  db().prepare('DELETE FROM hits WHERE at < ?').run(now - 3600_000)
  const { n } = db().prepare('SELECT COUNT(*) AS n FROM hits WHERE key = ? AND at > ?').get(key, now - windowMs) as { n: number }
  if (n >= max) throw new UserError(text, 429)
  db().prepare('INSERT INTO hits (key, at) VALUES (?, ?)').run(key, now)
}

// --- Автор ---

export function createSurprise(data: Surprise): string {
  const token = randomBytes(24).toString('base64url')
  db().prepare('INSERT INTO surprises (slug, token_hash, data, created_at) VALUES (?, ?, ?, ?)')
    .run(randomBytes(9).toString('base64url'), sha(token), JSON.stringify(data), new Date().toISOString())
  return token
}

function byToken(token: string): Row {
  const row = db().prepare('SELECT * FROM surprises WHERE token_hash = ?').get(sha(token)) as Row | undefined
  if (!row) throw new UserError('Сюрприз не найден', 404)
  return row
}

const forAuthor = (row: Row) => ({
  slug: row.slug, published: Boolean(row.published), hasSecret: Boolean(row.lock_hash), data: parse(row),
})
export type AuthorView = ReturnType<typeof forAuthor>

export const loadForAuthor = (token: string): AuthorView => forAuthor(byToken(token))

export function publishProblems(data: Surprise, hasSecret: boolean): string[] {
  const problems = data.blocks.map(blockProblem).filter(Boolean)
  if (!data.blocks.length) problems.push('добавьте хотя бы один блок')
  if (data.lock.kind === 'question' && !data.lock.question.trim()) problems.push('напишите секретный вопрос')
  if (data.lock.kind !== 'none' && !hasSecret) problems.push('задайте пароль или ответ на вопрос')
  return problems
}

export function saveSurprise(
  token: string, input: { data: unknown; secret?: unknown; published?: unknown }, visitor: string,
): AuthorView {
  const row = byToken(token)
  const old = parse(row)
  const data = cleanSurprise(input.data)
  let hash = data.lock.kind === old.lock.kind ? row.lock_hash : ''
  if (data.lock.kind !== 'none' && typeof input.secret === 'string') {
    const secret = lockSecret(data.lock.kind, input.secret.slice(0, 200))
    // Тот же пароль не перехешируем, иначе уже вошедшим пришлось бы вводить его снова
    if (secret && !checkSecret(secret, hash)) hash = hashSecret(secret)
  }
  const published = typeof input.published === 'boolean' ? input.published : Boolean(row.published)
  if (published && !row.published) {
    const problems = publishProblems(data, Boolean(hash))
    if (problems.length) throw new UserError(`Пока нельзя опубликовать: ${problems.join(', ')}`)
  }
  db().prepare('UPDATE surprises SET data = ?, lock_hash = ?, published = ?, author_visitor = ? WHERE id = ?')
    .run(JSON.stringify(data), hash, Number(published), visitor, row.id)
  return forAuthor(byToken(token))
}

export function listEvents(token: string): SurpriseEvent[] {
  return db().prepare('SELECT id, kind, detail, at FROM events WHERE surprise_id = ? ORDER BY id DESC LIMIT 100')
    .all(byToken(token).id).map((e) => ({ ...e })) as SurpriseEvent[]
}

// --- Telegram ---

export const telegramStatus = (token: string): 'none' | 'off' | 'on' =>
  !telegramEnabled() ? 'none' : byToken(token).tg_chat ? 'on' : 'off'

/** Одноразовый код для ссылки на бота. Старый код при этом перестаёт действовать */
export function telegramCode(token: string, timeZone: string): string {
  const code = randomBytes(16).toString('base64url')
  db().prepare('UPDATE surprises SET tg_code = ?, tg_tz = ? WHERE id = ?').run(sha(code), timeZone, byToken(token).id)
  return code
}
/** Имя получателя, если код верный, иначе null */
export function connectTelegram(code: string, chat: string): string | null {
  const row = db().prepare("SELECT * FROM surprises WHERE tg_code = ? AND tg_code != ''").get(sha(code)) as Row | undefined
  if (!row) return null
  db().prepare("UPDATE surprises SET tg_chat = ?, tg_code = '' WHERE id = ?").run(chat, row.id)
  return parse(row).recipient
}
export const disconnectChat = (chat: string) =>
  Number(db().prepare("UPDATE surprises SET tg_chat = '' WHERE tg_chat = ?").run(chat).changes) > 0
export const disconnectSurprise = (token: string) =>
  void db().prepare("UPDATE surprises SET tg_chat = '', tg_code = '' WHERE id = ?").run(byToken(token).id)

export function deleteSurprise(token: string) {
  const row = byToken(token)
  const names = db().prepare('SELECT name FROM files WHERE surprise_id = ?').all(row.id) as { name: string }[]
  db().prepare('DELETE FROM surprises WHERE id = ?').run(row.id)
  for (const { name } of names) rmSync(filePath(name), { force: true })
}

// --- Файлы ---

const MB = 1024 * 1024
export const MAX_UPLOAD = 60 * MB
const MAX_FILES = 200
const at = (b: Buffer, offset: number, text: string) => b.toString('latin1', offset, offset + text.length) === text

/** Тип определяем по содержимому, а не по имени файла */
function detectType(b: Buffer): { ext: string; max: number } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', max: 10 * MB }
  if (at(b, 1, 'PNG\r\n')) return { ext: 'png', max: 10 * MB }
  if (at(b, 0, 'GIF8')) return { ext: 'gif', max: 10 * MB }
  if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) return { ext: 'webp', max: 10 * MB }
  if (at(b, 0, 'RIFF') && at(b, 8, 'WAVE')) return { ext: 'wav', max: 25 * MB }
  if (at(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return { ext: 'mp3', max: 25 * MB }
  if (at(b, 0, 'OggS')) return { ext: 'ogg', max: 25 * MB }
  if (at(b, 4, 'ftypM4A')) return { ext: 'm4a', max: 25 * MB }
  // HEIC и AVIF тоже начинаются с ftyp, но видео не являются
  if (at(b, 4, 'ftyp') && !/^(hei|hev|mif|msf|avi)/.test(b.toString('latin1', 8, 11))) return { ext: 'mp4', max: 60 * MB }
  if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return { ext: 'webm', max: 60 * MB }
  return null
}

const GROUPS: Record<string, string[]> = {
  image: ['jpg', 'png', 'gif', 'webp'],
  audio: ['mp3', 'm4a', 'ogg', 'wav'],
  video: ['mp4', 'webm'],
}

export const filePath = (name: string) => join(/* turbopackIgnore: true */ uploadsDir(), name)

export function saveFile(token: string, body: Buffer, group: string): string {
  const row = byToken(token)
  const type = detectType(body)
  if (!type || !GROUPS[group]?.includes(type.ext)) throw new UserError('Этот формат файла не подходит')
  if (body.length > type.max) throw new UserError(`Файл больше ${type.max / MB} МБ`, 413)

  const files = db().prepare('SELECT name, at FROM files WHERE surprise_id = ?').all(row.id) as { name: string; at: string }[]
  let count = files.length
  if (count >= MAX_FILES) {
    // Освобождаем место от файлов, которые убрали со страницы больше часа назад
    const hourAgo = new Date(Date.now() - 3600_000).toISOString()
    for (const f of files) {
      if (f.at < hourAgo && !row.data.includes(f.name)) {
        db().prepare('DELETE FROM files WHERE name = ?').run(f.name)
        rmSync(filePath(f.name), { force: true })
        count--
      }
    }
    if (count >= MAX_FILES) throw new UserError('Слишком много файлов в одном сюрпризе')
  }
  const name = `${randomBytes(16).toString('hex')}.${type.ext}`
  writeFileSync(filePath(name), body)
  db().prepare('INSERT INTO files (name, surprise_id, at) VALUES (?, ?, ?)').run(name, row.id, new Date().toISOString())
  return name
}

export const fileExists = (name: string) => existsSync(filePath(name))

// --- Получатель ---

function bySlug(slug: string): Row {
  const row = db().prepare('SELECT * FROM surprises WHERE slug = ? AND published = 1').get(slug) as Row | undefined
  if (!row) throw new UserError('Сюрприз не найден', 404)
  return row
}

export function isPublished(slug: string): boolean {
  return Boolean(db().prepare('SELECT 1 FROM surprises WHERE slug = ? AND published = 1').get(slug))
}

function getVisit(row: Row, visitor: string): Visit {
  db().prepare('INSERT OR IGNORE INTO visits (surprise_id, visitor) VALUES (?, ?)').run(row.id, visitor)
  return db().prepare('SELECT * FROM visits WHERE surprise_id = ? AND visitor = ?').get(row.id, visitor) as Visit
}

function logEvent(row: Row, visitor: string, kind: EventKind, detail = '') {
  // Автор проверяет собственную ссылку: такие заходы не записываем
  if (visitor === row.author_visitor) return
  db().prepare('INSERT INTO events (surprise_id, kind, detail, at) VALUES (?, ?, ?, ?)')
    .run(row.id, kind, detail, new Date().toISOString())
  if (row.tg_chat && telegramEnabled()) {
    const text = eventText(kind, detail, parse(row).recipient, row.tg_tz)
    if (text) send(row.tg_chat, text)
  }
}

const isEarly = (data: Surprise) => Boolean(data.openAt) && Date.now() < Date.parse(data.openAt)
const needsUnlock = (row: Row, data: Surprise, visit: Visit) =>
  data.lock.kind !== 'none' && (!row.lock_hash || visit.unlocked !== row.lock_hash)

export function getState(slug: string, visitor: string): PublicState {
  const row = bySlug(slug)
  const data = parse(row)
  const base = { theme: data.theme, recipient: data.recipient }
  if (isEarly(data)) return { ...base, status: 'timer', openAt: data.openAt, now: new Date().toISOString() }
  const visit = getVisit(row, visitor)
  if (needsUnlock(row, data, visit)) {
    return { ...base, status: 'locked', kind: data.lock.kind, question: data.lock.kind === 'question' ? data.lock.question : '' }
  }
  if (!visit.opened) {
    db().prepare('UPDATE visits SET opened = 1 WHERE surprise_id = ? AND visitor = ?').run(row.id, visitor)
    logEvent(row, visitor, 'opened')
  }
  const solved = JSON.parse(visit.solved) as string[]
  const view = visibleBlocks(data.blocks, new Set(solved))
  return {
    ...base, status: 'open', author: data.author, blocks: view.blocks.map(toPublic), solved,
    responses: JSON.parse(visit.responses), tasksTotal: view.tasksTotal, hasMore: view.hasMore,
  }
}

const WINDOW = 10 * 60_000
const MAX_FAILURES = 10

export function unlock(slug: string, visitor: string, secret: string): PublicState {
  const row = bySlug(slug)
  const data = parse(row)
  if (isEarly(data) || data.lock.kind === 'none') return getState(slug, visitor)
  db().prepare('DELETE FROM failures WHERE at < ?').run(Date.now() - WINDOW)
  const { n } = db().prepare('SELECT COUNT(*) AS n FROM failures WHERE surprise_id = ?').get(row.id) as { n: number }
  if (n >= MAX_FAILURES) throw new UserError('Слишком много попыток. Попробуйте через 10 минут', 429)
  if (!checkSecret(lockSecret(data.lock.kind, secret.slice(0, 200)), row.lock_hash)) {
    db().prepare('INSERT INTO failures (surprise_id, at) VALUES (?, ?)').run(row.id, Date.now())
    throw new UserError(data.lock.kind === 'question' ? 'Нет, ответ другой' : 'Пароль не подошёл', 403)
  }
  getVisit(row, visitor)
  db().prepare('UPDATE visits SET unlocked = ? WHERE surprise_id = ? AND visitor = ?').run(row.lock_hash, row.id, visitor)
  return getState(slug, visitor)
}

/** Блок, который этот посетитель уже вправе видеть */
function visibleBlock(slug: string, visitor: string, blockId: string) {
  const row = bySlug(slug)
  const data = parse(row)
  const visit = getVisit(row, visitor)
  if (isEarly(data) || needsUnlock(row, data, visit)) throw new UserError('Сюрприз ещё закрыт', 403)
  const solved = new Set(JSON.parse(visit.solved) as string[])
  const found = visibleBlocks(data.blocks, solved).blocks.find((b) => b.id === blockId)
  if (!found) throw new UserError('Этот шаг пока недоступен', 404)
  return { row, data, visit, solved, block: found }
}

export function solve(slug: string, visitor: string, blockId: string, answer: string): PublicState {
  const { row, data, solved, block } = visibleBlock(slug, visitor, blockId)
  if (!isTask(block)) throw new UserError('Это не задание')
  if (solved.has(block.id)) return getState(slug, visitor)
  if (block.type === 'quiz' && !isCorrect(block.answer, answer)) {
    throw new UserError(block.hint.trim() ? `Не угадали. Подсказка: ${block.hint}` : 'Не угадали, попробуйте ещё', 422)
  }
  solved.add(block.id)
  db().prepare('UPDATE visits SET solved = ? WHERE surprise_id = ? AND visitor = ?')
    .run(JSON.stringify([...solved]), row.id, visitor)
  logEvent(row, visitor, 'solved', block.type === 'quiz' ? block.question : 'Пазл')
  if (visibleBlocks(data.blocks, solved).finished) logEvent(row, visitor, 'finished')
  return getState(slug, visitor)
}

export function respond(slug: string, visitor: string, blockId: string, input: InviteResponse): PublicState {
  const { row, visit, block } = visibleBlock(slug, visitor, blockId)
  if (block.type !== 'invite') throw new UserError('Это не приглашение')
  const places = block.places.filter((p) => p.trim())
  let answer: InviteResponse = { accepted: false, place: '', time: '' }
  if (input.accepted === true) {
    if (!input.time || !block.times.includes(input.time)) throw new UserError('Выберите дату')
    if (places.length && !places.includes(input.place)) throw new UserError('Выберите место')
    answer = { accepted: true, place: places.length ? input.place : '', time: input.time }
  }
  const responses = JSON.parse(visit.responses) as Record<string, InviteResponse>
  responses[block.id] = answer
  db().prepare('UPDATE visits SET responses = ? WHERE surprise_id = ? AND visitor = ?')
    .run(JSON.stringify(responses), row.id, visitor)
  logEvent(row, visitor, answer.accepted ? 'accepted' : 'declined', answer.accepted ? JSON.stringify(answer) : '')
  return getState(slug, visitor)
}

export function getInvite(slug: string, visitor: string, blockId: string) {
  const { visit, block } = visibleBlock(slug, visitor, blockId)
  const response = (JSON.parse(visit.responses) as Record<string, InviteResponse>)[blockId]
  if (block.type !== 'invite' || !response?.accepted) throw new UserError('Приглашение ещё не принято', 404)
  return { title: block.heading || 'Свидание', response }
}
