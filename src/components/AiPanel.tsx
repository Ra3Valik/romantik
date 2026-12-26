'use client'
import { useState } from 'react'
import { api, message } from '@/lib/client.ts'
import type { Assistant, Block, BlockType } from '@/lib/types.ts'

const IDEAS: Partial<Record<BlockType | 'page', string[]>> = {
  page: ['Придумай три вопроса о нас: ', 'Сделай тексты короче и смешнее', 'Добавь в конец приз и приглашение на ужин'],
  stories: ['Придумай подписи по тому, что видно на фото', 'Добавь слайд с признанием в конец', 'Сделай смешнее, без пафоса'],
  quiz: ['Сделай вопрос загадкой', 'Добавь три забавных неверных варианта'],
}

export function AiPanel({ assistant, token, scope, type, beforeRun, onBusy, onResult }: {
  assistant: Assistant
  token: string
  /** Пустая строка: вся страница */
  scope: string
  type: BlockType | 'page'
  beforeRun: () => Promise<unknown>
  onBusy: (busy: boolean) => void
  /** Применяет новые блоки и возвращает функцию отмены */
  onResult: (blocks: Block[]) => () => void
}) {
  const claude = assistant === 'claude'
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reply, setReply] = useState('')
  const [undo, setUndo] = useState<(() => void) | null>(null)

  async function run() {
    setBusy(true)
    onBusy(true)
    setError('')
    setReply('')
    setUndo(null)
    try {
      await beforeRun()
      const r = await api<{ reply: string; blocks: Block[] }>(`/api/edit/${token}/ai`, 'POST', {
        instruction: text, block: scope, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      const back = onResult(r.blocks)
      setUndo(() => back)
      setReply(r.reply || 'Готово.')
      setText('')
    } catch (e) {
      setError(message(e))
    }
    setBusy(false)
    onBusy(false)
  }

  return (
    <form className="ai" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) run() }}>
      <label className="field"><span>Что изменить?</span>
        <textarea rows={3} maxLength={4000} value={text} disabled={busy} onChange={(e) => setText(e.target.value)}
          placeholder={type === 'stories' ? 'На слайде с июлем мы на Байкале, обыграй это' : 'Расскажите о вас двоих и о том, что хотите получить'} />
      </label>
      <div className="row">
        <button className="btn" disabled={busy || !text.trim()}>{busy ? `${claude ? 'Claude' : 'Нейросеть'} работает…` : `Попросить ${claude ? 'Claude' : 'нейросеть'}`}</button>
        {!busy && (IDEAS[type] ?? []).map((idea) => <button key={idea} type="button" className="small-btn" onClick={() => setText(idea)}>{idea.replace(/: $/, '')}</button>)}
      </div>
      {busy && <p role="status">{claude ? 'Обычно это занимает до пары минут.' : 'Бесплатные модели отвечают не сразу, иногда несколько минут.'} Не закрывайте страницу.</p>}
      {reply && <p className="ai-reply" role="status">{reply}
        {undo && <button type="button" className="small-btn" onClick={() => { undo(); setUndo(null); setReply('Правка отменена.') }}>Вернуть как было</button>}
      </p>}
      {error && <p className="error" role="alert">{error}</p>}
      <small>{scope ? 'Тексты и фото этого блока' : 'Тексты, ответы и фото этой страницы'} {claude
        ? 'уйдут в Anthropic. Запрос оплачивается с вашего ключа.'
        : 'уйдут в OpenRouter и компании, которая запускает бесплатную модель. Она может хранить их и использовать для обучения.'}</small>
    </form>
  )
}
