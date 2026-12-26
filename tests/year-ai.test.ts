import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as acc from '../src/lib/accounts.ts'
import { applyResult, prepare } from '../src/lib/ai.ts'
import { complete, onlyJson, pickModels } from '../src/lib/openrouter.ts'
import * as store from '../src/lib/store.ts'
import { cleanSurprise } from '../src/lib/surprise.ts'
import { fromTemplate } from '../src/lib/templates.ts'
import type { StoriesBlock } from '../src/lib/types.ts'
import { handle } from '../src/lib/bot.ts'
import { eventText } from '../src/lib/telegram.ts'
import { dateFromName, evenMonths, monthOf, periods, spread, yearSlides } from '../src/lib/year.ts'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'romantik-'))
const file = (n: number, ext = 'jpg') => `${n.toString(16).padStart(32, '0')}.${ext}`

test('дата из имени файла', () => {
  const day = (n: string) => dateFromName(n, new Date(2026, 0, 1))?.toDateString()
  assert.equal(day('IMG-20240512-WA0001.jpg'), new Date(2024, 4, 12).toDateString())
  assert.equal(day('photo_2024-05-12_18-30.jpg'), new Date(2024, 4, 12).toDateString())
  for (const bad of ['DSC_0042.jpg', '20240231.jpg', '1720240512999.jpg', 'IMG_20270101.jpg']) assert.equal(day(bad), undefined, bad)
})

test('период с наибольшим числом фото идёт первым', () => {
  const m = (y: number, k: number) => y * 12 + k
  assert.equal(monthOf(new Date(2025, 0, 31, 23, 59)), m(2025, 0))
  const p = periods([m(2024, 11), m(2025, 0), m(2025, 5), m(2025, 5)])
  assert.deepEqual([p[0].start, p[0].count], [m(2024, 6), 4])
  assert.equal(p.find((x) => x.label === '2025 год')?.count, 3)
  assert.deepEqual(periods([]), [])
})

test('12 слайдов: пустые месяцы остаются, последний поздравляет', () => {
  assert.deepEqual(spread([1, 2, 3, 4, 5, 6, 7], 4), [1, 3, 5, 7])
  const slides = yearSlides(2025 * 12, [[file(1)]], 'birthday')
  assert.equal(slides.length, 12)
  assert.equal(slides[0].label, 'Январь 2025')
  assert.match(slides[1].text, /не нашлось/)
  assert.equal(slides[11].title, 'С днём рождения!')
  const clean = cleanSurprise({ blocks: [{ id: 'x', type: 'stories', heading: '', slides }] })
  assert.deepEqual((clean.blocks[0] as StoriesBlock).slides, slides)
})

test('Claude: короткие имена файлов, новые id, чужие файлы отброшены', () => {
  const data = cleanSurprise({ blocks: [
    { id: 't', type: 'text', heading: 'A', text: '' },
    { id: 'st', type: 'stories', heading: '', slides: [{ id: 's1', files: [file(1), file(2)], title: 'x' }] },
  ] })
  const { json, names, schema } = prepare(data, 'st')
  assert.ok(json.includes('photo2') && !json.includes(file(1)) && !json.includes('"t"'))
  assert.ok(!JSON.stringify(schema).includes('anyOf'))
  const slide = { label: '', title: 'y', text: '', layout: 'cover', color: 'sun' }
  const answer = JSON.stringify({ reply: 'ок', blocks: [{ id: 'st', type: 'stories', heading: 'H', slides: [
    { ...slide, id: 's1', files: ['photo2', 'photo9'] }, { ...slide, id: 's1', files: [] }, { ...slide, id: '', files: ['photo1'] },
  ] }] })
  const { blocks, reply } = applyResult(data, 'st', names, answer)
  const st = blocks[1] as StoriesBlock
  assert.equal(reply, 'ок')
  assert.deepEqual(blocks[0], data.blocks[0])
  assert.deepEqual(st.slides.map((x) => x.files), [[file(2)], [], [file(1)]])
  assert.equal(st.slides[0].id, 's1')
  assert.equal(new Set(st.slides.map((x) => x.id)).size, 3)
  assert.throws(() => applyResult(data, 'st', names, answer.slice(0, 50)), /неполный/)
  assert.throws(() => applyResult(data, '', names, '{"reply":"","blocks":[]}'), /пустую/)
})

