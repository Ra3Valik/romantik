'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { message, upload } from '@/lib/client.ts'
import { pool, readDate } from '@/lib/photos.ts'
import { LIMITS } from '@/lib/surprise.ts'
import type { Slide } from '@/lib/types.ts'
import { OCCASIONS, type Occasion, evenMonths, monthName, monthOf, periods, spread, yearSlides } from '@/lib/year.ts'

type Photo = { id: number; file: File; url: string; month: number | null; time: number }
const UNDATED_SHOWN = 60

export function YearImport({ token, replacing, onDone, onCancel }: {
  token: string; replacing: boolean; onDone: (slides: Slide[]) => void; onCancel: () => void
}) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [start, setStart] = useState<number | null>(null)
  /** Ручной выбор по месяцам; пока его нет, фото подбираются сами */
  const [manual, setManual] = useState<Record<number, number[]>>({})
  const [opened, setOpened] = useState<number | null>(null)
  const [occasion, setOccasion] = useState<Occasion>('anniversary')
  const [marked, setMarked] = useState<number[]>([])
  const [bulkMonth, setBulkMonth] = useState('')
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const urls = useRef<string[]>([])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; urls.current.forEach((u) => URL.revokeObjectURL(u)) }
  }, [])

  const options = useMemo(() => periods(photos.flatMap((p) => (p.month === null ? [] : [p.month]))), [photos])
  const from = options.find((o) => o.start === start)?.start ?? options[0]?.start
  const undated = photos.filter((p) => p.month === null)
  const inMonth = (m: number) => photos.filter((p) => p.month === m).sort((a, b) => a.time - b.time)
  const chosen = (m: number) => {
    const all = inMonth(m)
    const ids = manual[m]
    return ids ? all.filter((p) => ids.includes(p.id)) : spread(all, LIMITS.slideFiles)
  }

  function assign(months: Map<number, number>) {
    setPhotos((all) => all.map((p) => (months.has(p.id) ? { ...p, month: months.get(p.id)! } : p)))
    setMarked([])
  }

  async function add(files: File[]) {
    if (!files.length || busy) return
    setBusy('Читаем даты…')
    setError('')
    const found: Photo[] = []
    let done = 0
    await pool(files, 6, async (file) => {
      const date = await readDate(file)
      const url = URL.createObjectURL(file)
      urls.current.push(url)
      found.push({ id: urls.current.length, file, url, month: date && monthOf(date), time: date?.getTime() ?? 0 })
      if (++done % 10 === 0 && alive.current) setBusy(`Читаем даты: ${done} из ${files.length}`)
    })
    if (!alive.current) return
    setPhotos((old) => {
      const known = new Set(old.map((p) => `${p.file.name}|${p.file.size}|${p.file.lastModified}`))
      return [...old, ...found.filter((p) => !known.has(`${p.file.name}|${p.file.size}|${p.file.lastModified}`))]
    })
    setBusy('')
  }

  async function build() {
    if (from === undefined) return
    if (replacing && !confirm('Новые 12 слайдов заменят те, что есть сейчас. Продолжить?')) return
    setError('')
    const jobs = Array.from({ length: 12 }, (_, i) => chosen(from + i).map((photo, k) => ({ i, k, photo }))).flat()
    const names: string[][] = Array.from({ length: 12 }, () => [])
    const failed: string[] = []
    let reason = ''
    let done = 0
    setBusy(`Загружаем фото: 0 из ${jobs.length}`)
    await pool(jobs, 3, async ({ i, k, photo }) => {
      if (!alive.current) return
      try {
        names[i][k] = await upload(token, 'image', photo.file)
      } catch (e) {
        failed.push(photo.file.name)
        reason = message(e)
      }
      if (alive.current) setBusy(`Загружаем фото: ${++done} из ${jobs.length}`)
    })
    if (!alive.current) return
    setBusy('')
    if (failed.length === jobs.length) return setError(`Фото не загрузились. ${reason}`)
    if (failed.length && !confirm(`Не загрузились: ${failed.join(', ')}. ${reason}\n\nСобрать сторис без них?`)) return
    onDone(yearSlides(from, names.map((n) => n.filter(Boolean)), occasion))
  }

  return (
    <div className="year">
      <p>Выберите сразу все фото за год. Мы возьмём дату съёмки из файлов и разложим их по месяцам, до четырёх на слайд. На сайт попадут только выбранные.</p>
      <div className={over ? 'drop is-over' : 'drop'}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          add([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name)))
        }}>
        <div className="file">
          <input id="year-files" type="file" accept="image/*" multiple disabled={busy !== ''} onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            add(files)
          }} />
          <label htmlFor="year-files" className={photos.length ? 'small-btn' : 'btn'}>{photos.length ? 'Добавить ещё фото' : 'Выбрать фото'}</label>
          <button type="button" className="small-btn" onClick={onCancel}>Отмена</button>
        </div>
        <p>{photos.length
          ? `Добавлено фото: ${photos.length}.`
          : 'Или перетащите сюда все фото разом. В окне выбора можно отметить всё сочетанием Ctrl+A, а на телефоне долгим нажатием на первое фото. Если выбирается только по одному, просто добавляйте их по очереди: они накапливаются.'}</p>
      </div>
      {undated.length > 0 && (
        <div className="undated">
          <h3>Без даты съёмки: {undated.length}</h3>
          <p>Обычно дату стирают мессенджеры. Разложите такие фото одной кнопкой или отметьте несколько и укажите месяц.</p>
          <div className="row">
            <button type="button" className="small-btn" onClick={() => assign(evenMonths(undated.map((p) => ({ id: p.id, time: p.file.lastModified })), from))}>Разложить поровну по 12 месяцам</button>
            <button type="button" className="small-btn" onClick={() => assign(new Map(undated.map((p) => [p.id, monthOf(new Date(p.file.lastModified))])))}>Взять дату файла</button>
          </div>
          <div className="picks">
            {undated.slice(0, UNDATED_SHOWN).map((p) => (
              <button type="button" key={p.id} aria-pressed={marked.includes(p.id)} aria-label={p.file.name}
                onClick={() => setMarked((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id]))}>
                <img src={p.url} alt="" loading="lazy" /></button>
            ))}
          </div>
          {undated.length > UNDATED_SHOWN && <small>Показаны первые {UNDATED_SHOWN}. Остальные появятся, когда разберёте эти.</small>}
          <div className="row">
            <button type="button" className="small-btn" onClick={() => setMarked(marked.length ? [] : undated.map((p) => p.id))}>{marked.length ? 'Снять отметки' : 'Отметить все'}</button>
            <select aria-label="Месяц для отмеченных" value={bulkMonth} onChange={(e) => setBulkMonth(e.target.value)}>
              <option value="">Месяц…</option>
              {Array.from({ length: 36 }, (_, i) => monthOf(new Date()) - i).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
            <button type="button" className="small-btn" disabled={!marked.length || !bulkMonth}
              onClick={() => assign(new Map(marked.map((id) => [id, Number(bulkMonth)])))}>Назначить месяц: {marked.length} фото</button>
          </div>
        </div>
      )}
      {from !== undefined && <>
        <div className="pair">
          <label className="field"><span>Период</span>
            <select value={from} onChange={(e) => setStart(Number(e.target.value))}>
              {options.map((o) => <option key={o.start} value={o.start}>{o.label}, фото: {o.count}</option>)}
            </select>
          </label>
          <label className="field"><span>Повод</span>
            <select value={occasion} onChange={(e) => setOccasion(e.target.value as Occasion)}>
              {Object.entries(OCCASIONS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
            </select>
          </label>
        </div>
        <ul className="months">
          {Array.from({ length: 12 }, (_, i) => from + i).map((m) => {
            const all = inMonth(m)
            const picked = chosen(m)
            const isOpen = opened === m
            return (
              <li key={m}>
                <b>{monthName(m)}</b>
                <span>{all.length ? `выбрано ${picked.length} из ${all.length}` : 'нет фото, будет слайд с текстом'}</span>
                {all.length > 0 && <button type="button" className="small-btn" aria-expanded={isOpen} onClick={() => setOpened(isOpen ? null : m)}>{isOpen ? 'Готово' : 'Выбрать'}</button>}
                <div className="picks">
                  {(isOpen ? all : picked).map((p) => {
                    const on = picked.includes(p)
                    return isOpen
                      ? <button type="button" key={p.id} aria-pressed={on} aria-label={p.file.name} disabled={!on && picked.length >= LIMITS.slideFiles}
                          onClick={() => setManual((old) => ({ ...old, [m]: on ? picked.filter((x) => x !== p).map((x) => x.id) : [...picked, p].map((x) => x.id) }))}>
                          <img src={p.url} alt="" loading="lazy" /></button>
                      : <img key={p.id} src={p.url} alt="" loading="lazy" />
                  })}
                </div>
              </li>
            )
          })}
        </ul>
        <button type="button" className="btn" disabled={busy !== ''} onClick={build}>Собрать 12 сторис</button>
      </>}
      {busy && <p role="status">{busy}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
