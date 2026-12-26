'use client'
import { useCallback, useEffect, useState } from 'react'
import { api, message } from '@/lib/client.ts'
import type { PublicState } from '@/lib/types.ts'
import { type Actions, BlockView } from './BlockView'
import { Envelope } from './Envelope'

export function Player({ slug }: { slug: string }) {
  const [state, setState] = useState<PublicState | null>(null)
  const [error, setError] = useState('')
  const [entered, setEntered] = useState(false)

  const send = useCallback(async (body: object) => {
    setState(await api<PublicState>(`/api/s/${slug}`, 'POST', body))
  }, [slug])
  const load = useCallback(() => {
    setError('')
    send({ action: 'open' }).catch((e) => setError(message(e)))
  }, [send])
  useEffect(load, [load])

  if (!state) {
    return (
      <main className="center" data-theme="cherry">
        {error ? <><p role="alert">{error}</p><button className="btn" onClick={load}>Повторить</button></> : <p>Открываем…</p>}
      </main>
    )
  }
  const name = state.recipient || 'тебя'
  if (state.status === 'timer') {
    return (
      <main className="center" data-theme={state.theme}>
        <Envelope name={name} />
        <h1>Ещё чуть-чуть</h1>
        <Countdown openAt={state.openAt} now={state.now} onDone={load} />
      </main>
    )
  }
  if (state.status === 'locked') {
    return (
      <main className="center" data-theme={state.theme}>
        <Envelope name={name} />
        <h1>{state.kind === 'question' ? state.question : 'Сюрприз под паролем'}</h1>
        <SecretForm label={state.kind === 'question' ? 'Твой ответ' : 'Пароль'} button="Открыть"
          onSubmit={(secret) => send({ action: 'unlock', secret })} />
      </main>
    )
  }
  if (!entered) {
    return (
      <main className="center" data-theme={state.theme}>
        <Envelope name={name} />
        <h1>Тебе письмо</h1>
        {state.author && <p>Отправитель: {state.author}</p>}
        <button className="btn" onClick={() => { setEntered(true); window.scrollTo(0, 0) }}>Открыть</button>
      </main>
    )
  }
  const actions: Actions = {
    solve: (block, answer) => send({ action: 'solve', block, answer }),
    respond: (block, r) => send({ action: 'respond', block, ...r }),
    icsUrl: (block) => `/api/s/${slug}/ics?block=${encodeURIComponent(block)}`,
  }
  const firstMusic = state.blocks.find((b) => b.type === 'music')?.id
  return (
    <main className="page" data-theme={state.theme}>
      {state.tasksTotal > 0 && (
        <p className="progress" role="status">
          Заданий пройдено: {state.blocks.filter((b) => state.solved.includes(b.id)).length} из {state.tasksTotal}
        </p>
      )}
      {state.blocks.map((b) => (
        <BlockView key={b.id} block={b} solved={state.solved.includes(b.id)} response={state.responses[b.id]}
          actions={actions} autoPlay={b.id === firstMusic} />
      ))}
      {state.hasMore && <p className="more">Продолжение откроется после этого задания</p>}
    </main>
  )
}

export function SecretForm({ label, button, onSubmit }: {
  label: string; button: string; onSubmit?: (v: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form className="answer" onSubmit={async (e) => {
      e.preventDefault()
      if (!onSubmit || !value.trim()) return
      setBusy(true)
      setError('')
      try { await onSubmit(value) } catch (err) { setError(message(err)) }
      setBusy(false)
    }}>
      <label>{label}<input value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" maxLength={200} /></label>
      <button className="btn" disabled={busy}>{button}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}

function Countdown({ openAt, now, onDone }: { openAt: string; now: string; onDone: () => void }) {
  const [left, setLeft] = useState(() => Date.parse(openAt) - Date.parse(now))
  useEffect(() => {
    // Считаем от времени сервера: часы на телефоне могут врать
    const end = Date.now() + Date.parse(openAt) - Date.parse(now)
    const timer = setInterval(() => {
      const rest = end - Date.now()
      setLeft(rest)
      if (rest <= 0) {
        clearInterval(timer)
        setTimeout(onDone, 500)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [openAt, now, onDone])
  const s = Math.max(0, Math.ceil(left / 1000))
  const parts: [number, string][] = [
    [Math.floor(s / 86400), 'дн'], [Math.floor(s / 3600) % 24, 'ч'], [Math.floor(s / 60) % 60, 'мин'], [s % 60, 'сек'],
  ]
  return (
    <div className="countdown" role="timer">
      {parts.map(([n, unit]) => <div key={unit}><b>{String(n).padStart(2, '0')}</b><span>{unit}</span></div>)}
    </div>
  )
}
