'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { type Mine, api, loadMine, message, rememberMine } from '@/lib/client.ts'
import { TEMPLATES } from '@/lib/templates.ts'

export function StartPanel() {
  const router = useRouter()
  const [mine, setMine] = useState<Mine[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  useEffect(() => setMine(loadMine()), [])

  async function start(template: string) {
    setBusy(template)
    setError('')
    try {
      const { token } = await api<{ token: string }>('/api/surprises', 'POST', { template })
      rememberMine(token, '')
      router.push(`/edit/${token}`)
    } catch (e) {
      setError(message(e))
      setBusy('')
    }
  }

  return (
    <section className="start" id="templates">
      <h2>С чего начнём?</h2>
      <div className="templates">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="template" data-theme={t.theme} disabled={busy !== ''} onClick={() => start(t.id)}>
            <strong>{t.name}</strong>
            <span>{t.about}</span>
            <em>{busy === t.id ? 'Создаём…' : 'Выбрать'}</em>
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {mine.length > 0 && (
        <div className="mine">
          <h2>Ваши сюрпризы</h2>
          <ul>
            {mine.map((m) => (
              <li key={m.token}><a href={`/edit/${m.token}`}>{m.name ? `Для: ${m.name}` : 'Без имени'}</a></li>
            ))}
          </ul>
          <p>Список хранится только в этом браузере. Чтобы открывать их с других устройств, войдите в <a href="/account">аккаунт</a>.</p>
        </div>
      )}
    </section>
  )
}
