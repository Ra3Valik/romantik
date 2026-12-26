'use client'
import { useState } from 'react'
import { LIMITS } from '@/lib/surprise.ts'
import { emptySlide, newId } from '@/lib/templates.ts'
import type { Block, Slide, SlideColor, SlideLayout, StoriesBlock } from '@/lib/types.ts'
import { Field, FileField } from './BlockForm'
import { SlideView } from './Stories'
import { YearImport } from './YearImport'

const LAYOUTS: Record<SlideLayout, string> = { bottom: 'Текст под фото', top: 'Текст над фото', cover: 'Фото на весь экран' }
const COLORS: Record<SlideColor, string> = { cherry: 'Вишня', night: 'Ночь', meadow: 'Луг', sun: 'Солнце', plum: 'Слива' }

export function StoriesForm({ block: b, token, onChange }: {
  block: StoriesBlock; token: string; onChange: (update: (b: Block) => Block) => void
}) {
  const [selected, setSelected] = useState('')
  const [dragged, setDragged] = useState('')
  const [importing, setImporting] = useState(false)
  const index = Math.max(0, b.slides.findIndex((s) => s.id === selected))
  const slide = b.slides[index] as Slide | undefined
  const full = b.slides.length >= LIMITS.slides

  const setSlides = (f: (s: Slide[]) => Slide[]) =>
    onChange((cur) => (cur.type === 'stories' ? { ...cur, slides: f(cur.slides) } : cur))
  const setSlide = (id: string, f: (s: Slide) => Partial<Slide>) =>
    setSlides((all) => all.map((s) => (s.id === id ? { ...s, ...f(s) } : s)))
  const moveTo = (id: string, to: number) => setSlides((all) => {
    const item = all.find((s) => s.id === id)
    if (!item || to < 0 || to >= all.length) return all
    const rest = all.filter((s) => s.id !== id)
    return [...rest.slice(0, to), item, ...rest.slice(to)]
  })
  const insert = (item: Slide) => {
    setSlides((all) => [...all.slice(0, index + 1), item, ...all.slice(index + 1)])
    setSelected(item.id)
  }

  if (importing) {
    return <YearImport token={token} replacing={b.slides.length > 0} onCancel={() => setImporting(false)}
      onDone={(slides) => { setSlides(() => slides); setSelected(slides[0].id); setImporting(false) }} />
  }
  return <>
    <Field label="Заголовок" value={b.heading} max={120} onChange={(heading) => onChange((cur) => ({ ...cur, heading }) as Block)} />
    <div className="row">
      <button type="button" className={b.slides.length ? 'small-btn' : 'btn'} onClick={() => setImporting(true)}>Собрать из фото за год</button>
      <button type="button" className="small-btn" disabled={full} onClick={() => insert(emptySlide())}>Добавить слайд</button>
    </div>
    {slide && <>
      <ol className="strip" aria-label="Слайды">
        {b.slides.map((s, i) => (
          <li key={s.id} draggable className={dragged === s.id ? 'dragged' : undefined}
            onDragStart={(e) => { setDragged(s.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) }}
            onDragEnd={() => setDragged('')}
            onDragOver={(e) => { if (dragged) e.preventDefault() }}
            onDrop={(e) => { e.preventDefault(); if (dragged) moveTo(dragged, i) }}>
            <button type="button" aria-label={`Слайд ${i + 1}: ${s.label || s.title || 'пустой'}`} aria-current={s.id === slide.id}
              onClick={() => setSelected(s.id)}><SlideView slide={s} /></button>
          </li>
        ))}
      </ol>
      <div className="slide-form">
        <div className="row">
          <h3>Слайд {index + 1} из {b.slides.length}</h3>
          <button type="button" className="small-btn" disabled={index === 0} aria-label="Сдвинуть слайд влево" onClick={() => moveTo(slide.id, index - 1)}>←</button>
          <button type="button" className="small-btn" disabled={index === b.slides.length - 1} aria-label="Сдвинуть слайд вправо" onClick={() => moveTo(slide.id, index + 1)}>→</button>
          <button type="button" className="small-btn" disabled={full} onClick={() => insert({ ...slide, id: newId() })}>Копия</button>
          <button type="button" className="small-btn" onClick={() => {
            if (!confirm(`Удалить слайд ${index + 1}?`)) return
            setSelected((b.slides[index + 1] ?? b.slides[index - 1])?.id ?? '')
            setSlides((all) => all.filter((s) => s.id !== slide.id))
          }}>Удалить слайд</button>
        </div>
        <div className="slide-files">
          {slide.files.map((f, i) => (
            <div key={i}>
              <img src={`/files/${f}`} alt="" />
              <button type="button" className="small-btn" aria-label={`Убрать фото ${i + 1}`}
                onClick={() => setSlide(slide.id, (s) => ({ files: s.files.filter((_, k) => k !== i) }))}>Убрать</button>
            </div>
          ))}
          {slide.files.length < LIMITS.slideFiles && (
            <FileField key={slide.id} token={token} kind="image" value="" label="Добавить фото" max={LIMITS.slideFiles - slide.files.length}
              onChange={(f) => setSlide(slide.id, (s) => ({ files: [...s.files, f].slice(0, LIMITS.slideFiles) }))} />
          )}
        </div>
        <Field label="Надпись сверху" value={slide.label} max={40} onChange={(label) => setSlide(slide.id, () => ({ label }))} />
        <Field label="Крупный текст" value={slide.title} max={80} onChange={(title) => setSlide(slide.id, () => ({ title }))} />
        <Field label="Подпись" area value={slide.text} max={400} onChange={(text) => setSlide(slide.id, () => ({ text }))} />
        <div className="pair">
          <label className="field"><span>Расположение</span>
            <select value={slide.layout} disabled={!slide.files.length} onChange={(e) => setSlide(slide.id, () => ({ layout: e.target.value as SlideLayout }))}>
              {Object.entries(LAYOUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>Цвет</span>
            <select value={slide.color} onChange={(e) => setSlide(slide.id, () => ({ color: e.target.value as SlideColor }))}>
              {Object.entries(COLORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      </div>
    </>}
    {full && <small>В одном блоке помещается до {LIMITS.slides} слайдов.</small>}
  </>
}
