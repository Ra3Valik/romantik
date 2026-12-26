// Слушает команды бота: /start с кодом подключает уведомления, /stop отключает
import { connectTelegram, disconnectChat } from './store.ts'
import { TelegramError, call, send, telegramEnabled } from './telegram.ts'

type Update = { update_id: number; message?: { chat: { id: number; type: string }; text?: string } }

export function handle(chat: string, text: string): string {
  const [command, code] = text.trim().split(/\s+/)
  if (command === '/start' && code) {
    const name = connectTelegram(code, chat)
    if (name === null) return 'Ссылка устарела. Откройте вкладку «Отправка» в редакторе и подключите Telegram ещё раз.'
    return `Готово! Напишу, когда откроют сюрприз${name ? ` (для: ${name})` : ''}, пройдут задания или ответят на приглашение. Отключить всё: /stop`
  }
  if (command === '/stop') return disconnectChat(chat) ? 'Уведомления отключены.' : 'Уведомления и так отключены.'
  return 'Чтобы получать уведомления, откройте свой сюрприз на сайте, вкладку «Отправка», и нажмите «Подключить Telegram».'
}

let name = ''
export async function botName(): Promise<string> {
  return (name ||= (await call<{ username: string }>('getMe', {})).username)
}

const state = globalThis as unknown as { romantikBot?: boolean }

export async function startBot() {
  if (!telegramEnabled() || state.romantikBot) return
  state.romantikBot = true
  let offset = 0
  for (let wait = 1000; ;) {
    try {
      const updates = await call<Update[]>('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] }, 65_000)
      wait = 1000
      for (const u of updates) {
        offset = u.update_id + 1
        const m = u.message
        if (m?.text && m.chat.type === 'private') send(String(m.chat.id), handle(String(m.chat.id), m.text))
      }
    } catch (e) {
      if (e instanceof TelegramError && (e.code === 401 || e.code === 404)) {
        console.error('Telegram: токен бота не подошёл, уведомления выключены')
        return
      }
      console.error('Telegram:', e instanceof Error ? e.message : e)
      await new Promise((r) => setTimeout(r, wait))
      wait = Math.min(wait * 2, 60_000)
    }
  }
}
