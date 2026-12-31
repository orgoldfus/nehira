import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  discover,
  excerpts,
  onPage,
  precedingContext,
} from '../server/sugyot.ts'
import { citation, continuation, topicAt, type Sugya } from '../src/study.ts'

async function read(ref: string) {
  return {
    ref,
    text: [1, 2, 3, 4].map((n) => ref + '.' + n),
    edition: '',
    license: '',
  }
}

test('context ends before the sugya, stops at a mishnah and skips missing amudim', async () => {
  const [first] = await excerpts([{ ref: 'Nazir.34a', start: 3, end: 4 }], read)
  const seen: string[] = []
  const context = await precedingContext(first, async (ref) => {
    seen.push(ref)
    const page = await read(ref)
    if (ref === 'Nazir.33a') page.text[2] = 'מַתְנִי׳ תחילת הדיון'
    return page
  })
  assert.deepEqual(seen, ['Nazir.34a', 'Nazir.33a'])
  assert.deepEqual(context, [
    'מתני׳ תחילת הדיון',
    'Nazir.33a.4',
    'Nazir.34a.1',
    'Nazir.34a.2',
  ])
  assert.deepEqual(
    await precedingContext(first, async (ref) => {
      if (ref !== first.ref) throw Error('offline')
      return read(ref)
    }),
    ['Nazir.34a.1', 'Nazir.34a.2'],
  )
})

test('context is bounded, stays within the tractate and skips a new mishnah', async () => {
  const [first] = await excerpts(
    [{ ref: 'Berakhot.2a', start: 1, end: 4 }],
    read,
  )
  let calls = 0
  const load = async (ref: string) => {
    calls++
    return read(ref)
  }
  assert.deepEqual(await precedingContext(first, load), [])
  const later = { ...first, ref: 'Berakhot.7b' }
  assert.deepEqual(
    await precedingContext({ ...later, text: ['מתני׳ דין'] }, load),
    [],
  )
  assert.equal(calls, 0)
  const background = await precedingContext(later, load)
  assert.equal(calls, 2)
  assert.equal(background[0], 'Berakhot.6b.1')
  assert.equal(background.at(-1), 'Berakhot.7a.4')
  const long = await precedingContext(later, async (ref) => ({
    ...(await read(ref)),
    text: ['א'.repeat(4000), 'ב'.repeat(2000)],
  }))
  assert.deepEqual(long, ['ב'.repeat(2000)])
})

