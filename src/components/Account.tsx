'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, loadMine, message } from '@/lib/client.ts'
import type { Assistant } from '@/lib/types.ts'

export function AuthForm() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isNew = mode === 'register'
  return (
    <form className="panel" onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      setError('')
      try {
        await api(`/api/auth/${mode}`, 'POST', { email, password, mine: loadMine().map((m) => m.token) })
        router.refresh()
      } catch (err) { setError(message(err)) }
      setBusy(false)
    }}>
      <h1>{isNew ? 'Новый аккаунт' : 'Вход'}</h1>
      <p>Собирать сюрпризы можно и без аккаунта. С ним они доступны на любом устройстве, а ещё можно подключить нейросеть, в том числе бесплатную.</p>
      <label className="field"><span>Почта</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="field"><span>Пароль</span>
        <input type="password" required minLength={isNew ? 8 : undefined} maxLength={200} autoComplete={isNew ? 'new-password' : 'current-password'}
          value={password} onChange={(e) => setPassword(e.target.value)} />
        {isNew && <small>Не короче 8 символов. Писем сайт не отправляет, поэтому сохраните пароль: сбросить его сами вы не сможете.</small>}</label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy}>{isNew ? 'Создать аккаунт' : 'Войти'}</button>
        <button type="button" className="small-btn" onClick={() => { setMode(isNew ? 'login' : 'register'); setError('') }}>
          {isNew ? 'У меня есть аккаунт' : 'Зарегистрироваться'}</button>
      </div>
    </form>
  )
}

export function Account({ email, keyHint, assistant, surprises }: {
  email: string; keyHint: string; assistant: Assistant | null; surprises: { token: string; name: string; published: boolean }[]
}) {
  const router = useRouter()
  const [key, setKey] = useState('')
  const [pick, setPick] = useState<Assistant>(assistant ?? 'openrouter')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function act(run: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await run()
      setKey('')
      router.refresh()
    } catch (e) { setError(message(e)) }
    setBusy(false)
  }

  return <>
    <section className="panel">
      <h1>Аккаунт</h1>
      <div className="row"><span>{email}</span>
        <button className="small-btn" disabled={busy} onClick={() => act(() => api('/api/auth/logout', 'POST', {}))}>Выйти</button></div>
    </section>
    <section className="panel">
      <h2>Ваши сюрпризы</h2>
      {surprises.length ? (
        <ul className="events">{surprises.map((s) => (
          <li key={s.token}><a href={`/edit/${s.token}`}>{s.name ? `Для: ${s.name}` : 'Без имени'}</a>{s.published ? ', опубликован' : ', черновик'}</li>
        ))}</ul>
      ) : <p>Пока пусто.</p>}
      <a className="small-btn" href="/#templates">Собрать новый</a>
    </section>
    <form className="panel" onSubmit={(e) => { e.preventDefault(); act(() => api('/api/account/key', 'PUT', { key })) }}>
      <h2>Ключ нейросети</h2>
      <p>{assistant
        ? `Подключён ключ ${assistant === 'claude' ? 'Claude' : 'OpenRouter'}, который заканчивается на ${keyHint}. В редакторе у каждого блока есть кнопка «${assistant === 'claude' ? 'Claude' : 'Нейросеть'}».`
        : 'С ключом нейросеть сможет придумывать подписи по вашим фото, добавлять слайды, вопросы и тексты. Без ключа сайт подставляет готовые фразы.'}</p>
      <fieldset className="themes">
        <legend>{assistant ? 'Заменить на' : 'Что подключить'}</legend>
        <label><input type="radio" name="assistant" checked={pick === 'openrouter'} onChange={() => setPick('openrouter')} />OpenRouter, бесплатно</label>
        <label><input type="radio" name="assistant" checked={pick === 'claude'} onChange={() => setPick('claude')} />Claude, платно</label>
      </fieldset>
      {pick === 'openrouter' ? <>
        <ol className="steps">
          <li>Откройте <a href="https://openrouter.ai" target="_blank" rel="noreferrer">openrouter.ai</a> и зарегистрируйтесь. Карта не нужна.</li>
          <li>Перейдите на страницу <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a> и создайте новый ключ. Имя любое, например «Романтик».</li>
          <li>Скопируйте ключ сразу: целиком его показывают один раз. Он начинается с <code>sk-or-v1-</code>.</li>
          <li>Вставьте его ниже и сохраните.</li>
        </ol>
        <p>Бесплатно доступно около 50 запросов в день. Сайт обращается только к бесплатным моделям, поэтому деньги не спишутся. Одна правка может занять до трёх запросов, если первая модель занята.</p>
        <p>Бесплатные модели запускают сторонние компании, и они могут хранить присланное и обучать на нём свои модели. Запретить это можно в <a href="https://openrouter.ai/settings/privacy" target="_blank" rel="noreferrer">настройках приватности</a>, но тогда часть бесплатных моделей может стать недоступна.</p>
      </> : (
        <ol className="steps">
          <li>Откройте <a href="https://platform.claude.com" target="_blank" rel="noreferrer">platform.claude.com</a>, зарегистрируйтесь и пополните баланс. Подписка Claude Pro или Max сюда не подходит.</li>
          <li>Создайте ключ API и поставьте лимит расходов. Ключ начинается с <code>sk-ant-</code>.</li>
          <li>Вставьте его ниже и сохраните.</li>
        </ol>
      )}
      <label className="field"><span>{keyHint ? 'Новый ключ' : 'Ключ API'}</span>
        <input type="password" autoComplete="off" value={key} placeholder={pick === 'claude' ? 'sk-ant-…' : 'sk-or-v1-…'} onChange={(e) => setKey(e.target.value)} />
        <small>Ключ хранится зашифрованным, целиком мы его больше не покажем.</small></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy || !key.trim()}>{busy ? 'Проверяем…' : 'Сохранить ключ'}</button>
        {keyHint && <button type="button" className="small-btn danger" disabled={busy} onClick={() => act(() => api('/api/account/key', 'DELETE'))}>Удалить ключ</button>}
      </div>
    </form>
  </>
}
