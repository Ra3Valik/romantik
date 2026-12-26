export type TextBlock = { id: string; type: 'text'; heading: string; text: string }
export type PhotoBlock = { id: string; type: 'photo'; file: string; caption: string }
export type StoryItem = { file: string; caption: string; date: string }
export type StoryBlock = { id: string; type: 'story'; heading: string; items: StoryItem[] }
export type MusicBlock = { id: string; type: 'music'; file: string; title: string }
export type QuizBlock = {
  id: string
  type: 'quiz'
  question: string
  /** Если вариантов нет, получатель вводит ответ сам */
  options: string[]
  /** Несколько верных ответов разделяются точкой с запятой */
  answer: string
  hint: string
}
export type PuzzleBlock = { id: string; type: 'puzzle'; file: string; size: number; text: string }
export type PrizeKind = 'coupon' | 'certificate' | 'video' | 'hint'
export type PrizeBlock = { id: string; type: 'prize'; kind: PrizeKind; title: string; text: string; file: string }
export type InviteBlock = { id: string; type: 'invite'; heading: string; text: string; places: string[]; times: string[] }

export const SLIDE_LAYOUTS = ['bottom', 'top', 'cover'] as const
export const SLIDE_COLORS = ['cherry', 'night', 'meadow', 'sun', 'plum'] as const
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number]
export type SlideColor = (typeof SLIDE_COLORS)[number]
export type Slide = {
  id: string
  files: string[]
  label: string
  title: string
  text: string
  /** Где текст: под фото, над фото или поверх фото на весь экран */
  layout: SlideLayout
  color: SlideColor
}
export type StoriesBlock = { id: string; type: 'stories'; heading: string; slides: Slide[] }

export type Block =
  | TextBlock | PhotoBlock | StoryBlock | StoriesBlock | MusicBlock | QuizBlock | PuzzleBlock | PrizeBlock | InviteBlock
export type BlockType = Block['type']

/** То, что видит получатель: без правильного ответа и подсказки */
export type PublicBlock = Exclude<Block, QuizBlock> | Omit<QuizBlock, 'answer' | 'hint'>

export type Theme = 'cherry' | 'night' | 'meadow'
export type LockKind = 'none' | 'password' | 'question'

export type Surprise = {
  recipient: string
  author: string
  theme: Theme
  blocks: Block[]
  /** ISO-дата или пустая строка */
  openAt: string
  lock: { kind: LockKind; question: string }
}

export type InviteResponse = { accepted: boolean; place: string; time: string }

export type PublicState =
  | { status: 'timer'; theme: Theme; recipient: string; openAt: string; now: string }
  | { status: 'locked'; theme: Theme; recipient: string; kind: LockKind; question: string }
  | {
      status: 'open'
      theme: Theme
      recipient: string
      author: string
      blocks: PublicBlock[]
      solved: string[]
      responses: Record<string, InviteResponse>
      tasksTotal: number
      /** Есть ли продолжение за нерешённым заданием */
      hasMore: boolean
    }

export type EventKind = 'opened' | 'solved' | 'finished' | 'accepted' | 'declined'
export type SurpriseEvent = { id: number; kind: EventKind; detail: string; at: string }

/** Чей ключ подключил автор: от него зависит, кто выполняет просьбы в редакторе */
export type Assistant = 'claude' | 'openrouter'
