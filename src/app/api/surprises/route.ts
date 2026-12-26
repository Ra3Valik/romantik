import type { NextRequest } from 'next/server'
import { claim } from '@/lib/accounts.ts'
import { errorResponse, limitIp, readJson, userOf } from '@/lib/http.ts'
import { createSurprise } from '@/lib/store.ts'
import { fromTemplate } from '@/lib/templates.ts'

export async function POST(req: NextRequest) {
  try {
    const { template } = await readJson(req)
    limitIp(req, 'create', 30)
    const token = createSurprise(fromTemplate(template))
    const user = userOf(req)
    if (user) claim(user.id, [token])
    return Response.json({ token })
  } catch (e) {
    return errorResponse(e)
  }
}
