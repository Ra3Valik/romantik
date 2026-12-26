'use client'
import QRCode from 'qrcode'
import { useCallback, useEffect, useState } from 'react'
import { api, formatTime, message } from '@/lib/client.ts'
import type { InviteResponse, SurpriseEvent } from '@/lib/types.ts'

function describe(e: SurpriseEvent): string {
  switch (e.kind) {
    case 'opened': return 'Сюрприз открыт'
    case 'solved': return `Решено задание: ${e.detail}`
    case 'finished': return 'Квест пройден'
    case 'declined': return 'Приглашение отклонено'
    case 'accepted': {
      const r = JSON.parse(e.detail) as InviteResponse
      return `Приглашение принято: ${formatTime(r.time)}${r.place ? `, ${r.place}` : ''}`
    }
  }
}

function CopyLink({ label, url }: { label: string; url: string }) {
  const [note, setNote] = useState('')
  return (
    <div className="copy">
      <label className="field"><span>{label}</span><input readOnly value={url} onFocus={(e) => e.target.select()} /></label>
      <button className="small-btn" onClick={async () => {
        try {
          await navigator.clipboard.writeText(url)
          setNote('Скопировано')
        } catch {
          setNote('Скопируйте вручную')
        }
        setTimeout(() => setNote(''), 2000)
      }}>{note || 'Копировать'}</button>
    </div>
  )
}

export function SharePanel({ token, slug, published, onPublish, onDelete }: {
  token: string; slug: string; published: boolean
  onPublish: (v: boolean) => Promise<unknown>; onDelete: () => Promise<void>
}) {
  const [qr, setQr] = useState('')
  const [events, setEvents] = useState<SurpriseEvent[] | null>(null)
  const [telegram, setTelegram] = useState<'none' | 'off' | 'on'>('none')
  const [botUrl, setBotUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Панель появляется только после нажатия на вкладку, поэтому window здесь всегда есть
  const link = `${window.location.origin}/s/${slug}`

  useEffect(() => {
    QRCode.toDataURL(link, { width: 640, margin: 2, color: { dark: '#5c0d20', light: '#ffffff' } }).then(setQr, () => {})
  }, [link])
  const loadEvents = useCallback(() => {
    api<{ events: SurpriseEvent[]; telegram: 'none' | 'off' | 'on' }>(`/api/edit/${token}`, 'GET')
      .then((r) => { setEvents(r.events); setTelegram(r.telegram); setError('') }, (e) => setError(message(e)))
  }, [token])
  useEffect(() => {
    loadEvents()
    const timer = setInterval(() => { if (!document.hidden) loadEvents() }, 15_000)
    // Автор возвращается из Telegram: сразу показываем, что бот подключён
    window.addEventListener('focus', loadEvents)
    return () => { clearInterval(timer); window.removeEventListener('focus', loadEvents) }
  }, [loadEvents])

  async function publish(v: boolean) {
    setBusy(true)
    await onPublish(v).catch(() => {}) // текст ошибки показывает редактор
    setBusy(false)
  }

  return <>
    <section className="panel">
      <h2>{published ? 'Сюрприз опубликован' : 'Сюрприз пока видите только вы'}</h2>
      {published ? <>
        <CopyLink label="Ссылка для любимого человека" url={link} />
        {qr && <div className="qr"><img src={qr} alt="QR-код со ссылкой на сюрприз" /><a className="small-btn" href={qr} download="surprise-qr.png">Скачать QR-код</a></div>}
        <div className="row">
          <a className="small-btn" href={link} target="_blank" rel="noreferrer">Открыть как получатель</a>
          <button className="small-btn" disabled={busy} onClick={() => publish(false)}>Снять с публикации</button>
        </div>
      </> : <>
        <p>После публикации появятся ссылка и QR-код. Менять страницу можно будет и потом.</p>
        <button className="btn" disabled={busy} onClick={() => publish(true)}>Опубликовать</button>
      </>}
    </section>
    <section className="panel">
      <h2>Что произошло</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {events?.length === 0 && <p>Пока тихо. Здесь появится запись, когда сюрприз откроют.</p>}
      {events && events.length > 0 && (
        <ul className="events">{events.map((e) => <li key={e.id}><time>{formatTime(e.at)}</time>{describe(e)}</li>)}</ul>
      )}
    </section>
    {telegram !== 'none' && (
      <section className="panel">
        <h2>Уведомления в Telegram</h2>
        {telegram === 'on' ? <>
          <p>Подключены. Бот напишет, когда сюрприз откроют, пройдут задания или ответят на приглашение.</p>
          <button className="small-btn" onClick={() => {
            setBotUrl('')
            api(`/api/edit/${token}/telegram`, 'DELETE').then(loadEvents, (e) => setError(message(e)))
          }}>Отключить</button>
        </> : botUrl ? <>
          <p>Откройте бота и нажмите «Запустить» (Start).</p>
          <a className="btn" href={botUrl} target="_blank" rel="noreferrer">Открыть бота</a>
        </> : <>
          <p>Бот напишет вам, когда сюрприз откроют, пройдут задания или ответят на приглашение.</p>
          <button className="small-btn" onClick={() => {
            api<{ url: string }>(`/api/edit/${token}/telegram`, 'POST', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
              .then((r) => setBotUrl(r.url), (e) => setError(message(e)))
          }}>Подключить Telegram</button>
        </>}
      </section>
    )}
    <section className="panel">
      <h2>Ссылка на редактор</h2>
      <p>Сохраните её: по ней можно вернуться с другого устройства. Никому не отправляйте, в ней видны все ответы.</p>
      <CopyLink label="Только для вас" url={`${window.location.origin}/edit/${token}`} />
      <button className="small-btn danger" onClick={() => {
        if (confirm('Удалить сюрприз вместе с фото и ответами? Вернуть его не получится.')) onDelete().catch((e) => setError(message(e)))
      }}>Удалить сюрприз</button>
    </section>
  </>
}
