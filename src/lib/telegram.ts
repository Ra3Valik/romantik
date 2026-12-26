// Уведомления автору через бота. Только fetch и переменные окружения, без базы.
import type { EventKind, InviteResponse } from './types.ts'

const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim() ?? ''
export const telegramEnabled = () => token() !== ''

export class TelegramError extends Error {
  code: number
  constructor(code: number, text: string) {
    super(text)
    this.code = code
  }
}

export async function call<T>(method: string, body: object, timeout = 15_000): Promise<T> {
  const base = process.env.TELEGRAM_API || 'https://api.telegram.org'
  let data: { ok?: boolean; result?: T; error_code?: number; description?: string }
  try {
    const res = await fetch(`${base}/bot${token()}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
    })
    data = await res.json()
  } catch (e) {
    // Исходную ошибку не показываем: в адресе запроса есть токен
    throw new TelegramError(0, `Telegram недоступен (${e instanceof Error ? e.name : 'ошибка'})`)
  }
  if (!data.ok) throw new TelegramError(data.error_code ?? 0, data.description ?? 'Ошибка Telegram')
  return data.result as T
}

/** Отправляет в фоне: сбой Telegram не должен мешать получателю */
export function send(chat: string, text: string) {
  call('sendMessage', { chat_id: chat, text }).catch((e) => console.error('Telegram: сообщение не отправлено:', e.message))
}

export function eventText(kind: EventKind, detail: string, recipient: string, timeZone: string): string {
  const name = recipient ? `Сюрприз (для: ${recipient})` : 'Ваш сюрприз'
  switch (kind) {
    case 'opened': return `💌 ${name}: ссылку открыли`
    case 'finished': return `🏆 ${name}: все задания пройдены`
    case 'declined': return `${name}: на приглашение ответили «Не смогу»`
    case 'accepted': {
      const r = JSON.parse(detail) as InviteResponse
      const options = { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } as const
      let when: string
      try {
        when = new Date(r.time).toLocaleString('ru-RU', { ...options, timeZone: timeZone || 'UTC' })
      } catch {
        when = `${new Date(r.time).toLocaleString('ru-RU', { ...options, timeZone: 'UTC' })} UTC`
      }
      return `❤️ ${name}: приглашение принято!\n${when}${r.place ? `\n${r.place}` : ''}`
    }
    case 'solved': return '' // о каждом задании не пишем, их видно в редакторе
  }
}
