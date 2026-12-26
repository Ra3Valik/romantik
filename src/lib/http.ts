import { randomBytes } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { UserError } from './store.ts'

const COOKIE = 'romantik_visitor'

/** Выполняет действие от имени посетителя и заводит ему cookie, если её ещё нет */
export async function asVisitor(req: NextRequest, action: (visitor: string) => unknown): Promise<NextResponse> {
  const known = req.cookies.get(COOKIE)?.value
  const visitor = known && /^[\w-]{20,64}$/.test(known) ? known : randomBytes(18).toString('base64url')
  let res: NextResponse
  try {
    res = NextResponse.json(await action(visitor))
  } catch (e) {
    res = errorResponse(e)
  }
  if (visitor !== known) {
    res.cookies.set(COOKIE, visitor, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 86400,
      secure: (req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol).startsWith('https'),
    })
  }
  return res
}

export const visitorOf = (req: NextRequest) => req.cookies.get(COOKIE)?.value ?? ''

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
  console.error(e)
  return NextResponse.json({ error: 'Что-то сломалось на сервере. Попробуйте ещё раз' }, { status: 500 })
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await readBody(req, 512 * 1024)
  try {
    const v = JSON.parse(body.toString('utf8'))
    if (v && typeof v === 'object') return v
  } catch {}
  throw new UserError('Некорректный запрос')
}

export async function readBody(req: Request, max: number): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (req.body) {
    for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length
      if (size > max) throw new UserError('Слишком большой файл', 413)
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks)
}
