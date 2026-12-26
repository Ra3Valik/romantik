// Правки через нейросеть по ключу пользователя: Claude или бесплатные модели OpenRouter. Импортировать только на сервере.
import Anthropic from '@anthropic-ai/sdk'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { providerOf } from './accounts.ts'
import * as openrouter from './openrouter.ts'
import { UserError, filePath } from './store.ts'
import { cleanSurprise } from './surprise.ts'
import { newId } from './templates.ts'
import { type Block, type BlockType, SLIDE_COLORS, SLIDE_LAYOUTS, type Surprise } from './types.ts'

const MODEL = 'claude-opus-5-6'
const MAX_IMAGES = 100

type Schema = Record<string, unknown>
const s = { type: 'string' }
const arr = (items: Schema) => ({ type: 'array', items })
const pick = (...values: readonly unknown[]) => ({ enum: values })
const obj = (properties: Record<string, Schema>): Schema => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
})
const block = (type: BlockType, fields: Record<string, Schema>) => obj({ id: s, type: { const: type }, ...fields })

const BLOCKS: Record<BlockType, Schema> = {
  text: block('text', { heading: s, text: s }),
  photo: block('photo', { file: s, caption: s }),
  story: block('story', { heading: s, items: arr(obj({ file: s, caption: s, date: s })) }),
  stories: block('stories', {
    heading: s,
    slides: arr(obj({
      id: s, files: arr(s), label: s, title: s, text: s, layout: pick(...SLIDE_LAYOUTS), color: pick(...SLIDE_COLORS),
    })),
  }),
  music: block('music', { file: s, title: s }),
  quiz: block('quiz', { question: s, options: arr(s), answer: s, hint: s }),
  puzzle: block('puzzle', { file: s, size: pick(2, 3, 4), text: s }),
  prize: block('prize', { kind: pick('coupon', 'certificate', 'video', 'hint'), title: s, text: s, file: s }),
  invite: block('invite', { heading: s, text: s, places: arr(s), times: arr(s) }),
}

export const SYSTEM = `Ты помогаешь автору собрать романтический сюрприз для любимого человека на сайте «Романтик». Автор описывает, что изменить, а ты возвращаешь блоки страницы целиком, уже с правками.

Блоки идут сверху вниз:
- text: заголовок и текст. photo: одно фото с подписью. story: вертикальная лента фото с датами.
- stories: слайды на весь экран телефона. До 24 слайдов, в каждом до 4 фото. label до 40 знаков (обычно месяц), title до 80, text до 400, но лучше одна-две короткие фразы. layout: bottom (текст под фото), top (текст над фото), cover (фото на весь экран, текст поверх; хорошо для одного вертикального фото). color: фон слайда.
- music: песня. quiz: вопрос; options пуст, если ответ вводят руками, иначе один из вариантов должен совпадать с answer; несколько верных ответов в answer разделяются точкой с запятой. puzzle: пазл из фото, size от 2 до 4 деталей по стороне.
- prize: приз. invite: приглашение на свидание; times в формате ISO 8601 с часовым поясом.
Всё после quiz и puzzle открывается только после решения.

Правила:
- Меняй только то, о чём просят. Остальное верни без изменений, с теми же id и в том же порядке. Для новых блоков и слайдов оставь id пустой строкой.
- Файлы обозначены именами вроде photo1, audio1, video1. Используй только имена из данных; если файла нет, ставь пустую строку.
- Подписи опирай на то, что видно на фото и что рассказал автор. Не выдумывай имён, мест и событий. Не угадывай, кто на фото.
- Пиши на языке автора, живо и тепло, с юмором, если он уместен. Получателю на «ты». Если пол автора или получателя неизвестен, строй фразы без него.
- В reply одной-двумя фразами скажи автору, что изменилось. Если просьбу нельзя выполнить этими блоками, верни их как были и объясни в reply почему.`

/** Готовит запрос: длинные имена файлов заменяются короткими, чтобы модель не ошиблась при копировании */
export function prepare(data: Surprise, blockId: string) {
  const blocks = blockId ? data.blocks.filter((b) => b.id === blockId) : data.blocks
  if (blockId && !blocks.length) throw new UserError('Блок не найден', 404)
  const names = new Map<string, string>()
  const counts: Record<string, number> = {}
  const json = JSON.stringify(blocks).replace(/[a-f0-9]{32}\.([a-z0-9]{3,4})/g, (file, ext: string) => {
    let alias = names.get(file)
    if (!alias) {
      const kind = ['mp4', 'webm'].includes(ext) ? 'video' : ['mp3', 'm4a', 'ogg', 'wav'].includes(ext) ? 'audio' : 'photo'
      counts[kind] = (counts[kind] ?? 0) + 1
      alias = kind + counts[kind]
      names.set(file, alias)
    }
    return alias
  })
  const types = blockId ? [blocks[0].type] : (Object.keys(BLOCKS) as BlockType[])
  const schema = obj({ reply: s, blocks: arr(types.length === 1 ? BLOCKS[types[0]] : { anyOf: types.map((t) => BLOCKS[t]) }) })
  return { json, names, schema }
}

