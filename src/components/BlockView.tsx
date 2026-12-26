'use client'
import { useState } from 'react'
import { formatTime, message } from '@/lib/client.ts'
import type { InviteBlock, InviteResponse, PrizeKind, PublicBlock, PuzzleBlock } from '@/lib/types.ts'
import { SecretForm } from './Player'
import { StoriesCard } from './Stories'

export type Actions = {
  solve: (block: string, answer: string) => Promise<void>
  respond: (block: string, r: InviteResponse) => Promise<void>
  icsUrl: (block: string) => string
}
type Props = {
  block: PublicBlock; solved?: boolean; response?: InviteResponse; autoPlay?: boolean
  /** Без действий блок показывается как предпросмотр */
  actions?: Actions
}

const PRIZES: Record<PrizeKind, string> = {
  coupon: 'Купон', certificate: 'Сертификат', video: 'Видеопослание', hint: 'Где искать подарок',
}
const src = (file: string) => `/files/${file}`

export function BlockView({ block: b, solved = false, response, autoPlay, actions }: Props) {
  switch (b.type) {
    case 'text':
      return <section className="b-text">{b.heading && <h2>{b.heading}</h2>}{b.text && <p>{b.text}</p>}</section>
    case 'photo':
      return (
        <figure className="b-photo">
          {b.file ? <img src={src(b.file)} alt={b.caption} /> : <div className="empty">Здесь будет фото</div>}
          {b.caption && <figcaption>{b.caption}</figcaption>}
        </figure>
      )
    case 'story':
      return (
        <section className="b-story">
          {b.heading && <h2>{b.heading}</h2>}
          {b.items.length === 0 && <div className="empty">Здесь будут фото</div>}
          {b.items.map((i, n) => (
            <figure key={n}>
              <img src={src(i.file)} alt={i.caption} loading="lazy" />
              {(i.date || i.caption) && <figcaption>{i.date && <b>{i.date}</b>}{i.caption}</figcaption>}
            </figure>
          ))}
        </section>
      )
    case 'stories':
      return <StoriesCard block={b} />
    case 'music':
      return (
        <section className="b-music">
          {b.title && <p>{b.title}</p>}
          {b.file ? <audio controls loop autoPlay={autoPlay} src={src(b.file)} /> : <div className="empty">Здесь будет музыка</div>}
        </section>
      )
    case 'quiz':
      return (
        <section className="card">
          <h2>{b.question || 'Ваш вопрос'}</h2>
          {solved ? <p className="done">Верно!</p>
            : b.options.length ? <Options options={b.options} onPick={actions && ((v) => actions.solve(b.id, v))} />
            : <SecretForm label="Твой ответ" button="Ответить" onSubmit={actions && ((v) => actions.solve(b.id, v))} />}
        </section>
      )
    case 'puzzle':
      return (
        <section className="card">
          <h2>{b.text || 'Собери фотографию'}</h2>
          {!b.file ? <div className="empty">Здесь будет пазл</div>
            : solved ? <><img className="puzzle-done" src={src(b.file)} alt="Собранная фотография" /><p className="done">Собрано!</p></>
            : <Puzzle key={b.file + b.size} block={b} onSolved={actions && (() => actions.solve(b.id, ''))} />}
        </section>
      )
    case 'prize':
      return <Prize key={b.id} kind={PRIZES[b.kind]} title={b.title} text={b.text} video={b.kind === 'video' ? b.file : ''} preview={!actions} />
    case 'invite':
      return <Invite block={b} response={response} actions={actions} />
  }
}

