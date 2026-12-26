import { errorResponse, readJson } from '@/lib/http.ts'
import { createSurprise } from '@/lib/store.ts'
import { fromTemplate } from '@/lib/templates.ts'

export async function POST(req: Request) {
  try {
    const { template } = await readJson(req)
    return Response.json({ token: createSurprise(fromTemplate(template)) })
  } catch (e) {
    return errorResponse(e)
  }
}
