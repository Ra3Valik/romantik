import { errorResponse, limitIp, readBody } from '@/lib/http.ts'
import { MAX_UPLOAD, loadForAuthor, saveFile } from '@/lib/store.ts'

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params
    loadForAuthor(token) // проверяем доступ до чтения тела
    limitIp(req, 'upload', 600)
    const group = new URL(req.url).searchParams.get('kind') ?? ''
    return Response.json({ file: saveFile(token, await readBody(req, MAX_UPLOAD), group) })
  } catch (e) {
    return errorResponse(e)
  }
}