function Options({ options, onPick }: { options: string[]; onPick?: (v: string) => Promise<void> }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="options">
      {options.map((o, i) => (
        <button key={i} className="choice" disabled={busy} onClick={async () => {
          if (!onPick) return
          setBusy(true)
          setError('')
          try { await onPick(o) } catch (e) { setError(message(e)) }
          setBusy(false)
        }}>{o}</button>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function shuffled(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  if (a.every((v, i) => v === i)) [a[0], a[1]] = [a[1], a[0]]
  return a
}

/** Две детали меняются местами по нажатию: удобно на телефоне и работает с клавиатуры */
function Puzzle({ block, onSolved }: { block: PuzzleBlock; onSolved?: () => Promise<void> }) {
  const n = block.size
  const [order, setOrder] = useState<number[] | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [ratio, setRatio] = useState(1)
  const [error, setError] = useState('')
  const complete = order !== null && order.every((v, i) => v === i)

  async function finish() {
    setError('')
    try { await onSolved?.() } catch (e) { setError(message(e)) }
  }
  function tap(i: number) {
    if (!order || complete) return
    if (picked === null) return setPicked(i)
    const next = [...order]
    ;[next[i], next[picked]] = [next[picked], next[i]]
    setPicked(null)
    setOrder(next)
    if (next.every((v, k) => v === k)) finish()
  }
  async function start() {
    // Пропорции берём у самого фото, чтобы пазл его не искажал
    const img = new Image()
    img.src = src(block.file)
    try {
      await img.decode()
      setRatio(img.naturalWidth / img.naturalHeight)
      setError('')
      setOrder(shuffled(n * n))
    } catch {
      setError('Фото не загрузилось. Попробуйте ещё раз')
    }
  }
  if (!order) {
    return (
      <div className="puzzle-start">
        <p>Нажми на две детали, чтобы поменять их местами.</p>
        <button className="btn" onClick={start}>Собирать</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    )
  }
  return (
    <>
      <div className="puzzle" style={{ gridTemplateColumns: `repeat(${n}, 1fr)`, gridTemplateRows: `repeat(${n}, 1fr)`, aspectRatio: ratio }}>
        {order.map((piece, i) => (
          <button key={i} aria-pressed={picked === i} aria-label={`Место ${i + 1}, деталь ${piece + 1}`} onClick={() => tap(i)}
            style={{
              backgroundImage: `url(${src(block.file)})`, backgroundSize: `${n * 100}% ${n * 100}%`,
              backgroundPosition: `${((piece % n) / (n - 1)) * 100}% ${(Math.floor(piece / n) / (n - 1)) * 100}%`,
            }} />
        ))}
      </div>
      {complete && !onSolved && <p className="done">Собрано!</p>}
      {error && <><p className="error" role="alert">{error}</p><button className="btn" onClick={finish}>Повторить</button></>}
    </>
  )
}

function Prize({ kind, title, text, video, preview }: {
  kind: string; title: string; text: string; video: string; preview: boolean
}) {
  const [open, setOpen] = useState(preview)
  if (!open) {
    return (
      <section className="prize closed">
        <h2>Приз твой</h2>
        <button className="btn" onClick={() => setOpen(true)}>Посмотреть приз</button>
      </section>
    )
  }
  return (
    <section className="prize">
      <p className="prize-kind">{kind}</p>
      <h2>{title || 'Название приза'}</h2>
      {video && <video controls playsInline src={src(video)} />}
      {text && <p>{text}</p>}
    </section>
  )
}

function Invite({ block: b, response, actions }: { block: InviteBlock; response?: InviteResponse; actions?: Actions }) {
  const [place, setPlace] = useState(b.places.length === 1 ? b.places[0] : '')
  const [time, setTime] = useState(b.times.length === 1 ? b.times[0] : '')
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function answer(accepted: boolean) {
    if (!actions) return
    setBusy(true)
    setError('')
    try {
      await actions.respond(b.id, { accepted, place, time })
      setEditing(false)
    } catch (e) { setError(message(e)) }
    setBusy(false)
  }

  if (response && !editing) {
    return (
      <section className="card">
        <h2>{response.accepted ? 'Договорились!' : 'Ответ отправлен'}</h2>
        {response.accepted
          ? <p>{formatTime(response.time)}{response.place && <><br />{response.place}</>}</p>
          : <p>В этот раз не получится. Можно передумать.</p>}
        <div className="row">
          {response.accepted && <a className="btn" href={actions?.icsUrl(b.id)}>Добавить в календарь</a>}
          <button className="btn quiet" onClick={() => setEditing(true)}>Изменить ответ</button>
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      <h2>{b.heading || 'Приглашение'}</h2>
      {b.text && <p>{b.text}</p>}
      <Choices legend="Когда" name={`${b.id}-time`} values={b.times} value={time} onChange={setTime} format={formatTime} />
      <Choices legend="Где" name={`${b.id}-place`} values={b.places} value={place} onChange={setPlace} />
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => answer(true)}>Да, пойдём</button>
        <button className="btn quiet" disabled={busy} onClick={() => answer(false)}>Не смогу</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

function Choices({ legend, name, values, value, onChange, format = (v) => v }: {
  legend: string; name: string; values: string[]; value: string; onChange: (v: string) => void; format?: (v: string) => string
}) {
  if (!values.length) return null
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {values.map((v, i) => (
        <label key={i} className="choice">
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />{format(v)}
        </label>
      ))}
    </fieldset>
  )
}
