import type { NextRequest } from 'next/server'
import { asVisitor, readJson } from '@/lib/http.ts'
import { UserError, getState, respond, solve, unlock } from '@/lib/store.ts'

// Только POST: превью ссылки в мессенджерах делает GET и не должно считаться открытием
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return asVisitor(req, async (visitor) => {
    const body = await readJson(req)
    const block = String(body.block ?? '')
    switch (body.action) {
      case 'open': return getState(slug, visitor)
      case 'unlock': return unlock(slug, visitor, String(body.secret ?? ''))
      case 'solve': return solve(slug, visitor, block, String(body.answer ?? ''))
      case 'respond':
        return respond(slug, visitor, block, {
          accepted: body.accepted === true, place: String(body.place ?? ''), time: String(body.time ?? ''),
        })
      default: throw new UserError('Неизвестное действие')
    }
  })
}
