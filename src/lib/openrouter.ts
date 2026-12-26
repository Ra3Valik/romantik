// Бесплатные модели через OpenRouter по ключу пользователя. Импортировать только на сервере.
import { UserError } from './store.ts'

const base = () => process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'
const ATTEMPTS = 3
const ATTEMPT_MS = 150_000
/** Сколько фото отправлять сразу и сколько, если модель отклонила запрос: предел у каждой свой */
const PHOTOS = [48, 10]
/** Эти пробуем первыми, если они ещё бесплатны. Остальные берём из каталога */
const PREFERRED = ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free']

type Model = {
  id: string
  architecture?: { input_modalities?: string[]; output_modalities?: string[] }
  supported_parameters?: string[]
  top_provider?: { max_completion_tokens?: number | null }
}
type Failure = { code?: number | string; message?: string }
type Answer = { error?: Failure; choices?: { error?: Failure; finish_reason?: string; message?: { content?: string | null } }[] }
export type Photo = { alias: string; load: (size: number) => Promise<Buffer | null> }

/** Только модели с пометкой :free, которые видят фото и умеют отвечать в JSON: так с кредитов ничего не спишется */
export function pickModels(all: Model[]): Model[] {
  const rank = (m: Model) => (PREFERRED.includes(m.id) ? PREFERRED.indexOf(m.id) : PREFERRED.length)
  return all.filter((m) => m.id.endsWith(':free') && !m.id.startsWith('~')
    && m.architecture?.input_modalities?.includes('image')
    && m.architecture.output_modalities?.join() === 'text'
    && m.supported_parameters?.includes('response_format'))
    .sort((a, b) => rank(a) - rank(b)).slice(0, ATTEMPTS)
}

/** Небольшие модели иногда оборачивают JSON в ```json или добавляют слова вокруг */
export const onlyJson = (text: string) => text.slice(Math.max(0, text.indexOf('{')), text.lastIndexOf('}') + 1)

async function get(path: string, headers: Record<string, string>, signal?: AbortSignal) {
  try {
    const timeout = AbortSignal.timeout(15_000)
    return await fetch(base() + path, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  } catch {
    if (signal?.aborted) throw new UserError('Запрос отменён', 499)
    throw new UserError('Не удалось связаться с OpenRouter. Попробуйте позже', 502)
  }
}

export async function checkKey(key: string) {
  const res = await get('/key', { Authorization: `Bearer ${key}` })
  if (res.status === 401 || res.status === 403) throw new UserError('Ключ OpenRouter не подошёл. Скопируйте его ещё раз или создайте новый')
  if (!res.ok) throw new UserError('OpenRouter не смог проверить ключ. Попробуйте позже', 502)
}

/** Ошибки, после которых другая модель не поможет */
function fatal(code: number, message: string): UserError | null {
  if (code === 401) return new UserError('Ключ OpenRouter не подошёл. Проверьте его в аккаунте')
  if (code === 402) return new UserError('OpenRouter сообщает, что баланс или лимит ключа исчерпан. Проверьте их на openrouter.ai')
  if (code === 429 && /per-day/i.test(message)) return new UserError('Бесплатные запросы OpenRouter на сегодня закончились. Попробуйте завтра', 429)
  if (code === 429 && /per-min/i.test(message)) return new UserError('Слишком много запросов подряд. Попробуйте через минуту', 429)
  return null
}

function explain(code: number, message: string): UserError {
  if (code === 404) return new UserError('OpenRouter не нашёл доступной бесплатной модели. Проверьте, разрешены ли бесплатные модели в настройках openrouter.ai/settings/privacy')
  if (code === 429) return new UserError('Бесплатные модели сейчас перегружены. Попробуйте через несколько минут', 429)
  if (code === 408) return new UserError('Бесплатная модель не ответила вовремя. Попробуйте ещё раз или просите меньше правок сразу', 502)
  if (code >= 500) return new UserError('Бесплатные модели сейчас недоступны. Попробуйте позже', 502)
  return new UserError(`OpenRouter отклонил запрос${message ? `: ${message.slice(0, 300)}` : ''}`)
}

async function ask(key: string, body: object, signal: AbortSignal): Promise<{ text: string } | { code: number; message: string }> {
  try {
    const res = await fetch(`${base()}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(ATTEMPT_MS)]),
    })
    const answer = await res.json().catch(() => null) as Answer | null
    const choice = answer?.choices?.[0]
    // Ошибка модели может прийти и с кодом 200
    const error = answer?.error ?? choice?.error
    if (error || !res.ok) return { code: Number(error?.code) || (res.ok ? 502 : res.status), message: String(error?.message ?? '') }
    return { text: choice?.finish_reason === 'length' ? '' : choice?.message?.content ?? '' }
  } catch (e) {
    if (signal.aborted) throw new UserError('Запрос отменён', 499)
    return { code: e instanceof Error && e.name === 'TimeoutError' ? 408 : 502, message: '' }
  }
}

/** Пробует бесплатные модели по очереди, пока parse не примет ответ */
export async function complete<T>(
  key: string, input: { system: string; schema: object; photos: Photo[]; text: (shown: number) => string },
  parse: (text: string) => T, signal: AbortSignal,
): Promise<T> {
  const catalog = await get('/models', {}, signal)
  const list = catalog.ok ? (await catalog.json().catch(() => null) as { data?: Model[] } | null)?.data : null
  if (!Array.isArray(list)) throw new UserError('OpenRouter не отдал список моделей. Попробуйте позже', 502)
  const models = pickModels(list)
  if (!models.length) throw new UserError('Сейчас у OpenRouter нет бесплатных моделей, которые видят фото', 502)

  const system = `${input.system}\n\nОтветь одним объектом JSON без пояснений вокруг, строго по этой схеме:\n${JSON.stringify(input.schema)}`
  let max = PHOTOS[0]
  let failure: unknown
  for (const model of models) {
    const content: object[] = []
    let shown = 0
    // По одному: на сервере мало памяти
    for (const photo of input.photos.slice(0, max)) {
      const image = await photo.load(512)
      if (!image) continue
      shown++
      content.push(
        { type: 'text', text: `${photo.alias}:` },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } },
      )
    }
    content.push({ type: 'text', text: input.text(shown) })
    const answer = await ask(key, {
      model: model.id,
      max_tokens: Math.min(model.top_provider?.max_completion_tokens || 32_000, 32_000),
      response_format: model.supported_parameters?.includes('structured_outputs')
        ? { type: 'json_schema', json_schema: { name: 'page', strict: true, schema: input.schema } }
        : { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    }, signal)
    if ('text' in answer) {
      try {
        return parse(onlyJson(answer.text))
      } catch (e) {
        failure = e
        continue
      }
    }
    const stop = fatal(answer.code, answer.message)
    if (stop) throw stop
    failure = explain(answer.code, answer.message)
    if (answer.code === 400 || answer.code === 413) max = PHOTOS[1]
  }
  throw failure
}
