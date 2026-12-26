import type { NextRequest } from 'next/server'
import { errorResponse, visitorOf } from '@/lib/http.ts'
import { getInvite } from '@/lib/store.ts'
import { inviteIcs } from '@/lib/surprise.ts'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params
    const block = req.nextUrl.searchParams.get('block') ?? ''
    const { title, response } = getInvite(slug, visitorOf(req), block)
    return new Response(inviteIcs(`${slug}-${block}`, title, response), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="svidanie.ics"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return errorResponse(e)
  }
}
