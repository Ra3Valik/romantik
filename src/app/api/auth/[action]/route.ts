import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { SESSION_DAYS, claim, login, logout, register, userBySession } from '@/lib/accounts.ts'
import { SESSION, errorResponse, isHttps, limitIp, readJson } from '@/lib/http.ts'
import { UserError } from '@/lib/store.ts'

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await params
    const res = NextResponse.json({ ok: true })
    if (action === 'logout') {
      logout(req.cookies.get(SESSION)?.value ?? '')
      res.cookies.delete(SESSION)
      return res
    }
    if (action !== 'login' && action !== 'register') throw new UserError('Не найдено', 404)
    const body = await readJson(req)
    limitIp(req, action, action === 'login' ? 60 : 10)
    const session = action === 'login' ? login(body.email, body.password) : register(body.email, body.password)
    claim(userBySession(session)!.id, body.mine)
    res.cookies.set(SESSION, session, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86400, secure: isHttps(req),
    })
    return res
  } catch (e) {
    return errorResponse(e)
  }
}
