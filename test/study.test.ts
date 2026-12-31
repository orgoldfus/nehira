import { expect, test, onTestFinished, vi } from 'bun:test'
import {
  mapTopics,
  explain,
  validateLesson,
  validateMap,
} from '../server/analysis.ts'
import { hebrew, locationOf, opening, pages } from '../src/study.ts'
import { tractates } from '../src/tractates.ts'

test('Bavli references handle partial and missing dapim', () => {
  expect(tractates.length).toBe(37)
  expect(pages('Berakhot').at(-1)).toBe('Berakhot.64a')
  expect(pages('Tamid')[0]).toBe('Tamid.25b')
  expect(pages('Nazir').includes('Nazir.33b')).toBe(false)
  expect(hebrew(16)).toBe('ט״ז')
  expect(locationOf('Bava_Metzia.115b').caption).toBe('בבא מציעא קט״ו ע״ב')
  expect(pages('Other')).toStrictEqual([])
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
    expect(() =>
      validateMap({ topics: [topic, { ...topic, start, end: 4 }] }, 4),
    ).toThrow()
  expect(() => validateMap({ topics: [topic] }, 3)).toThrow()
  expect(() => validateLesson(result, topic)).toThrow()
  const valid = { ...topic, end: 3 }
  expect(validateLesson(result, valid)).toStrictEqual(result)
  for (const fields of [
    { summary: ' ' },
    { expanded: undefined },
    { expanded: [] },
    { expanded: [...result.expanded, { heading: 'עוד', body: ' ' }] },
    { expanded: [...result.expanded, { heading: '', body: 'פרט' }] },
  ])
    expect(() => validateLesson({ ...result, ...fields }, valid)).toThrow()
})
test('the list gives only a brief opening, without vowel points', () => {
  expect(opening('גְּמָ׳  שאלה')).toBe('גמ׳ שאלה')
  expect(opening('מאימתי קורין את שמע בערבין? משעה שהכהנים נכנסים')).toBe(
    'מאימתי קורין את שמע בערבין?',
  )
  expect(opening('א ב ג ד ה ו ז ח ט')).toBe('א ב ג ד ה ו ז…')
})
test('Responses SDK maps the page and analyses only the chosen numbered segments', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'local-test')
  vi.stubEnv('OPENAI_MODEL', undefined)
  onTestFinished(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  const lines = ['משנה', 'קושיה', 'תירוץ']
  const topics = [
    { start: 1, end: 1, title: 'דין המשנה' },
    { start: 2, end: 3, title: 'סדר המשנה' },
  ]
  const { rows, ...prose } = result
  const answers = [{ topics }, prose, { rows }, prose, { rows }]
  const calls: string[] = []
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    expect(data.model).toBe('gpt-6.3-astra')
    expect(data.reasoning?.effort).toBe('medium')
    expect(data.store).toBe(false)
    expect(data.text.format.strict).toBe(true)
    if (calls.length === 0) {
      expect(data.instructions).toMatch(/שאלת היסוד/)
      expect(data.instructions).toMatch(/בירור עצמאי/)
      expect(data.instructions).toMatch(/עמוד שלם יכול להיות סוגיה אחת/)
      expect(data.instructions).toMatch(/גבול עמוד אינו גבול סוגיה/)
    } else if (calls.length % 2 === 0) {
      expect(data.text.format.schema.required).toStrictEqual(['rows'])
      expect(data.instructions).toMatch(/אך ורק על קטעי הגמרא/)
    } else {
      expect(data.text.format.schema.required).toStrictEqual([
        'summary',
        'expanded',
      ])
      expect(data.instructions).toMatch(/40 עד 70/)
      expect(data.instructions).toMatch(/150 עד 350/)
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
  })
  const map = await mapTopics('Berakhot.3b', lines)
  expect(map).toStrictEqual(topics)
  expect(await explain('Berakhot.3b', lines, map[1])).toStrictEqual(result)
  expect(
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
  ).toStrictEqual(result)
  expect(calls).toStrictEqual([
    'Berakhot.3b\n1. משנה\n2. קושיה\n3. תירוץ',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
    'רקע קודם בלבד (מחוץ לסוגיה)\nרקע קודם\n\nהסוגיה הנבחרת\nBerakhot.3b\n2. קושיה\n3. תירוץ\n\nפירוש עזר — רש״י (Berakhot.3b)\nעל קטע 2 — פירוש ראשון\n\nפירוש עזר — ביאור שטיינזלץ (Berakhot.3b)\nעל קטע 3 — פירוש שני',
    'Berakhot.3b\n2. קושיה\n3. תירוץ',
  ])
})

test('every tractate has its own WebP illustration', async () => {
  const seen = new Set<string>()
  for (const [book] of tractates) {
    const data = await Bun.file(
      import.meta.dir + '/../public/tractates/' + book + '.webp',
    ).bytes()
    expect(new TextDecoder().decode(data.subarray(8, 12)), book).toBe('WEBP')
    seen.add(Bun.CryptoHasher.hash('sha256', data, 'hex'))
  }
  expect(seen.size).toBe(tractates.length)
})
