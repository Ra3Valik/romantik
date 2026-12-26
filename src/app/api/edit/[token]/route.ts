import type { NextRequest } from 'next/server'
import { asVisitor, errorResponse, readJson } from '@/lib/http.ts'
import { deleteSurprise, listEvents, saveSurprise, telegramStatus } from '@/lib/store.ts'

type Ctx = { params: Promise<{ token: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { token } = await params
    return Response.json({ events: listEvents(token), telegram: telegramStatus(token) })
  } catch (e) {
    return errorResponse(e)
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { token } = await params
  return asVisitor(req, async (visitor) => {
    const body = await readJson(req)
    return saveSurprise(token, { data: body.data, secret: body.secret, published: body.published }, visitor)
  })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    deleteSurprise((await params).token)
    return Response.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
