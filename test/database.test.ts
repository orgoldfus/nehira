import { expect, test, onTestFinished } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/database.ts'
import { createLibrary } from '../server/library.ts'
import type { Lesson } from '../src/study.ts'

const result: Lesson = {
  summary: 'סיכום',
  expanded: ['רקע', 'השאלה', 'המסקנה'].map((heading) => ({
    heading,
    body: 'ביאור',
  })),
  rows: [[{ source: 1, label: 'שאלה', title: 'כותרת', detail: 'ביאור' }]],
}
async function fetchSource(ref: string) {
  return {
    ref,
    text: [1, 2, 3, 4].map((n) => ref + '.' + n),
    edition: 'test',
    license: 'test',
  }
}
const never = async (): Promise<never> => {
  throw Error('Unexpected external request')
}

test('a fresh database has no preloaded lessons or mappings', async () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  const library = createLibrary(db, {
    canGenerate: false,
    fetchSource,
    mapTopics: never,
    explain: never,
  })
  for (const ref of [
    'Berakhot.2a',
    'Berakhot.2b',
    'Shabbat.2a',
    'Bava_Metzia.2a',
  ]) {
    const page = await library.readPage(ref)
    expect(page.topics).toStrictEqual([])
    expect(page.incomplete).toBe(true)
    expect(await library.readLesson(ref, 1)).toBe(undefined)
  }
})

test('a cross-page map and one shared lesson survive reopens with no external service', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nehira-'))
  const path = join(dir, 'library.sqlite')
  let db = openDatabase(path)
  onTestFinished(() => {
    db.close()
    rmSync(dir, { recursive: true })
  })
  let maps = 0,
    lessons = 0,
    reads = 0
  let library = createLibrary(db, {
    canGenerate: true,
    fetchSource: async (ref) => {
      reads++
      return fetchSource(ref)
    },
    mapTopics: async () => {
      maps++
      return [
        { start: 1, end: 3, title: 'לפני' },
        { start: 4, end: 10, title: 'משותפת' },
        { start: 11, end: 12, title: 'אחרי' },
      ]
    },
    explain: never,
  })
  const [page, other] = await Promise.all([
    library.readPage('Shabbat.8a'),
    library.readPage('Shabbat.8a'),
  ])
  expect(page).toStrictEqual(other)
  expect(page.incomplete).toBe(false)
  expect(maps).toBe(1)
  expect(reads).toBe(3)
  expect(db.lesson('Shabbat.7b:4')).toBe(undefined)
  db.saveSource(await fetchSource('Shabbat.7a'))
  db.saveSource(await fetchSource('Shabbat.6b'))
  for (const amud of ['7b', '8a', '8b']) {
    for (const work of ['Rashi', 'Steinsaltz'])
      db.saveSource(await fetchSource(work + '_on_Shabbat.' + amud))
  }
  db.close()
  db = openDatabase(path)
  library = createLibrary(db, {
    canGenerate: true,
    fetchSource: never,
    mapTopics: never,
    explain: async (_ref, lines, range, context, aids) => {
      expect(aids?.length).toBe(6)
      expect(range.start).toBe(1)
      expect(range.end).toBe(7)
      expect(lines[0]).toBe('Shabbat.7b.4')
      expect(context?.[0]).toBe('Shabbat.6b.1')
      expect(context?.at(-1)).toBe('Shabbat.7b.3')
      lessons++
      expect(lines.length).toBe(7)
      return result
    },
  })
  expect(await library.readPage('Shabbat.8a')).toStrictEqual(page)
  const [a, b, c] = await Promise.all([
    library.readLesson('Shabbat.8a', 1),
    library.readLesson('Shabbat.7b', 4),
    library.readLesson('Shabbat.8b', 1),
  ])
  expect(lessons).toBe(1)
  expect(a?.summary).toBe(result.summary)
  expect(a?.expanded).toStrictEqual(result.expanded)
  expect(a).toStrictEqual(b)
  expect(b).toStrictEqual(c)
  expect(a?.sources.length).toBe(3)
  expect(await library.readLesson('Shabbat.8b', 1)).toStrictEqual(a)
  expect(lessons).toBe(1)
  db.close()
  db = openDatabase(path)
  library = createLibrary(db, {
    canGenerate: false,
    fetchSource: never,
    mapTopics: never,
    explain: never,
  })
  expect(await library.readPage('Shabbat.8a')).toStrictEqual(page)
  expect(await library.readLesson('Shabbat.7b', 4)).toStrictEqual(a)
  expect((await library.readPage('Shabbat.8b')).incomplete).toBe(true)
})

test('a partial neighbouring page only generates its missing range', async () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  db.saveTopics([
    {
      title: 'המשך',
      parts: [
        { ref: 'Shabbat.7b', start: 4, end: 4 },
        { ref: 'Shabbat.8a', start: 1, end: 2 },
      ],
    },
  ])
  const library = createLibrary(db, {
    canGenerate: true,
    fetchSource,
    explain: never,
    mapTopics: async (_, lines) => {
      expect(lines[0]).toBe('Shabbat.8a.3')
      return [
        { start: 1, end: 2, title: 'עוד' },
        { start: 3, end: 6, title: 'אחר' },
      ]
    },
  })
  const page = await library.readPage('Shabbat.8a')
  expect(page.incomplete).toBe(false)
  expect(page.topics.map((t) => t.title)).toStrictEqual(['המשך', 'עוד'])
})

