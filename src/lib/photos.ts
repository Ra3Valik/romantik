// Работа с выбранными файлами в браузере
import { dateFromName } from './year.ts'

export async function readDate(file: File): Promise<Date | null> {
  try {
    const { default: exifr } = await import('exifr')
    const tags = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate'])
    const d = tags?.DateTimeOriginal ?? tags?.CreateDate
    if (d instanceof Date && d.getFullYear() > 1990 && d.getTime() < Date.now() + 86400_000) return d
  } catch {}
  return dateFromName(file.name)
}

/** Выполняет задачи по несколько штук сразу */
export async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(Array.from({ length: size }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item)
  }))
}

/** По дате съёмки; фото без даты идут в конце в том порядке, в котором их выбрали */
export async function byDate(files: File[]): Promise<{ file: File; date: Date | null }[]> {
  const all = files.map((file) => ({ file, date: null as Date | null }))
  await pool(all, 6, async (x) => { x.date = await readDate(x.file) })
  return all.sort((a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity) || 0)
}
