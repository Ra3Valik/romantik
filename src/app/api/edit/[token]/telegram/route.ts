import { botName } from '@/lib/bot.ts'
import { errorResponse, readJson } from '@/lib/http.ts'
import { UserError, disconnectSurprise, telegramCode } from '@/lib/store.ts'
import { TelegramError, telegramEnabled } from '@/lib/telegram.ts'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(req: Request, { params }: Ctx) {
  try {
    if (!telegramEnabled()) throw new UserError('Бот на сайте ещё не настроен', 503)
    const timeZone = String((await readJson(req)).timeZone ?? '').replace(/[^\w/+-]/g, '').slice(0, 60)
    const code = telegramCode((await params).token, timeZone)
    return Response.json({ url: `https://t.me/${await botName()}?start=${code}` })
  } catch (e) {
    return errorResponse(e instanceof TelegramError ? new UserError('Telegram сейчас не отвечает. Попробуйте позже', 502) : e)
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    disconnectSurprise((await params).token)
    return Response.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
