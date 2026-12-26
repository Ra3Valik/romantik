import { Envelope } from '@/components/Envelope'
import { StartPanel } from '@/components/StartPanel'

export default function Home() {
  return (
    <main className="home" data-theme="cherry">
      <section className="hero">
        <div>
          <p className="home-top"><span className="logo">Романтик</span><a href="/account">Аккаунт</a></p>
          <h1>Сюрприз, который открывают по ссылке</h1>
          <p className="lead">
            Сложите в него ваши фото, вопросы о вас двоих и приз. Отправьте ссылку, а мы покажем, когда её открыли.
          </p>
          <a className="btn" href="#templates">Собрать сюрприз</a>
        </div>
        <Envelope name="тебя" />
      </section>
      <StartPanel />
    </main>
  )
}