/** Проверяет ответ модели и возвращает новые блоки */
export function applyResult(data: Surprise, blockId: string, names: Map<string, string>, text: string) {
  const files = new Map([...names].map(([file, alias]) => [alias, file]))
  let result: { reply?: unknown; blocks?: unknown }
  try {
    result = JSON.parse(text, (key, v) => (typeof v === 'string' && (key === 'file' || /^\d+$/.test(key)) ? files.get(v) ?? v : v))
  } catch {
    throw new UserError('Нейросеть прислала неполный ответ. Попробуйте ещё раз', 502)
  }
  if (!Array.isArray(result?.blocks)) throw new UserError('Нейросеть прислала неполный ответ. Попробуйте ещё раз', 502)

  const oldBlocks = new Set(data.blocks.map((b) => b.id))
  const oldSlides = new Set(data.blocks.flatMap((b) => (b.type === 'stories' ? b.slides.map((x) => x.id) : [])))
  // Каждый старый id можно занять один раз, остальным выдаём новые: иначе очистка выбросит повтор
  const withId = <T extends { id?: unknown }>(item: T, known: Set<string>): T => ({
    ...item, id: known.delete(String(item?.id)) ? item.id : newId(),
  })
  const raw = result.blocks.map((b) => {
    const fixed = withId(b, oldBlocks)
    return Array.isArray(fixed.slides) ? { ...fixed, slides: fixed.slides.map((x: object) => withId(x, oldSlides)) } : fixed
  })
  let blocks: Block[] = cleanSurprise({ blocks: raw }).blocks
  if (blockId) {
    const old = data.blocks.find((b) => b.id === blockId)!
    if (blocks[0]?.type !== old.type) throw new UserError('Нейросеть прислала не тот блок. Попробуйте ещё раз', 502)
    const changed = { ...blocks[0], id: blockId }
    blocks = data.blocks.map((b) => (b.id === blockId ? changed : b))
  } else if (!blocks.length && data.blocks.length) {
    throw new UserError('Нейросеть вернула пустую страницу. Попробуйте описать иначе', 502)
  }
  return { reply: typeof result.reply === 'string' ? result.reply.slice(0, 2000) : '', blocks }
}

const clientFor = (apiKey: string) => new Anthropic({ apiKey, authToken: null })

function explain(e: unknown): unknown {
  if (e instanceof Anthropic.APIUserAbortError) return new UserError('Запрос отменён', 499)
  if (e instanceof Anthropic.AuthenticationError) return new UserError('Ключ Claude не подошёл. Проверьте его в аккаунте')
  if (e instanceof Anthropic.PermissionDeniedError) return new UserError('У этого ключа нет доступа к модели Claude Opus 5.6')
  if (e instanceof Anthropic.NotFoundError) return new UserError('Модель Claude Opus 5.6 недоступна для этого ключа')
  if (e instanceof Anthropic.RateLimitError) return new UserError('Лимит запросов вашего ключа исчерпан. Попробуйте позже', 429)
  if (e instanceof Anthropic.APIConnectionError) return new UserError('Не удалось связаться с Claude. Попробуйте позже', 502)
  if (e instanceof Anthropic.InternalServerError) return new UserError('Claude сейчас перегружен. Попробуйте через минуту', 502)
  if (e instanceof Anthropic.APIError) {
    const detail = (e.error as { error?: { message?: string } } | undefined)?.error?.message
    return new UserError(`Claude отклонил запрос${detail ? `: ${detail}` : ''}`)
  }
  return e
}

export async function checkKey(apiKey: string) {
  if (providerOf(apiKey) === 'openrouter') return openrouter.checkKey(apiKey)
  try {
    await clientFor(apiKey).models.retrieve(MODEL, {}, { timeout: 15_000, maxRetries: 1 })
  } catch (e) {
    throw explain(e)
  }
}

export async function edit(
  apiKey: string, data: Surprise, input: { blockId: string; instruction: string; timeZone: string }, signal: AbortSignal,
) {
  const { json, names, schema } = prepare(data, input.blockId)
  const photos: openrouter.Photo[] = [...names].filter(([, alias]) => alias.startsWith('photo')).map(([file, alias]) => ({
    alias,
    load: (size) => readFile(filePath(file))
      .then((b) => sharp(b).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer())
      .catch(() => null),
  }))
  const request = (shown: number) => [
    `Получатель: ${data.recipient || 'не указан'}. Автор: ${data.author || 'не указан'}.`,
    `Сейчас ${new Date().toISOString()}, часовой пояс автора: ${input.timeZone}.`,
    shown < photos.length ? `Показаны не все фото: ${shown} из ${photos.length}. Не описывай то, чего не видишь.` : '',
    input.blockId ? 'Ниже один блок страницы. Верни в blocks только его.' : 'Ниже вся страница.',
    `<blocks>${json}</blocks>`,
    `Просьба автора: ${input.instruction}`,
  ].filter(Boolean).join('\n\n')

  if (providerOf(apiKey) === 'openrouter') {
    return openrouter.complete(apiKey, { system: SYSTEM, schema, photos, text: request },
      (text) => applyResult(data, input.blockId, names, text), signal)
  }

  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  let shown = 0
  // По одному: на сервере мало памяти
  for (const { alias, load } of photos.slice(0, MAX_IMAGES)) {
    const small = await load(768)
    if (!small) continue
    shown++
    content.push(
      { type: 'text', text: `${alias}:` },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: small.toString('base64') } },
    )
  }
  content.push({ type: 'text', text: request(shown) })

  let message: Anthropic.Beta.BetaMessage
  try {
    message = await clientFor(apiKey).beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      system: SYSTEM,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{ role: 'user', content }],
    }, { signal }).finalMessage()
  } catch (e) {
    throw explain(e)
  }
  if (message.stop_reason === 'refusal') throw new UserError('Claude отказался выполнить эту просьбу. Попробуйте описать иначе', 422)
  if (message.stop_reason !== 'end_turn') throw new UserError('Claude не смог закончить ответ. Попробуйте ещё раз или просите меньше правок сразу', 502)
  const text = message.content.findLast((b) => b.type === 'text')?.text ?? ''
  return applyResult(data, input.blockId, names, text)
}