test('failed reads, incomplete maps and invalid explanations can be retried', async () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  let fail = true,
    firstMap = true,
    firstLesson = true
  const library = createLibrary(db, {
    canGenerate: true,
    fetchSource: async (ref) => {
      if (fail) throw Error('offline')
      return fetchSource(ref)
    },
    mapTopics: async () => {
      if (firstMap) {
        firstMap = false
        return [{ start: 1, end: 1, title: 'חלקי' }]
      }
      return [
        { start: 1, end: 4, title: 'A' },
        { start: 5, end: 8, title: 'B' },
        { start: 9, end: 12, title: 'C' },
      ]
    },
    explain: async () => {
      if (firstLesson) {
        firstLesson = false
        return { ...result, expanded: [] }
      }
      return result
    },
  })
  await expect(library.readPage('Shabbat.8a')).rejects.toThrow(/offline/)
  expect(db.source('Shabbat.8a')).toBe(undefined)
  fail = false
  const partial = await library.readPage('Shabbat.8a')
  expect(partial.warning).toBeTruthy()
  expect(db.topics('Shabbat.8a').length).toBe(0)
  expect((await library.readPage('Shabbat.8a')).incomplete).toBe(false)
  await expect(library.readLesson('Shabbat.8a', 1)).rejects.toThrow()
  expect(db.lesson('Shabbat.8a:1')).toBe(undefined)
  expect((await library.readLesson('Shabbat.8a', 1))?.summary).toBe(
    result.summary,
  )
})

test('the entire batch rolls back if a page link cannot be written', () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  const part = { ref: 'Shabbat.8a', start: 1, end: 2 }
  const bad = { ...part, start: 3, end: 4 }
  expect(() =>
    db.saveTopics([
      { title: 'A', parts: [part] },
      { title: 'B', parts: [bad, bad] },
    ]),
  ).toThrow()
  expect(db.topics(part.ref)).toStrictEqual([])
})

test('legacy lessons keep their diagram and refresh prose only after a commentary arrives', async () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  const ref = 'Berakhot.2a'
  const key = ref + ':1'
  db.saveSource(await fetchSource(ref))
  db.saveTopics([{ title: 'שאלה', parts: [{ ref, start: 1, end: 2 }] }])
  db.saveLesson(key, result)
  let offline = true
  let calls = 0
  const library = createLibrary(db, {
    canGenerate: true,
    mapTopics: never,
    fetchSource: async (name) => {
      if (offline && name.startsWith('Rashi_')) throw Error('timeout')
      return fetchSource(name)
    },
    explain: async (_, _lines, _range, _context, aids, rows) => {
      calls++
      if (calls === 1) throw Error('temporary failure')
      expect(rows).toStrictEqual(result.rows)
      return { ...result, summary: 'פירושים ' + aids?.length }
    },
  })
  const read = () => library.readLesson(ref, 1)
  const preview = () => library.readLesson(ref, 1, true)
  expect(await preview()).toMatchObject({
    incomplete: true,
    summary: result.summary,
  })
  expect(calls).toBe(0)
  expect((await read())?.summary).toBe(result.summary)
  expect(db.lesson(key)).toStrictEqual(result)
  expect((await read())?.summary).toBe('פירושים 1')
  expect((await read())?.aids?.map((a) => a.name)).toStrictEqual([
    'ביאור שטיינזלץ',
  ])
  expect(calls).toBe(2)
  offline = false
  expect(await preview()).toMatchObject({
    incomplete: true,
    summary: 'פירושים 1',
  })
  expect(calls).toBe(2)
  const updated = await read()
  expect(updated?.summary).toBe('פירושים 2')
  expect(updated?.rows).toStrictEqual(result.rows)
  expect(updated?.sources.map((s) => s.ref)).toStrictEqual([ref])
  expect(await read()).toStrictEqual(updated)
  expect(await preview()).toStrictEqual(updated)
  expect(calls).toBe(3)
  expect(db.lesson(key)?.retryAids).toBe(false)
})

test('background reading never maps or generates, even when a key is available', async () => {
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  const ref = 'Berakhot.2a'
  let calls = 0
  const generate = async (): Promise<never> => {
    calls++
    throw Error('unexpected generation')
  }
  const library = createLibrary(db, {
    canGenerate: true,
    fetchSource,
    mapTopics: generate,
    explain: generate,
  })
  expect((await library.readPage(ref, true)).incomplete).toBe(true)
  expect(await library.readLesson(ref, 1, true)).toBeUndefined()
  db.saveTopics([{ title: 'סוגיה', parts: [{ ref, start: 1, end: 4 }] }])
  expect(await library.readLesson(ref, 1, true)).toBeUndefined()
  db.saveLesson(ref + ':1', result)
  expect((await library.readLesson(ref, 1, true))?.summary).toBe(result.summary)
  expect(calls).toBe(0)
})
