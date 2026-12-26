import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="center" data-theme="cherry">
      <h1>Здесь ничего нет</h1>
      <p>Ссылка неполная, или сюрприз ещё не опубликован. Попросите отправить её ещё раз.</p>
      <Link className="btn" href="/">На главную</Link>
    </main>
  )
}
