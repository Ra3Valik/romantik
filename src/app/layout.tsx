import '@fontsource/yeseva-one'
import '@fontsource-variable/onest'
import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Романтик: сюрприз по личной ссылке',
  description: 'Соберите страницу с фото, заданиями и призом и отправьте её любимому человеку',
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
