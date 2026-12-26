// Чистая логика без базы и сети: используется и сервером, и редактором
import { SLIDE_COLORS, SLIDE_LAYOUTS } from './types.ts'
import type {
  Block, BlockType, InviteResponse, LockKind, PrizeKind, PublicBlock, Slide, Surprise, Theme,
} from './types.ts'

export const LIMITS = { blocks: 40, storyItems: 30, options: 6, invites: 8, slides: 24, slideFiles: 4 }
const FILE_NAME = /^[a-f0-9]{32}\.(jpg|png|webp|gif|mp3|m4a|ogg|wav|mp4|webm)$/

export const isFileName = (v: unknown): v is string => typeof v === 'string' && FILE_NAME.test(v)

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
const file = (v: unknown) => (isFileName(v) ? v : '')
const iso = (v: unknown) => {
  const d = new Date(typeof v === 'string' && v ? v : NaN)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T {
  return allowed.includes(v as T) ? (v as T) : allowed[0]
}

function cleanSlides(raw: unknown): Slide[] {
  const seen = new Set<string>()
  return list(raw, LIMITS.slides).flatMap((v) => {
    const s = (v ?? {}) as Record<string, unknown>
    const id = str(s.id, 40)
    if (!/^[\w-]+$/.test(id) || seen.has(id)) return []
    seen.add(id)
    return [{
      id, files: list(s.files, LIMITS.slideFiles).filter(isFileName),
      label: str(s.label, 40), title: str(s.title, 80), text: str(s.text, 400),
      layout: oneOf(s.layout, SLIDE_LAYOUTS), color: oneOf(s.color, SLIDE_COLORS),
    }]
  })
}

function cleanBlock(raw: unknown): Block | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  const id = str(b.id, 40)
  if (!/^[\w-]+$/.test(id)) return null
  switch (b.type as BlockType) {
    case 'text':
      return { id, type: 'text', heading: str(b.heading, 120), text: str(b.text, 5000) }
    case 'photo':
      return { id, type: 'photo', file: file(b.file), caption: str(b.caption, 300) }
    case 'story':
      return {
        id, type: 'story', heading: str(b.heading, 120),
        items: list(b.items, LIMITS.storyItems).map((i) => {
          const item = (i ?? {}) as Record<string, unknown>
          return { file: file(item.file), caption: str(item.caption, 300), date: str(item.date, 40) }
        }),
      }
    case 'stories':
      return { id, type: 'stories', heading: str(b.heading, 120), slides: cleanSlides(b.slides) }
    case 'music':
      return { id, type: 'music', file: file(b.file), title: str(b.title, 120) }
    case 'quiz':
      return {
        id, type: 'quiz', question: str(b.question, 500),
        options: list(b.options, LIMITS.options).map((o) => str(o, 120)),
        answer: str(b.answer, 300), hint: str(b.hint, 300),
      }
    case 'puzzle': {
      const size = Number(b.size)
      return { id, type: 'puzzle', file: file(b.file), size: [2, 3, 4].includes(size) ? size : 3, text: str(b.text, 300) }
    }
    case 'prize':
      return {
        id, type: 'prize', kind: oneOf<PrizeKind>(b.kind, ['coupon', 'certificate', 'video', 'hint']),
        title: str(b.title, 120), text: str(b.text, 2000), file: file(b.file),
      }
    case 'invite':
      return {
        id, type: 'invite', heading: str(b.heading, 120), text: str(b.text, 1000),
        places: list(b.places, LIMITS.invites).map((p) => str(p, 160)),
        times: list(b.times, LIMITS.invites).map(iso),
      }
    default:
      return null
  }
}

/** Собирает сюрприз заново только из известных полей */
export function cleanSurprise(raw: unknown): Surprise {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const lock = (s.lock && typeof s.lock === 'object' ? s.lock : {}) as Record<string, unknown>
  const seen = new Set<string>()
  const blocks: Block[] = []
  for (const item of list(s.blocks, LIMITS.blocks)) {
    const block = cleanBlock(item)
    if (block && !seen.has(block.id)) {
      seen.add(block.id)
      blocks.push(block)
    }
  }
  return {
    recipient: str(s.recipient, 80),
    author: str(s.author, 80),
    theme: oneOf<Theme>(s.theme, ['cherry', 'night', 'meadow']),
    blocks,
    openAt: iso(s.openAt),
    lock: { kind: oneOf<LockKind>(lock.kind, ['none', 'password', 'question']), question: str(lock.question, 300) },
  }
}

