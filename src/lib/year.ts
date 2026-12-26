// Раскладывает фото по месяцам и собирает 12 слайдов
import { newId } from './templates.ts'
import type { Slide, SlideColor } from './types.ts'

/** Месяц одним числом: год * 12 + номер месяца с нуля */
export const monthOf = (d: Date) => d.getFullYear() * 12 + d.getMonth()
const NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
export const monthName = (m: number) => `${NAMES[m % 12]} ${Math.floor(m / 12)}`

/** Мессенджеры стирают метаданные, но часто оставляют дату в имени: IMG-20240512-WA0001, photo_2024-05-12_18-30 */
export function dateFromName(name: string, now = new Date()): Date | null {
  const m = /(?<!\d)(20\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)/.exec(name)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)
  return d.getMonth() === Number(m[2]) - 1 && d <= now ? d : null
}

export type Period = { start: number; label: string; count: number }

/** Календарные годы и последние 12 месяцев; первым идёт тот период, где фото больше */
export function periods(months: number[]): Period[] {
  if (!months.length) return []
  const starts = new Set(months.map((m) => Math.floor(m / 12) * 12))
  starts.add(Math.max(...months) - 11)
  return [...starts].map((start) => ({
    start,
    label: start % 12 === 0 ? `${start / 12} год` : `${monthName(start)} – ${monthName(start + 11)}`,
    count: months.filter((m) => m >= start && m < start + 12).length,
  })).sort((a, b) => b.count - a.count || b.start - a.start)
}

/** Берёт n элементов равномерно, чтобы в кадр попал весь месяц, а не один вечер */
export function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items
  return Array.from({ length: n }, (_, i) => items[Math.round((i * (items.length - 1)) / (n - 1))])
}

/** Раскладывает фото без дат по порядку на 12 месяцев: с начала периода или за последний год */
export function evenMonths(items: { id: number; time: number }[], start = monthOf(new Date()) - 11): Map<number, number> {
  const sorted = [...items].sort((a, b) => a.time - b.time || a.id - b.id)
  return new Map(sorted.map((p, i) => [p.id, start + Math.floor((i * 12) / sorted.length)]))
}

export const OCCASIONS = {
  anniversary: ['Годовщина', 'С годовщиной!', 'Двенадцать месяцев, и в каждом мне повезло с тобой. Идём на следующий круг?'],
  birthday: ['День рождения', 'С днём рождения!', 'Год был хорош, потому что в нём ты. Пусть следующий будет ещё лучше.'],
  valentine: ['14 февраля', 'С Днём святого Валентина!', 'Двенадцать месяцев доказательств, а вывод один: я тебя люблю.'],
  newyear: ['Новый год', 'С Новым годом!', 'Этот год был наш. Следующий тоже забираем.'],
  just: ['Просто так', 'Просто так', 'Повода нет. Захотелось сказать, что год с тобой был отличным.'],
} as const
export type Occasion = keyof typeof OCCASIONS

const TEXTS: [string, string][] = [
  ['Холодно? Не с тобой', 'Месяц, когда можно обниматься часами и говорить, что это ради тепла.'],
  ['Самый короткий месяц', 'Дней меньше обычного, а поводов тебе улыбнуться столько же.'],
  ['Весна опаздывала', 'Зато рядом с тобой потеплело сразу.'],
  ['Без шуток', 'Первое апреля прошло, а я всё ещё серьёзно: ты лучше всех.'],
  ['Гулять до ночи', 'Официальная причина: хорошая погода. Настоящая: ты.'],
  ['Лето открыто', 'Первый пункт в списке дел на лето: ты. Второй тоже.'],
  ['Жара', 'Синоптики валят всё на солнце. Мы-то знаем, из-за кого.'],
  ['Лето, не уходи', 'Арбуз кончается, август тоже. Хорошо, что ты остаёшься.'],
  ['Снова за парты', 'Любимый предмет не изменился: это по-прежнему ты.'],
  ['Сезон пледов', 'Плед один, нас двое. Задача решается отлично.'],
  ['Самый серый месяц', 'Говорят, в ноябре мало света. Они просто тебя не видели.'],
  ['Подарки не нужны', 'Главный и так рядом.'],
]
const SEASONS: SlideColor[] = ['night', 'night', 'meadow', 'meadow', 'meadow', 'sun', 'sun', 'sun', 'plum', 'plum', 'plum', 'night']

/** files: имена загруженных фото по номеру месяца в периоде, от 0 до 11 */
export function yearSlides(start: number, files: string[][], occasion: Occasion): Slide[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = start + i
    const photos = files[i] ?? []
    const last = i === 11
    const [title, text] = last ? OCCASIONS[occasion].slice(1) : TEXTS[month % 12]
    return {
      id: newId(), files: photos, label: monthName(month), title,
      text: photos.length || last ? text : 'Фото за этот месяц не нашлось. Наверное, нам было не до телефона.',
      layout: photos.length === 1 && i % 3 === 2 ? 'cover' : i % 2 ? 'top' : 'bottom',
      color: last ? 'cherry' : SEASONS[month % 12],
    }
  })
}
