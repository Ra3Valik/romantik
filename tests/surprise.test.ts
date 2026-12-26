import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as store from '../src/lib/store.ts'
import { cleanSurprise, inviteIcs, isCorrect } from '../src/lib/surprise.ts'
import { fromTemplate } from '../src/lib/templates.ts'
import type { Surprise } from '../src/lib/types.ts'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'romantik-'))

const quest = (extra: Partial<Surprise> = {}): Surprise => ({
  ...fromTemplate('blank'),
  recipient: 'Аня',
  blocks: [
    { id: 't', type: 'text', heading: '', text: 'Привет' },
    { id: 'q1', type: 'quiz', question: 'Где?', options: [], answer: 'Пётр; Питер', hint: 'На Неве' },
    { id: 'q2', type: 'quiz', question: 'Когда?', options: ['Май', 'Июнь'], answer: 'май', hint: '' },
    { id: 'p', type: 'prize', kind: 'hint', title: 'Приз', text: 'СЕКРЕТ-В-ШКАФУ', file: '' },
  ],
  ...extra,
})

function publish(data: Surprise, secret?: string) {
  const token = store.createSurprise(fromTemplate('blank'))
  return { token, slug: store.saveSurprise(token, { data, secret, published: true }, 'author').slug }
}
const fails = (status: number) => (e: unknown) => e instanceof store.UserError && e.status === status

test('ответ сравнивается без регистра, знаков и ё', () => {
  assert.ok(isCorrect('Пётр; Питер', ' петр! '))
  assert.ok(isCorrect('Пётр; Питер', 'ПИТЕР'))
  assert.ok(!isCorrect('Пётр;', ''))
  assert.ok(!isCorrect('Пётр', 'Павел'))
})

test('квест открывается по шагам и не выдаёт ответы и приз', () => {
  const { slug, token } = publish(quest())
  const first = JSON.stringify(store.getState(slug, 'v'))
  for (const leak of ['СЕКРЕТ', 'Питер', 'Неве', 'Когда']) assert.ok(!first.includes(leak), leak)
  assert.throws(() => store.solve(slug, 'v', 'q2', 'май'), fails(404))
  assert.throws(() => store.solve(slug, 'v', 'q1', 'Москва'), /На Неве/)
  store.solve(slug, 'v', 'q1', 'питер')
  assert.ok(JSON.stringify(store.solve(slug, 'v', 'q2', 'Май')).includes('СЕКРЕТ'))
  assert.ok(!JSON.stringify(store.getState(slug, 'other')).includes('СЕКРЕТ'))
  assert.deepEqual(store.listEvents(token).map((e) => e.kind), ['opened', 'finished', 'solved', 'solved', 'opened'])
})

test('до срока содержимое закрыто', () => {
  const { slug } = publish(quest({ openAt: new Date(Date.now() + 60_000).toISOString() }))
  assert.equal(store.getState(slug, 'v').status, 'timer')
  assert.throws(() => store.solve(slug, 'v', 'q1', 'питер'), fails(403))
})

test('пароль: доступ, ограничение попыток, смена пароля', () => {
  const data = quest({ lock: { kind: 'password', question: '' } })
  const { slug, token } = publish(data, 'роза')
  assert.equal(store.getState(slug, 'v').status, 'locked')
  assert.throws(() => store.solve(slug, 'v', 'q1', 'питер'), fails(403))
  assert.equal(store.unlock(slug, 'v', 'роза').status, 'open')
  store.saveSurprise(token, { data, secret: 'роза' }, 'author')
  assert.equal(store.getState(slug, 'v').status, 'open')
  store.saveSurprise(token, { data, secret: 'тюльпан' }, 'author')
  assert.equal(store.getState(slug, 'v').status, 'locked')
  for (let i = 0; i < 10; i++) assert.throws(() => store.unlock(slug, 'v', 'нет'), fails(403))
  assert.throws(() => store.unlock(slug, 'v', 'тюльпан'), fails(429))
})

test('неготовый сюрприз не публикуется, черновик не виден', () => {
  const token = store.createSurprise(fromTemplate('quest'))
  const { data, slug } = store.loadForAuthor(token)
  assert.throws(() => store.saveSurprise(token, { data, published: true }, 'a'), /нельзя опубликовать/)
  assert.throws(() => store.getState(slug, 'v'), fails(404))
})

test('приглашение принимает только предложенные варианты', () => {
  const time = '2027-02-14T16:00:00.000Z'
  const { slug, token } = publish(quest({
    blocks: [{ id: 'i', type: 'invite', heading: 'Ужин', text: '', places: ['Кафе', ''], times: [time, ''] }],
  }))
  store.getState(slug, 'v')
  assert.throws(() => store.respond(slug, 'v', 'i', { accepted: true, place: 'Бар', time }), /место/)
  assert.throws(() => store.respond(slug, 'v', 'i', { accepted: true, place: 'Кафе', time: '' }), /дату/)
  store.respond(slug, 'v', 'i', { accepted: true, place: 'Кафе', time })
  assert.equal(store.getInvite(slug, 'v', 'i').response.place, 'Кафе')
  assert.equal(store.listEvents(token)[0].kind, 'accepted')
  store.getState(slug, 'author')
  assert.equal(store.listEvents(token).length, 2) // заход автора не записан
})

test('файлы: тип по содержимому, удаление вместе с сюрпризом', () => {
  const token = store.createSurprise(fromTemplate('blank'))
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)])
  assert.throws(() => store.saveFile(token, Buffer.from('<script>'), 'image'), /формат/)
  assert.throws(() => store.saveFile(token, jpg, 'audio'), /формат/)
  const name = store.saveFile(token, jpg, 'image')
  assert.ok(store.fileExists(name))
  store.deleteSurprise(token)
  assert.ok(!store.fileExists(name))
})

test('очистка отбрасывает чужие пути и неизвестные блоки', () => {
  const s = cleanSurprise({ blocks: [{ id: 'a', type: 'photo', file: '../../x.jpg' }, { id: 'b', type: 'html' }, null] })
  assert.deepEqual(s.blocks, [{ id: 'a', type: 'photo', file: '', caption: '' }])
})

test('календарь: экранирование и длина строк', () => {
  const ics = inviteIcs('u', 'Ужин; ' + 'очень '.repeat(20), { accepted: true, place: 'Кафе, зал 2', time: '2027-02-14T16:00:00.000Z' })
  assert.match(ics, /DTSTART:20270214T160000Z/)
  assert.match(ics, /LOCATION:Кафе\\, зал 2/)
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
})
