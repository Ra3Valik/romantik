import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Editor } from '@/components/Editor'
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
  return <Editor token={token} initial={view} />
}
