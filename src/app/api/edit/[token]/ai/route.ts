import type { NextRequest } from 'next/server'
import { getApiKey } from '@/lib/accounts.ts'
import { edit } from '@/lib/ai.ts'
import { errorResponse, readJson, userOf } from '@/lib/http.ts'
import { UserError, limit, loadForAuthor } from '@/lib/store.ts'

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { data } = loadForAuthor((await params).token)
    const user = userOf(req)
    if (!user) throw new UserError('Войдите в аккаунт', 401)
    const body = await readJson(req)
    const instruction = String(body.instruction ?? '').trim()
    if (!instruction) throw new UserError('Напишите, что изменить')
    if (instruction.length > 4000) throw new UserError('Слишком длинная просьба')
    const key = getApiKey(user.id)
    limit(`ai:${user.id}`, 40, 3600_000)
    const timeZone = String(body.timeZone ?? '').replace(/[^\w/+-]/g, '').slice(0, 60) || 'UTC'
    return Response.json(await edit(key, data, { blockId: String(body.block ?? ''), instruction, timeZone }, req.signal))
  } catch (e) {
    return errorResponse(e)
  }
}
