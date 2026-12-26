import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Player } from '@/components/Player'
import { isPublished } from '@/lib/store.ts'

export const metadata: Metadata = {
  title: 'Для тебя есть сюрприз',
  description: 'Открой, когда будет минутка',
  robots: { index: false, follow: false },
  openGraph: { title: 'Для тебя есть сюрприз', description: 'Открой, когда будет минутка' },
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!isPublished(slug)) notFound()
  return <Player slug={slug} />
}
