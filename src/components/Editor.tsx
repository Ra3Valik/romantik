'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, forgetMine, message, rememberMine } from '@/lib/client.ts'
import type { AuthorView } from '@/lib/store.ts'
import { LIMITS, blockProblem, toPublic } from '@/lib/surprise.ts'
import { emptyBlock } from '@/lib/templates.ts'
import type { Assistant, Block, BlockType, LockKind, Surprise, Theme } from '@/lib/types.ts'
import { AiPanel } from './AiPanel'
import { BlockForm, DateField, Field } from './BlockForm'
import { BlockView } from './BlockView'
import { SharePanel } from './SharePanel'

const BLOCKS: Record<BlockType, string> = {
  text: 'Текст', photo: 'Фото', story: 'Фотоистория', stories: 'Сторис', music: 'Музыка',
  quiz: 'Вопрос', puzzle: 'Пазл', prize: 'Приз', invite: 'Приглашение',
}
const THEMES: Record<Theme, string> = { cherry: 'Вишня', night: 'Ночь', meadow: 'Луг' }
const TABS = { page: 'Страница', ai: 'Нейросеть', access: 'Доступ', share: 'Отправка' }
type Tab = keyof typeof TABS

export function Editor({ token, initial, ai }: {
  token: string; initial: AuthorView
  /** Чей ключ подключён. Без ключа кнопок нейросети нет */
  ai: Assistant | null
}) {
  const router = useRouter()
  const aiName = ai === 'claude' ? 'Claude' : 'Нейросеть'
  const [data, setData] = useState<Surprise>(initial.data)
  const [meta, setMeta] = useState({ slug: initial.slug, published: initial.published, hasSecret: initial.hasSecret })
  const [secret, setSecret] = useState('')
  const [tab, setTab] = useState<Tab>('page')
  const [preview, setPreview] = useState(false)
  const [status, setStatus] = useState<'saved' | 'dirty' | 'error'>('saved')
  const [error, setError] = useState('')

  const [askFor, setAskFor] = useState('')
  const [aiBusy, setAiBusy] = useState(false)

  const latest = useRef({ data, secret })
  latest.current = { data, secret }
  const version = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  /** Сохранения идут строго по очереди, чтобы старый запрос не перезаписал новый */
  const save = useCallback((published?: boolean) => {
    const run = async () => {
      const saving = version.current
      const { data, secret } = latest.current
      try {
        const view = await api<AuthorView>(`/api/edit/${token}`, 'PUT', { data, secret: secret || undefined, published })
        setMeta({ slug: view.slug, published: view.published, hasSecret: view.hasSecret })
        rememberMine(token, data.recipient)
        if (saving === version.current) setStatus('saved')
        setError('')
      } catch (e) {
        // Отказ в публикации не значит, что правки потеряны: их сохраняет обычное автосохранение
        if (published === undefined) setStatus('error')
        setError(message(e))
        throw e
      }
    }
    const next = queue.current.then(run, run)
    queue.current = next.catch(() => {})
    return next
  }, [token])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    version.current++
    setStatus('dirty')
    const timer = setTimeout(() => save().catch(() => {}), 800)
    return () => clearTimeout(timer)
  }, [data, secret, save])

  useEffect(() => {
    if (status === 'saved') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [status])

  const set = (fields: Partial<Surprise>) => setData((d) => ({ ...d, ...fields }))
  const setBlocks = (f: (b: Block[]) => Block[]) => setData((d) => ({ ...d, blocks: f(d.blocks) }))
  const aiPanel = (scope: string, type: BlockType | 'page') => ai && (
    <AiPanel key={scope} assistant={ai} token={token} scope={scope} type={type} beforeRun={() => save()} onBusy={setAiBusy}
      onResult={(blocks) => {
        const before = latest.current.data.blocks
        setBlocks(() => blocks)
        // Отменяем только то, что меняла нейросеть: другие блоки автор мог поправить позже
        const old = before.find((b) => b.id === scope)
        return () => setBlocks((now) => (old ? now.map((b) => (b.id === scope ? old : b)) : before))
      }} />
  )
  const move = (i: number, by: number) => setBlocks((bs) => {
    const next = [...bs]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    return next
  })

  return (
    <div className="editor">
      <header className="bar">
        <a href="/" className="logo">Романтик</a>
        <nav aria-label="Разделы редактора">
          {(Object.keys(TABS) as Tab[]).filter((t) => t !== 'ai' || ai).map((t) => (
            <button key={t} aria-current={tab === t && !preview ? 'page' : undefined}
              onClick={() => { setTab(t); setPreview(false) }}>{t === 'ai' ? aiName : TABS[t]}</button>
          ))}
          <button className="only-narrow" aria-current={preview ? 'page' : undefined} onClick={() => setPreview(true)}>Просмотр</button>
        </nav>
        <span className="status" role="status">
          {status === 'saved' ? 'Сохранено' : status === 'dirty' ? 'Сохраняем…' : 'Не сохранено'}
        </span>
      </header>
      {error && (
        <p className="error banner" role="alert">{error}
          {status === 'error' && <button className="small-btn" onClick={() => save().catch(() => {})}>Повторить</button>}
        </p>
      )}
      <div className={preview ? 'work show-preview' : 'work'}>
        <div className={aiBusy ? 'forms is-busy' : 'forms'} inert={aiBusy}>
          {tab === 'page' && <>
            <section className="panel">
              <div className="pair">
                <Field label="Для кого" value={data.recipient} max={80} placeholder="Ани"
                  hint="На конверте будет: «Для …»" onChange={(recipient) => set({ recipient })} />
                <Field label="От кого" value={data.author} max={80} placeholder="Миша" onChange={(author) => set({ author })} />
              </div>
              <fieldset className="themes">
                <legend>Оформление</legend>
                {(Object.keys(THEMES) as Theme[]).map((t) => (
                  <label key={t} data-theme={t}>
                    <input type="radio" name="theme" checked={data.theme === t} onChange={() => set({ theme: t })} />{THEMES[t]}
                  </label>
                ))}
              </fieldset>
            </section>
            {data.blocks.map((b, i) => {
              const problem = blockProblem(b)
              return (
                <section className="panel" key={b.id} aria-label={`${BLOCKS[b.type]}, блок ${i + 1}`}>
                  <div className="panel-head">
                    <h2>{BLOCKS[b.type]}</h2>
                    {problem && <span className="todo">{problem}</span>}
                    <div className="tools">
                      {ai && <button className="small-btn" aria-expanded={askFor === b.id} onClick={() => setAskFor(askFor === b.id ? '' : b.id)}>{aiName}</button>}
                      <button className="small-btn" disabled={i === 0} aria-label="Поднять блок" onClick={() => move(i, -1)}>↑</button>
                      <button className="small-btn" disabled={i === data.blocks.length - 1} aria-label="Опустить блок" onClick={() => move(i, 1)}>↓</button>
                      <button className="small-btn" onClick={() => {
                        if (confirm(`Удалить блок «${BLOCKS[b.type]}»?`)) setBlocks((bs) => bs.filter((x) => x.id !== b.id))
                      }}>Удалить</button>
                    </div>
                  </div>
                  {askFor === b.id && aiPanel(b.id, b.type)}
                  <BlockForm block={b} token={token}
                    onChange={(update) => setBlocks((bs) => bs.map((x) => (x.id === b.id ? update(x) : x)))} />
                </section>
              )
            })}
            {data.blocks.length < LIMITS.blocks && (
              <section className="panel">
                <h2>Добавить блок</h2>
                <div className="adders">
                  {(Object.keys(BLOCKS) as BlockType[]).map((t) => (
                    <button key={t} className="small-btn" onClick={() => setBlocks((bs) => [...bs, emptyBlock(t)])}>{BLOCKS[t]}</button>
                  ))}
                </div>
                <small>Всё, что стоит ниже вопроса или пазла, откроется только после верного решения.</small>
              </section>
            )}
          </>}
          {tab === 'ai' && (
            <section className="panel">
              <h2>Попросить {ai === 'claude' ? 'Claude' : 'нейросеть'}</h2>
              <p>{aiName} видит всю страницу и может менять, добавлять и переставлять любые блоки. Правку можно отменить.</p>
              {aiPanel('', 'page')}
            </section>
          )}
          {tab === 'access' && <>
            <section className="panel">
              <h2>Когда откроется</h2>
              <DateField label="Дата и время" value={data.openAt} onChange={(openAt) => set({ openAt })}
                hint="До этого момента по ссылке виден обратный отсчёт. Оставьте пустым, чтобы открыть сразу." />
              {data.openAt && <button className="small-btn" onClick={() => set({ openAt: '' })}>Открыть сразу</button>}
            </section>
            <section className="panel">
              <h2>Кто сможет открыть</h2>
              <label className="field"><span>Защита</span>
                <select value={data.lock.kind} onChange={(e) => {
                  setSecret('')
                  setMeta((m) => ({ ...m, hasSecret: false }))
                  set({ lock: { ...data.lock, kind: e.target.value as LockKind } })
                }}>
                  <option value="none">Все, у кого есть ссылка</option>
                  <option value="password">По паролю</option>
                  <option value="question">По ответу на секретный вопрос</option>
                </select>
              </label>
              {data.lock.kind === 'question' && (
                <Field label="Вопрос" value={data.lock.question} placeholder="Как звали нашего первого кота?"
                  onChange={(question) => set({ lock: { ...data.lock, question } })} />
              )}
              {data.lock.kind !== 'none' && (
                <Field label={data.lock.kind === 'password' ? 'Пароль' : 'Ответ'} value={secret} max={200} onChange={setSecret}
                  hint={meta.hasSecret ? 'Уже задан. Введите новый, если хотите сменить.' : 'Без него сюрприз никто не откроет.'} />
              )}
            </section>
          </>}
          {tab === 'share' && (
            <SharePanel token={token} slug={meta.slug} published={meta.published} onPublish={(v) => save(v)}
              onDelete={async () => {
                await api(`/api/edit/${token}`, 'DELETE')
                forgetMine(token)
                setStatus('saved')
                router.push('/')
              }} />
          )}
        </div>
        <aside className="preview" aria-label="Предпросмотр">
          <div className="page" data-theme={data.theme}>
            {data.blocks.length === 0 && <p className="more">Добавьте первый блок, и он появится здесь</p>}
            {data.blocks.map((b) => <BlockView key={b.id} block={toPublic(b)} />)}
          </div>
        </aside>
      </div>
    </div>
  )
}