test('only intersecting discussions are returned and both boundaries are restored', async () => {
  const topics = await discover(
    await read('Shabbat.5b'),
    () => [],
    read,
    async (ref, lines) => {
      assert.equal(lines.length, 12)
      assert.equal(lines[0], 'Shabbat.5a.1')
      assert.equal(lines.at(-1), 'Shabbat.6a.4')
      return [
        { start: 1, end: 2, title: 'לפני' },
        { start: 3, end: 5, title: 'המשך' },
        { start: 6, end: 7, title: 'באמצע' },
        { start: 8, end: 11, title: 'אחרון' },
        { start: 12, end: 12, title: 'אחרי' },
      ]
    },
  )
  assert.deepEqual(
    topics.map((t) => t.title),
    ['המשך', 'באמצע', 'אחרון'],
  )
  const local = onPage(topics, 'Shabbat.5b')
  assert.deepEqual(
    local.map((t) => [t.start, t.end]),
    [
      [1, 1],
      [2, 3],
      [4, 4],
    ],
  )
  assert.equal(continuation(local[2], 'Shabbat.5b'), '(מסתיים בעמוד הבא)')
  assert.equal(continuation(local[2], 'Shabbat.6a'), '(המשך מהעמוד הקודם)')
  assert.equal(continuation(local[1], 'Shabbat.5b'), '')
  for (const t of local) {
    for (let i = t.start; i <= t.end; i++) assert.equal(topicAt(local, i), t)
  }
  const sources = await excerpts(local[2].parts, read)
  assert.deepEqual(
    sources.flatMap((p) => p.text),
    ['Shabbat.5b.4', 'Shabbat.6a.1', 'Shabbat.6a.2', 'Shabbat.6a.3'],
  )
  assert.deepEqual(citation(sources, 2), {
    ref: 'Shabbat.6a',
    segment: 1,
    text: 'Shabbat.6a.1',
  })
  assert.throws(() => citation(sources, 5))
  assert.deepEqual(
    await discover(
      await read('Shabbat.5b'),
      (ref) => onPage(topics, ref),
      read,
      async () => assert.fail(),
    ),
    [],
  )
  const additional = await discover(
    await read('Shabbat.6a'),
    (ref) => onPage(topics, ref),
    read,
    async (_, lines) => {
      assert.equal(lines[0], 'Shabbat.6a.4')
      return [
        { start: 1, end: 1, title: 'אחרי' },
        { start: 2, end: 5, title: 'עוד' },
      ]
    },
  )
  assert.deepEqual(
    onPage([...topics, ...additional], 'Shabbat.6a').map((t) => t.title),
    ['אחרון', 'אחרי'],
  )
})
test('a sugya can span the selected amud and reach past either neighbour', async () => {
  let calls = 0
  const topics = await discover(
    await read('Berakhot.8a'),
    () => [],
    read,
    async (_, lines) => {
      calls++
      return lines.length === 12
        ? [{ start: 1, end: 12, title: 'בירור' }]
        : [
            { start: 1, end: 2, title: 'לפני' },
            { start: 3, end: 19, title: 'בירור' },
            { start: 20, end: 20, title: 'אחרי' },
          ]
    },
  )
  assert.equal(calls, 2)
  assert.equal(topics.length, 1)
  assert.deepEqual(
    topics[0].parts.map((p) => p.ref),
    ['Berakhot.7a', 'Berakhot.7b', 'Berakhot.8a', 'Berakhot.8b', 'Berakhot.9a'],
  )
  assert.equal(
    continuation(topics[0], 'Berakhot.8b'),
    '(המשך מהעמוד הקודם, מסתיים בעמוד הבא)',
  )
  assert.match(continuation(topics[0], 'Berakhot.8a'), /ט׳ ע״א/)
})
test('never cross the tractate ends or fabricate missing amudim', async () => {
  for (const [ref, neighbour] of [
    ['Berakhot.2a', 'Berakhot.2b'],
    ['Berakhot.64a', 'Berakhot.63b'],
  ]) {
    const seen = new Set<string>()
    await discover(
      await read(ref),
      () => [],
      async (r) => {
        seen.add(r)
        return read(r)
      },
      async () => [
        { start: 1, end: 4, title: 'א' },
        { start: 5, end: 8, title: 'ב' },
      ],
    )
    assert.deepEqual(seen, new Set([ref, neighbour]))
  }
  await discover(
    await read('Nazir.33a'),
    () => [],
    read,
    async (_, lines) => {
      assert.equal(lines[8], 'Nazir.34a.1')
      return [
        { start: 1, end: 4, title: 'א' },
        { start: 5, end: 8, title: 'ב' },
        { start: 9, end: 12, title: 'ג' },
      ]
    },
  )
})
test('reject incomplete mappings and source ranges', async () => {
  await assert.rejects(
    discover(
      await read('Shabbat.3a'),
      () => [],
      read,
      async () => [{ start: 1, end: 3, title: 'חסר' }],
    ),
  )
  await assert.rejects(
    excerpts([{ ref: 'Shabbat.3a', start: 2, end: 5 }], read),
  )
  const known: Sugya[] = [
    { title: 'קיים', parts: [{ ref: 'Berakhot.2b', start: 1, end: 2 }] },
  ]
  await assert.rejects(
    discover(
      await read('Berakhot.2b'),
      (ref) => onPage(known, ref),
      async () => {
        throw Error('offline')
      },
      async () => assert.fail(),
    ),
  )
})
