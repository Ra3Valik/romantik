import type { NextRequest } from 'next/server'
import { providerOf, setApiKey } from '@/lib/accounts.ts'
import { checkKey } from '@/lib/ai.ts'
import { errorResponse, readJson, userOf } from '@/lib/http.ts'
import { UserError, limit } from '@/lib/store.ts'

function requireUser(req: NextRequest) {
  const user = userOf(req)
  if (!user) throw new UserError('Войдите в аккаунт', 401)
  return user
}

export async function PUT(req: NextRequest) {
  try {
    const user = requireUser(req)
    const key = String((await readJson(req)).key ?? '').trim()
    if (!providerOf(key)) throw new UserError('Это не похоже на ключ. У OpenRouter он начинается с sk-or-v1-, у Claude с sk-ant-')
    limit(`key:${user.id}`, 20, 3600_000)
    await checkKey(key)
    setApiKey(user.id, key)
    return Response.json({ keyHint: key.slice(-4) })
  } catch (e) {
    return errorResponse(e)
  }
}

export async function DELETE(req: NextRequest) {
  try {
    setApiKey(requireUser(req).id, '')
    return Response.json({ keyHint: '' })
  } catch (e) {
    return errorResponse(e)
  }
}
