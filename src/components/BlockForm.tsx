'use client'
import { useId, useState } from 'react'
import { message, upload } from '@/lib/client.ts'
import { byDate } from '@/lib/photos.ts'
import { LIMITS } from '@/lib/surprise.ts'
import { monthName, monthOf } from '@/lib/year.ts'
import type { Block, PrizeKind } from '@/lib/types.ts'
import { StoriesForm } from './StoriesForm'

export function Field({ label, value, onChange, area, max = 300, type = 'text', hint, placeholder }: {
  label: string; value: string; onChange: (v: string) => void
  area?: boolean; max?: number; type?: string; hint?: string; placeholder?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {area
        ? <textarea rows={4} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        : <input type={type} maxLength={type === 'text' ? max : undefined} value={value} placeholder={placeholder}
            autoComplete="off" onChange={(e) => onChange(e.target.value)} />}
      {hint && <small>{hint}</small>}
    </label>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
function toLocal(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export function DateField({ label, value, onChange, hint }: {
  label: string; value: string; onChange: (iso: string) => void; hint?: string
}) {
  return (
    <Field label={label} type="datetime-local" value={toLocal(value)} hint={hint} onChange={(v) => {
      const d = new Date(v)
      onChange(v && !Number.isNaN(d.getTime()) ? d.toISOString() : '')
    }} />
  )
}

const ACCEPT = {
  image: 'image/*',
  audio: '.mp3,.m4a,.ogg,.wav,audio/*',
  video: '.mp4,.webm,.mov,video/*',
}
const NAMES = { image: 'фото', audio: 'аудио', video: 'видео' }

export function FileField({ token, kind, value, onChange, label, max = 1 }: {
  token: string; kind: 'image' | 'audio' | 'video'; value: string; label?: string
  /** Сколько файлов можно выбрать за раз; onChange вызывается для каждого */
  max?: number; onChange: (file: string, date: Date | null) => void
}) {
  const id = useId()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="file">
      {value && kind === 'image' && <img src={`/files/${value}`} alt="" />}
      {value && kind !== 'image' && <span>Файл загружен</span>}
      <input id={id} type="file" accept={ACCEPT[kind]} multiple={max > 1} disabled={busy !== ''} onChange={async (e) => {
        const input = e.target
        const chosen = [...(input.files ?? [])]
        input.value = ''
        if (!chosen.length) return
        setBusy('Загружаем…')
        setError('')
        const problems: string[] = []
        if (chosen.length > max) problems.push(`Взяли первые ${max} из ${chosen.length}: больше сюда не помещается.`)
        const files = chosen.slice(0, max)
        for (const [i, { file, date }] of (max > 1 ? await byDate(files) : files.map((file) => ({ file, date: null }))).entries()) {
          if (files.length > 1) setBusy(`Загружаем ${i + 1} из ${files.length}`)
          try {
            onChange(await upload(token, kind, file), date)
          } catch (err) {
            problems.push(files.length > 1 ? `${file.name}: ${message(err)}` : message(err))
          }
        }
        setError(problems.join(' '))
        setBusy('')
      }} />
      <label htmlFor={id} className="small-btn">{busy || (label ?? `${value ? 'Заменить' : 'Загрузить'} ${NAMES[kind]}`)}</label>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function ListField({ label, add, values, max, onChange, render }: {
  label: string; add: string; values: string[]; max: number; onChange: (v: string[]) => void
  render: (value: string, set: (v: string) => void, label: string) => React.ReactNode
}) {
  return (
    <div className="list">
      {values.map((v, i) => (
        <div className="list-row" key={i}>
          {render(v, (next) => onChange(values.map((x, k) => (k === i ? next : x))), `${label} ${i + 1}`)}
          <button type="button" className="small-btn" aria-label={`Убрать: ${label} ${i + 1}`}
            onClick={() => onChange(values.filter((_, k) => k !== i))}>Убрать</button>
        </div>
      ))}
      {values.length < max && <button type="button" className="small-btn" onClick={() => onChange([...values, ''])}>{add}</button>}
    </div>
  )
}

/**
 * onChange принимает функцию: загрузка файла длится долго,
 * и её результат нельзя накладывать на устаревшую копию блока.
 */
export function BlockForm({ block: b, token, onChange }: {
  block: Block; token: string; onChange: (update: (b: Block) => Block) => void
}) {
  const set = (fields: object) => onChange((cur) => ({ ...cur, ...fields }) as Block)
  switch (b.type) {
    case 'text':
      return <>
        <Field label="Заголовок" value={b.heading} max={120} onChange={(heading) => set({ heading })} />
        <Field label="Текст" area value={b.text} max={5000} onChange={(text) => set({ text })} />
      </>
    case 'photo':
      return <>
        <FileField token={token} kind="image" value={b.file} onChange={(file) => set({ file })} />
        <Field label="Подпись" value={b.caption} onChange={(caption) => set({ caption })} />
      </>
    case 'story': {
      const setItem = (i: number, fields: object) => onChange((cur) =>
        cur.type === 'story' ? { ...cur, items: cur.items.map((x, k) => (k === i ? { ...x, ...fields } : x)) } : cur)
      return <>
        <Field label="Заголовок" value={b.heading} max={120} onChange={(heading) => set({ heading })} />
        {b.items.map((item, i) => (
          <div className="story-item" key={i}>
            <FileField token={token} kind="image" value={item.file} onChange={(file) => setItem(i, { file })} />
            <Field label="Дата" value={item.date} max={40} placeholder="Лето 2024" onChange={(date) => setItem(i, { date })} />
            <Field label="Подпись" value={item.caption} onChange={(caption) => setItem(i, { caption })} />
            <button type="button" className="small-btn" onClick={() => set({ items: b.items.filter((_, k) => k !== i) })}>Убрать фото</button>
          </div>
        ))}
        {b.items.length < LIMITS.storyItems && (
          <FileField token={token} kind="image" value="" label="Добавить фото, можно сразу несколько"
            max={LIMITS.storyItems - b.items.filter((i) => i.file).length}
            onChange={(file, date) => onChange((cur) => cur.type !== 'story' ? cur : {
              ...cur,
              items: [
                ...cur.items.filter((i) => i.file || i.caption || i.date),
                { file, caption: '', date: date ? monthName(monthOf(date)) : '' },
              ].slice(0, LIMITS.storyItems),
            })} />
        )}
      </>
    }
    case 'stories':
      return <StoriesForm block={b} token={token} onChange={onChange} />
    case 'music':
      return <>
        <FileField token={token} kind="audio" value={b.file} onChange={(file) => set({ file })} />
        <Field label="Название" value={b.title} max={120} onChange={(title) => set({ title })} />
      </>
    case 'quiz':
      return <>
        <Field label="Вопрос или загадка" area value={b.question} max={500} onChange={(question) => set({ question })} />
        <Field label="Правильный ответ" value={b.answer} hint="Если подходят несколько, разделите их точкой с запятой. Регистр не важен."
          onChange={(answer) => set({ answer })} />
        <Field label="Подсказка после ошибки" value={b.hint} onChange={(hint) => set({ hint })} />
        <ListField label="Вариант" add="Добавить вариант ответа" values={b.options} max={LIMITS.options} onChange={(options) => set({ options })}
          render={(v, onV, label) => <Field label={label} value={v} max={120} onChange={onV} />} />
      </>
    case 'puzzle':
      return <>
        <FileField token={token} kind="image" value={b.file} onChange={(file) => set({ file })} />
        <Field label="Задание" value={b.text} onChange={(text) => set({ text })} />
        <label className="field"><span>Сложность</span>
          <select value={b.size} onChange={(e) => set({ size: Number(e.target.value) })}>
            <option value={2}>4 детали</option><option value={3}>9 деталей</option><option value={4}>16 деталей</option>
          </select>
        </label>
      </>
    case 'prize':
      return <>
        <label className="field"><span>Что это</span>
          <select value={b.kind} onChange={(e) => set({ kind: e.target.value as PrizeKind })}>
            <option value="coupon">Купон на желание</option><option value="certificate">Сертификат</option>
            <option value="video">Видеопослание</option><option value="hint">Подсказка, где подарок</option>
          </select>
        </label>
        <Field label="Название" value={b.title} max={120} onChange={(title) => set({ title })} />
        <Field label="Описание" area value={b.text} max={2000} onChange={(text) => set({ text })} />
        {b.kind === 'video' && <FileField token={token} kind="video" value={b.file} onChange={(file) => set({ file })} />}
      </>
    case 'invite':
      return <>
        <Field label="Заголовок" value={b.heading} max={120} onChange={(heading) => set({ heading })} />
        <Field label="Текст" area value={b.text} max={1000} onChange={(text) => set({ text })} />
        <ListField label="Дата и время" add="Добавить дату" values={b.times} max={LIMITS.invites} onChange={(times) => set({ times })}
          render={(v, onV, label) => <DateField label={label} value={v} onChange={onV} />} />
        <ListField label="Место" add="Добавить место" values={b.places} max={LIMITS.invites} onChange={(places) => set({ places })}
          render={(v, onV, label) => <Field label={label} value={v} max={160} onChange={onV} />} />
      </>
  }
}
