import type { Block, BlockType, Slide, Surprise, Theme } from './types.ts'

export const newId = () => Math.random().toString(36).slice(2, 12)

export const emptySlide = (): Slide => ({ id: newId(), files: [], label: '', title: '', text: '', layout: 'bottom', color: 'cherry' })

export function emptyBlock(type: BlockType): Block {
  const id = newId()
  switch (type) {
    case 'text': return { id, type, heading: '', text: '' }
    case 'photo': return { id, type, file: '', caption: '' }
    case 'story': return { id, type, heading: 'Наша история', items: [{ file: '', caption: '', date: '' }] }
    case 'stories': return { id, type, heading: 'Наш год', slides: [] }
    case 'music': return { id, type, file: '', title: '' }
    case 'quiz': return { id, type, question: '', options: [], answer: '', hint: '' }
    case 'puzzle': return { id, type, file: '', size: 3, text: 'Собери нашу фотографию' }
    case 'prize': return { id, type, kind: 'coupon', title: '', text: '', file: '' }
    case 'invite': return { id, type, heading: 'Пойдём на свидание?', text: '', places: [''], times: [''] }
  }
}

function block<T extends BlockType>(type: T, fields: Partial<Extract<Block, { type: T }>> = {}): Block {
  return { ...emptyBlock(type), ...fields } as Block
}

export type TemplateId = 'year' | 'quest' | 'story' | 'date' | 'blank'

export const TEMPLATES: { id: TemplateId; name: string; about: string; theme: Theme; blocks: () => Block[] }[] = [
  {
    id: 'year', name: 'Год в 12 сторис', theme: 'night',
    about: 'Загрузите фото за год, а мы разложим их по месяцам и придумаем подписи',
    blocks: () => [block('music'), block('stories')],
  },
  {
    id: 'quest', name: 'Квест с призом', theme: 'cherry',
    about: 'Вопросы о вас двоих, пазл из общего фото и приз в конце',
    blocks: () => [
      block('text', { heading: 'Проверим, что ты помнишь', text: 'Впереди несколько заданий о нас. В конце тебя ждёт приз.' }),
      block('quiz', { question: 'В каком городе мы познакомились?' }),
      block('puzzle'),
      block('prize', { title: 'Купон на одно желание', text: 'Действует в любой день. Срока годности нет.' }),
    ],
  },
  {
    id: 'story', name: 'Наша история', theme: 'meadow',
    about: 'Фотографии с датами и подписями под вашу песню',
    blocks: () => [
      block('text', { heading: 'Как всё было', text: 'Я собираю наши моменты, чтобы ничего не потерялось.' }),
      block('music'),
      block('story'),
      block('text', { text: 'Продолжение следует.' }),
    ],
  },
  {
    id: 'date', name: 'Приглашение на свидание', theme: 'night',
    about: 'Место и время на выбор, ответ одной кнопкой',
    blocks: () => [
      block('text', { heading: 'У меня есть идея', text: 'Освободи один вечер, остальное я беру на себя.' }),
      block('invite'),
    ],
  },
  { id: 'blank', name: 'С чистого листа', theme: 'cherry', about: 'Пустая страница, блоки выбираете сами', blocks: () => [] },
]

export function fromTemplate(id: unknown): Surprise {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[TEMPLATES.length - 1]
  return { recipient: '', author: '', theme: t.theme, blocks: t.blocks(), openAt: '', lock: { kind: 'none', question: '' } }
}
