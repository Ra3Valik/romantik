'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, loadMine, message } from '@/lib/client.ts'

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
      <p>Собирать сюрпризы можно и без аккаунта. С ним они доступны на любом устройстве, а ещё можно подключить Claude.</p>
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

export function Account({ email, keyHint, surprises }: {
  email: string; keyHint: string; surprises: { token: string; name: string; published: boolean }[]
}) {
  const router = useRouter()
  const [key, setKey] = useState('')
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
      <h2>Ключ Claude</h2>
      <p>{keyHint
        ? `Подключён ключ, который заканчивается на ${keyHint}. В редакторе у каждого блока есть кнопка «Claude».`
        : 'С ключом Claude сможет придумывать подписи по вашим фото, добавлять слайды, вопросы и тексты.'}</p>
      <label className="field"><span>{keyHint ? 'Новый ключ' : 'Ключ API'}</span>
        <input type="password" autoComplete="off" value={key} placeholder="sk-ant-…" onChange={(e) => setKey(e.target.value)} />
        <small>Создайте ключ на platform.claude.com и поставьте для него лимит расходов. Подписка Claude Pro или Max сюда не подходит. Ключ хранится зашифрованным, целиком мы его больше не покажем.</small></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy || !key.trim()}>{busy ? 'Проверяем…' : 'Сохранить ключ'}</button>
        {keyHint && <button type="button" className="small-btn danger" disabled={busy} onClick={() => act(() => api('/api/account/key', 'DELETE'))}>Удалить ключ</button>}
      </div>
    </form>
  </>
}
