import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { Editor } from '@/components/Editor'
import { userBySession } from '@/lib/accounts.ts'
import { SESSION } from '@/lib/http.ts'
import { type AuthorView, UserError, loadForAuthor } from '@/lib/store.ts'

export const metadata: Metadata = { title: 'Редактор сюрприза', robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let view: AuthorView
  try {
    view = loadForAuthor(token)
  } catch (e) {
    if (e instanceof UserError) notFound()
    throw e
  }
  const user = userBySession((await cookies()).get(SESSION)?.value ?? '')
  return <Editor token={token} initial={view} ai={!user ? 'guest' : user.keyHint ? 'ready' : 'nokey'} />
}
