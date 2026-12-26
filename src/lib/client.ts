/** Запрос к своему API; ошибка содержит текст, который можно показать человеку */
export async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    })
  } catch {
    throw new Error('Нет связи с сервером. Проверьте интернет')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Не получилось. Попробуйте ещё раз')
  return data as T
}

export const message = (e: unknown) => (e instanceof Error ? e.message : 'Не получилось. Попробуйте ещё раз')

/** Уменьшает фото перед отправкой. Заодно из файла пропадают координаты съёмки */
async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
    if (blob) return blob
  } catch {
  } finally {
    URL.revokeObjectURL(url)
  }
  throw new Error('Не удалось прочитать фото. Подойдут JPG, PNG или WebP')
}

export async function upload(token: string, kind: 'image' | 'audio' | 'video', file: File): Promise<string> {
  const body = kind === 'image' ? await shrinkPhoto(file) : file
  let res: Response
  try {
    res = await fetch(`/api/edit/${token}/files?kind=${kind}`, { method: 'POST', body })
  } catch {
    throw new Error('Загрузка прервалась. Попробуйте ещё раз')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Файл не загрузился')
  return data.file
}

// Аккаунтов нет, поэтому ссылки на свои сюрпризы хранятся в браузере автора
export type Mine = { token: string; name: string }
const KEY = 'romantik.mine'

export function loadMine(): Mine[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
export function rememberMine(token: string, name: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([{ token, name }, ...loadMine().filter((m) => m.token !== token)].slice(0, 50)))
  } catch {}
}
export function forgetMine(token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(loadMine().filter((m) => m.token !== token)))
  } catch {}
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
