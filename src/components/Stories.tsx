'use client'
import { useEffect, useRef, useState } from 'react'
import type { Slide, StoriesBlock } from '@/lib/types.ts'

export function SlideView({ slide: s }: { slide: Slide }) {
  const hasText = s.label || s.title || s.text
  return (
    <div className={`slide ${s.files.length ? s.layout : 'plain'}`} data-color={s.color}>
      {s.files.length > 0 && (
        <div className={`slide-photos n${s.files.length}`}>
          {s.files.map((f, i) => <img key={i} src={`/files/${f}`} alt="" draggable={false} />)}
        </div>
      )}
      {hasText && (
        <div className="slide-text">
          {s.label && <span>{s.label}</span>}
          {s.title && <h3>{s.title}</h3>}
          {s.text && <p>{s.text}</p>}
        </div>
      )}
    </div>
  )
}

export function StoriesCard({ block: b }: { block: StoriesBlock }) {
  const [open, setOpen] = useState(false)
  if (!b.slides.length) return <div className="empty">Здесь будут сторис</div>
  return (
    <section className="b-stories">
      {b.heading && <h2>{b.heading}</h2>}
      <button className="stories-cover" onClick={() => setOpen(true)}>
        <SlideView slide={b.slides[0]} />
        <span className="btn">Смотреть</span>
      </button>
      {open && <Viewer slides={b.slides} title={b.heading || 'Сторис'} onClose={() => setOpen(false)} />}
    </section>
  )
}

function Viewer({ slides, title, onClose }: { slides: Slide[]; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const pressedAt = useRef(0)
  useEffect(() => { dialog.current?.showModal() }, [])

  const slide = slides[Math.min(index, slides.length - 1)]
  const next = slides[index + 1]
  const go = (by: number) => {
    if (index + by >= slides.length) onClose()
    else setIndex(Math.max(0, index + by))
  }
  // Долгое нажатие ставит на паузу и не должно листать
  const tap = (by: number) => { if (performance.now() - pressedAt.current < 350) go(by) }
  const seconds = Math.max(5, (slide.title.length + slide.text.length) / 14 + 2)

  return (
    <dialog ref={dialog} className="viewer" aria-label={title} onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}>
      <div className="viewer-frame">
        <SlideView slide={slide} />
        <div className="viewer-bars" aria-hidden="true">
          {slides.map((s, i) => (
            <i key={s.id}>
              {i < index && <b />}
              {i === index && <b key={index} className="run" onAnimationEnd={() => go(1)}
                style={{ animationDuration: `${seconds}s`, animationPlayState: paused || held ? 'paused' : 'running' }} />}
            </i>
          ))}
        </div>
        <div className="viewer-zones"
          onPointerDown={() => { pressedAt.current = performance.now(); setHeld(true) }}
          onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)} onPointerLeave={() => setHeld(false)}
          onContextMenu={(e) => e.preventDefault()}>
          <button aria-label="Назад" onClick={(e) => (e.detail ? tap(-1) : go(-1))} />
          <button aria-label="Дальше" onClick={(e) => (e.detail ? tap(1) : go(1))} />
        </div>
        <div className="viewer-tools">
          <span className="sr" role="status">{index + 1} из {slides.length}</span>
          <button onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Продолжить' : 'Пауза'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? 'M7 4v16l13-8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'} /></svg>
          </button>
          <button onClick={onClose} aria-label="Закрыть">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 3 7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z" /></svg>
          </button>
        </div>
        {next?.files.map((f) => <link key={f} rel="preload" as="image" href={`/files/${f}`} />)}
      </div>
    </dialog>
  )
}
