import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mapTopics,
  explain,
  validateLesson,
  validateMap,
} from '../server/analysis.ts'
import { hebrew, locationOf, opening, pages } from '../src/study.ts'
import { tractates } from '../src/tractates.ts'

test('Bavli references handle partial and missing dapim', () => {
  assert.equal(tractates.length, 37)
  assert.equal(pages('Berakhot').at(-1), 'Berakhot.64a')
  assert.equal(pages('Tamid')[0], 'Tamid.25b')
  assert.equal(pages('Nazir').includes('Nazir.33b'), false)
  assert.equal(hebrew(16), 'ט״ז')
  assert.equal(locationOf('Bava_Metzia.115b').caption, 'בבא מציעא קט״ו ע״ב')
  assert.deepEqual(pages('Other'), [])
})
const result = {
  summary: 'הסבר',
  expanded: ['רקע', 'בירור', 'סיום'].map((heading) => ({
    heading,
    body: 'תוכן',
  })),
  rows: [[{ source: 3, label: 'תירוץ', title: 'תשובה', detail: 'ביאור' }]],
}

test('rejects gaps, overlaps, missing end, invalid sources and empty summaries', () => {
  const topic = { title: 'שאלה', start: 1, end: 2 }
  for (const start of [2, 4])
    assert.throws(() =>
      validateMap({ topics: [topic, { ...topic, start, end: 4 }] }, 4),
    )
  assert.throws(() => validateMap({ topics: [topic] }, 3))
  assert.throws(() => validateLesson(result, topic))
  const valid = { ...topic, end: 3 }
  assert.deepEqual(validateLesson(result, valid), result)
  for (const fields of [
    { summary: ' ' },
    { expanded: undefined },
    { expanded: [] },
    { expanded: [...result.expanded, { heading: 'עוד', body: ' ' }] },
    { expanded: [...result.expanded, { heading: '', body: 'פרט' }] },
  ])
    assert.throws(() => validateLesson({ ...result, ...fields }, valid))
})
test('the list gives only a brief opening, without vowel points', () => {
  assert.equal(opening('גְּמָ׳  שאלה'), 'גמ׳ שאלה')
  assert.equal(
    opening('מאימתי קורין את שמע בערבין? משעה שהכהנים נכנסים'),
    'מאימתי קורין את שמע בערבין?',
  )
  assert.equal(opening('א ב ג ד ה ו ז ח ט'), 'א ב ג ד ה ו ז…')
})
test('Responses SDK maps the page and analyses only the chosen numbered segments', async (t) => {
  const old = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'local-test'
  t.after(() => {
    if (old) process.env.OPENAI_API_KEY = old
    else delete process.env.OPENAI_API_KEY
  })
  const lines = ['משנה', 'קושיה', 'תירוץ']
  const topics = [
    { start: 1, end: 1, title: 'דין המשנה' },
    { start: 2, end: 3, title: 'סדר המשנה' },
  ]
  const { rows, ...prose } = result
  const answers = [{ topics }, prose, { rows }, prose, { rows }]
  const calls: string[] = []
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: unknown, init: RequestInit) => {
      const data = JSON.parse(String(init.body))
      assert.equal(data.reasoning?.effort, 'medium')
      assert.equal(data.store, false)
      assert.equal(data.text.format.strict, true)
      if (calls.length === 0) {
        assert.match(data.instructions, /שאלת היסוד/)
        assert.match(data.instructions, /בירור עצמאי/)
        assert.match(data.instructions, /עמוד שלם יכול להיות סוגיה אחת/)
        assert.match(data.instructions, /גבול עמוד אינו גבול סוגיה/)
      } else if (calls.length % 2 === 0) {
        assert.deepEqual(data.text.format.schema.required, ['rows'])
        assert.match(data.instructions, /אך ורק על קטעי הגמרא/)
      } else {
        assert.deepEqual(data.text.format.schema.required, [
          'summary',
          'expanded',
        ])
        assert.match(data.instructions, /40 עד 70/)
        assert.match(data.instructions, /150 עד 350/)
      }
      calls.push(data.input)
      return Response.json({
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [
              { type: 'output_text', text: JSON.stringify(answers.shift()) },
            ],
          },
        ],
      })
    },
  )
  const map = await mapTopics('Berakhot.3b', lines)
  assert.deepEqual(map, topics)
  assert.deepEqual(await explain('Berakhot.3b', lines, map[1]), result)
  assert.deepEqual(
    await explain(
      'Berakhot.3b',
      lines,
      map[1],
      ['רקע קודם'],
      [
        {
          source: {
            ref: 'Rashi_on_Berakhot.3b',
            name: 'רש״י',
            page: 'Berakhot.3b',
            edition: '',
            license: '',
          },
          notes: ['על קטע 2 — פירוש ראשון'],
        },
        {
          source: {
            ref: 'Steinsaltz_on_Berakhot.3b',
            name: 'ביאור שטיינזלץ',
            page: 'Berakhot.3b',
            edition: '',
            license: '',
          },
          notes: ['על קטע 3 — פירוש שני'],
        },
      ],
    ),
    result,
  )
  assert.deepEqual(calls, [
    'Berakhot.3b\n1. משנה\n2. קושיה\n3. תירוץ',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
    'רקע קודם בלבד (מחוץ לסוגיה)\nרקע קודם\n\nהסוגיה הנבחרת\nBerakhot.3b\n2. קושיה\n3. תירוץ\n\nפירוש עזר — רש״י (Berakhot.3b)\nעל קטע 2 — פירוש ראשון\n\nפירוש עזר — ביאור שטיינזלץ (Berakhot.3b)\nעל קטע 3 — פירוש שני',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
  ])
})

test('every tractate has its own WebP illustration', async () => {
  const { readFile } = await import('node:fs/promises')
  const seen = new Set<string>()
  for (const [book] of tractates) {
    const data = await readFile(
      new URL(`../public/tractates/${book}.webp`, import.meta.url),
    )
    assert.equal(data.toString('ascii', 8, 12), 'WEBP', book)
    seen.add(data.toString('base64'))
  }
  assert.equal(seen.size, tractates.length)
})
