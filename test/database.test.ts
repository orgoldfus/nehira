import assert from 'node:assert/strict'
import { test } from 'node:test'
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
const never = async (): Promise<never> =>
  assert.fail('Unexpected external request')

test('a fresh database has no preloaded lessons or mappings', async (t) => {
  const db = openDatabase(':memory:')
  t.after(db.close)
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
    assert.deepEqual(page.topics, [])
    assert.equal(page.incomplete, true)
    assert.equal(await library.readLesson(ref, 1), undefined)
  }
})

test('a cross-page map and one shared lesson survive reopens with no external service', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nehira-'))
  const path = join(dir, 'library.sqlite')
  let db = openDatabase(path)
  t.after(() => {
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
  assert.deepEqual(page, other)
  assert.equal(page.incomplete, false)
  assert.equal(maps, 1)
  assert.equal(reads, 3)
  assert.equal(db.lesson('Shabbat.7b:4'), undefined)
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
      assert.equal(aids?.length, 6)
      assert.equal(range.start, 1)
      assert.equal(range.end, 7)
      assert.equal(lines[0], 'Shabbat.7b.4')
      assert.equal(context?.[0], 'Shabbat.6b.1')
      assert.equal(context?.at(-1), 'Shabbat.7b.3')
      lessons++
      assert.equal(lines.length, 7)
      return result
    },
  })
  assert.deepEqual(await library.readPage('Shabbat.8a'), page)
  const [a, b, c] = await Promise.all([
    library.readLesson('Shabbat.8a', 1),
    library.readLesson('Shabbat.7b', 4),
    library.readLesson('Shabbat.8b', 1),
  ])
  assert.equal(lessons, 1)
  assert.equal(a?.summary, result.summary)
  assert.deepEqual(a?.expanded, result.expanded)
  assert.deepEqual(a, b)
  assert.deepEqual(b, c)
  assert.equal(a?.sources.length, 3)
  assert.deepEqual(await library.readLesson('Shabbat.8b', 1), a)
  assert.equal(lessons, 1)
  db.close()
  db = openDatabase(path)
  library = createLibrary(db, {
    canGenerate: false,
    fetchSource: never,
    mapTopics: never,
    explain: never,
  })
  assert.deepEqual(await library.readPage('Shabbat.8a'), page)
  assert.deepEqual(await library.readLesson('Shabbat.7b', 4), a)
  assert.equal((await library.readPage('Shabbat.8b')).incomplete, true)
})

test('a partial neighbouring page only generates its missing range', async (t) => {
  const db = openDatabase(':memory:')
  t.after(db.close)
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
      assert.equal(lines[0], 'Shabbat.8a.3')
      return [
        { start: 1, end: 2, title: 'עוד' },
        { start: 3, end: 6, title: 'אחר' },
      ]
    },
  })
  const page = await library.readPage('Shabbat.8a')
  assert.equal(page.incomplete, false)
  assert.deepEqual(
    page.topics.map((t) => t.title),
    ['המשך', 'עוד'],
  )
})

test('failed reads, incomplete maps and invalid explanations can be retried', async (t) => {
  const db = openDatabase(':memory:')
  t.after(db.close)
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
  await assert.rejects(library.readPage('Shabbat.8a'), /offline/)
  assert.equal(db.source('Shabbat.8a'), undefined)
  fail = false
  const partial = await library.readPage('Shabbat.8a')
  assert.ok(partial.warning)
  assert.equal(db.topics('Shabbat.8a').length, 0)
  assert.equal((await library.readPage('Shabbat.8a')).incomplete, false)
  await assert.rejects(library.readLesson('Shabbat.8a', 1))
  assert.equal(db.lesson('Shabbat.8a:1'), undefined)
  assert.equal(
    (await library.readLesson('Shabbat.8a', 1))?.summary,
    result.summary,
  )
})

test('the entire batch rolls back if a page link cannot be written', (t) => {
  const db = openDatabase(':memory:')
  t.after(db.close)
  const part = { ref: 'Shabbat.8a', start: 1, end: 2 }
  const bad = { ...part, start: 3, end: 4 }
  assert.throws(() =>
    db.saveTopics([
      { title: 'A', parts: [part] },
      { title: 'B', parts: [bad, bad] },
    ]),
  )
  assert.deepEqual(db.topics(part.ref), [])
})

test('legacy lessons keep their diagram and refresh prose only after a commentary arrives', async (t) => {
  const db = openDatabase(':memory:')
  t.after(db.close)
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
      assert.deepEqual(rows, result.rows)
      return { ...result, summary: 'פירושים ' + aids?.length }
    },
  })
  const read = () => library.readLesson(ref, 1)
  assert.equal((await read())?.summary, result.summary)
  assert.deepEqual(db.lesson(key), result)
  assert.equal((await read())?.summary, 'פירושים 1')
  assert.deepEqual(
    (await read())?.aids?.map((a) => a.name),
    ['ביאור שטיינזלץ'],
  )
  assert.equal(calls, 2)
  offline = false
  const updated = await read()
  assert.equal(updated?.summary, 'פירושים 2')
  assert.deepEqual(updated?.rows, result.rows)
  assert.deepEqual(
    updated?.sources.map((s) => s.ref),
    [ref],
  )
  assert.deepEqual(await read(), updated)
  assert.equal(calls, 3)
  assert.equal(db.lesson(key)?.retryAids, false)
})