export function normalizeAnswer(v: string): string {
  const base = v.toLowerCase().replaceAll('ё', 'е').trim()
  const plain = base.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return plain || base
}

export function isCorrect(expected: string, given: string): boolean {
  const g = normalizeAnswer(given)
  return g !== '' && expected.split(';').some((a) => normalizeAnswer(a) === g)
}

export const slideReady = (s: Slide) => Boolean(s.files.length || s.title.trim() || s.text.trim())

/** Чего не хватает блоку; пустая строка, если он готов */
export function blockProblem(b: Block): string {
  switch (b.type) {
    case 'text': return b.text.trim() || b.heading.trim() ? '' : 'напишите текст'
    case 'photo': return b.file ? '' : 'добавьте фото'
    case 'story': return b.items.some((i) => i.file) ? '' : 'добавьте хотя бы одно фото'
    case 'stories': return b.slides.some(slideReady) ? '' : 'добавьте хотя бы один слайд'
    case 'music': return b.file ? '' : 'загрузите аудиофайл'
    case 'quiz': {
      if (!b.question.trim()) return 'напишите вопрос'
      if (!b.answer.split(';').some((a) => normalizeAnswer(a))) return 'укажите правильный ответ'
      const options = b.options.filter((o) => o.trim())
      if (options.length && !options.some((o) => isCorrect(b.answer, o))) return 'среди вариантов нет правильного ответа'
      return ''
    }
    case 'puzzle': return b.file ? '' : 'добавьте фото для пазла'
    case 'prize':
      if (!b.title.trim()) return 'назовите приз'
      return b.kind === 'video' && !b.file ? 'загрузите видео' : ''
    case 'invite': return b.times.some(Boolean) ? '' : 'предложите хотя бы одну дату'
  }
}

export const isTask = (b: { type: BlockType }) => b.type === 'quiz' || b.type === 'puzzle'

export function toPublic(b: Block): PublicBlock {
  if (b.type === 'quiz') {
    return { id: b.id, type: 'quiz', question: b.question, options: b.options.filter((o) => o.trim()) }
  }
  if (b.type === 'story') return { ...b, items: b.items.filter((i) => i.file) }
  if (b.type === 'stories') return { ...b, slides: b.slides.filter(slideReady) }
  if (b.type === 'invite') return { ...b, places: b.places.filter((p) => p.trim()), times: b.times.filter(Boolean) }
  return b
}

/**
 * Страница открывается до первого нерешённого задания включительно.
 * Остальное на устройство получателя не отправляется, поэтому приз нельзя подсмотреть.
 * Недозаполненные блоки пропускаются: задание без ответа нельзя было бы пройти.
 */
export function visibleBlocks(all: Block[], solved: ReadonlySet<string>) {
  const ready = all.filter((b) => !blockProblem(b))
  const stop = ready.findIndex((b) => isTask(b) && !solved.has(b.id))
  const visible = stop === -1 ? ready : ready.slice(0, stop + 1)
  return {
    blocks: visible,
    hasMore: visible.length < ready.length,
    tasksTotal: ready.filter(isTask).length,
    finished: stop === -1,
  }
}

const icsText = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const icsDate = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')

/** RFC 5545: строка не длиннее 75 байт, продолжение начинается с пробела */
function foldLine(line: string): string {
  let out = ''
  let bytes = 0
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length
    if (bytes + size > 74) {
      out += '\r\n '
      bytes = 1
    }
    out += ch
    bytes += size
  }
  return out
}

export function inviteIcs(uid: string, title: string, response: InviteResponse, now = new Date()): string {
  const start = new Date(response.time)
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Romantik//RU', 'BEGIN:VEVENT',
    `UID:${uid}@romantik`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(new Date(start.getTime() + 2 * 3600_000))}`,
    `SUMMARY:${icsText(title)}`, ...(response.place ? [`LOCATION:${icsText(response.place)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(foldLine).join('\r\n')
}