test('аккаунт: вход, привязка сюрпризов, ключ зашифрован', () => {
  const token = store.createSurprise(fromTemplate('blank'))
  const me = acc.userBySession(acc.register(' Me@Example.com ', 'password1'))!
  assert.equal(me.email, 'me@example.com')
  assert.throws(() => acc.register('me@example.com', 'password2'), /уже/)
  assert.throws(() => acc.login('me@example.com', 'wrong-pass'), /не подошли/)
  acc.claim(me.id, [token, 'чужой'])
  const other = acc.userBySession(acc.register('b@example.com', 'password1'))!
  acc.claim(other.id, [token])
  assert.deepEqual(acc.listSurprises(me.id).map((x) => x.token), [token])
  assert.equal(acc.listSurprises(other.id).length, 0)

  assert.throws(() => acc.getApiKey(me.id), /ключ/)
  acc.setApiKey(me.id, 'sk-ant-secret-value-1234')
  assert.equal(acc.getApiKey(me.id), 'sk-ant-secret-value-1234')
  store.db().exec('PRAGMA wal_checkpoint(TRUNCATE)')
  assert.ok(!readFileSync(join(process.env.DATA_DIR!, 'romantik.db')).includes('sk-ant-secret'))

  const session = acc.login('me@example.com', 'password1')
  acc.resetPassword('me@example.com', 'password3')
  assert.equal(acc.userBySession(session), null)
  for (let i = 0; i < 8; i++) assert.throws(() => acc.login('me@example.com', 'nope'), /не подошли/)
  assert.throws(() => acc.login('me@example.com', 'password3'), /много попыток/)
})

test('фото без дат раскладываются поровну и по порядку', () => {
  const m = evenMonths(Array.from({ length: 24 }, (_, i) => ({ id: i, time: 100 - i })), 1000)
  assert.equal(m.get(23), 1000)
  assert.equal(m.get(0), 1011)
  assert.equal(new Set(m.values()).size, 12)
  assert.deepEqual([...evenMonths([{ id: 5, time: 1 }], 1000)], [[5, 1000]])
})

test('Telegram: одноразовый код, тексты, отключение', async () => {
  const token = store.createSurprise({ ...fromTemplate('blank'), recipient: 'Аня' })
  assert.equal(store.telegramStatus(token), 'none')
  process.env.TELEGRAM_BOT_TOKEN = 'test'
  const code = store.telegramCode(token, 'Europe/Moscow')
  assert.match(code, /^[\w-]{1,64}$/)
  assert.match(handle('7', '/start wrong'), /устарела/)
  assert.match(handle('7', `/start ${code}`), /Готово.*Аня/)
  assert.match(handle('8', `/start ${code}`), /устарела/)
  assert.equal(store.telegramStatus(token), 'on')
  assert.match(handle('7', '/stop'), /отключены/)
  assert.equal(store.telegramStatus(token), 'off')
  delete process.env.TELEGRAM_BOT_TOKEN
  const accepted = JSON.stringify({ accepted: true, place: 'Кафе', time: '2027-02-14T16:00:00.000Z' })
  assert.match(eventText('accepted', accepted, 'Аня', 'Europe/Moscow'), /14 февраля.*19:00\nКафе/)
  assert.match(eventText('accepted', accepted, '', 'Нет/Такой'), /16:00 UTC/)
})

test('OpenRouter: только бесплатные модели, переход к следующей, понятные ошибки', async () => {
  const model = (id: string, input = ['text', 'image']) => ({
    id, architecture: { input_modalities: input, output_modalities: ['text'] }, supported_parameters: ['response_format'],
  })
  const list = [model('paid/vision'), model('x/text:free', ['text']), model('x/other:free'), model('google/gemma-4-31b-it:free')]
  assert.deepEqual(pickModels(list).map((m) => m.id), ['google/gemma-4-31b-it:free', 'x/other:free'])
  assert.equal(onlyJson('Вот:\n```json\n{"a":{}}\n```'), '{"a":{}}')

  const real = globalThis.fetch
  const sent: { model: string; messages: { content: unknown[] }[] }[] = []
  const run = async (...answers: [number, object][]) => {
    sent.length = 0
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/models')) return Response.json({ data: list })
      sent.push(JSON.parse(String(init?.body)))
      const [status, body] = answers.shift()!
      return Response.json(body, { status })
    }) as typeof fetch
    const photos = Array.from({ length: 20 }, (_, i) => ({ alias: `photo${i + 1}`, load: async () => Buffer.from('x') }))
    return complete('k', { system: '', schema: {}, photos, text: (n) => `фото: ${n}` }, JSON.parse, new AbortController().signal)
  }
  const ok: [number, object] = [200, { choices: [{ finish_reason: 'stop', message: { content: '{"a":1}' } }] }]
  const bad = (code: number, message = ''): [number, object] => [code, { error: { code, message } }]
  try {
    assert.deepEqual(await run(bad(400), ok), { a: 1 })
    // 20 фото с подписями и текст, затем 10
    assert.deepEqual(sent.map((b) => b.messages[1].content.length), [41, 21])
    assert.deepEqual(await run([200, { error: { code: 502, message: 'x' } }], ok), { a: 1 })
    await assert.rejects(run(bad(429, 'Rate limit exceeded: free-models-per-day')), /на сегодня/)
    assert.equal(sent.length, 1)
    await assert.rejects(run(bad(429), bad(429)), /перегружены/)
    await assert.rejects(run(bad(404), bad(404)), /settings\/privacy/)
    await assert.rejects(run(bad(401)), /не подошёл/)
  } finally {
    globalThis.fetch = real
  }
  assert.equal(acc.providerOf(`sk-or-v1-${'a'.repeat(64)}`), 'openrouter')
  assert.equal(acc.providerOf('AIza-что-то'), null)
})
