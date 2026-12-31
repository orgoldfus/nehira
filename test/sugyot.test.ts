import { expect, test } from 'bun:test'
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
  expect(seen).toStrictEqual(['Nazir.34a', 'Nazir.33a'])
  expect(context).toStrictEqual([
    'מתני׳ תחילת הדיון',
    'Nazir.33a.4',
    'Nazir.34a.1',
    'Nazir.34a.2',
  ])
  expect(
    await precedingContext(first, async (ref) => {
      if (ref !== first.ref) throw Error('offline')
      return read(ref)
    }),
  ).toStrictEqual(['Nazir.34a.1', 'Nazir.34a.2'])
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
  expect(await precedingContext(first, load)).toStrictEqual([])
  const later = { ...first, ref: 'Berakhot.7b' }
  expect(
    await precedingContext({ ...later, text: ['מתני׳ דין'] }, load),
  ).toStrictEqual([])
  expect(calls).toBe(0)
  const background = await precedingContext(later, load)
  expect(calls).toBe(2)
  expect(background[0]).toBe('Berakhot.6b.1')
  expect(background.at(-1)).toBe('Berakhot.7a.4')
  const long = await precedingContext(later, async (ref) => ({
    ...(await read(ref)),
    text: ['א'.repeat(4000), 'ב'.repeat(2000)],
  }))
  expect(long).toStrictEqual(['ב'.repeat(2000)])
})

test('only intersecting discussions are returned and both boundaries are restored', async () => {
  const topics = await discover(
    await read('Shabbat.5b'),
    () => [],
    read,
    async (ref, lines) => {
      expect(lines.length).toBe(12)
      expect(lines[0]).toBe('Shabbat.5a.1')
      expect(lines.at(-1)).toBe('Shabbat.6a.4')
      return [
        { start: 1, end: 2, title: 'לפני' },
        { start: 3, end: 5, title: 'המשך' },
        { start: 6, end: 7, title: 'באמצע' },
        { start: 8, end: 11, title: 'אחרון' },
        { start: 12, end: 12, title: 'אחרי' },
      ]
    },
  )
  expect(topics.map((t) => t.title)).toStrictEqual(['המשך', 'באמצע', 'אחרון'])
  const local = onPage(topics, 'Shabbat.5b')
  expect(local.map((t) => [t.start, t.end])).toStrictEqual([
    [1, 1],
    [2, 3],
    [4, 4],
  ])
  expect(continuation(local[2], 'Shabbat.5b')).toBe('(מסתיים בעמוד הבא)')
  expect(continuation(local[2], 'Shabbat.6a')).toBe('(המשך מהעמוד הקודם)')
  expect(continuation(local[1], 'Shabbat.5b')).toBe('')
  for (const t of local) {
    for (let i = t.start; i <= t.end; i++) expect(topicAt(local, i)).toBe(t)
  }
  const sources = await excerpts(local[2].parts, read)
  expect(sources.flatMap((p) => p.text)).toStrictEqual([
    'Shabbat.5b.4',
    'Shabbat.6a.1',
    'Shabbat.6a.2',
    'Shabbat.6a.3',
  ])
  expect(citation(sources, 2)).toStrictEqual({
    ref: 'Shabbat.6a',
    segment: 1,
    text: 'Shabbat.6a.1',
  })
  expect(() => citation(sources, 5)).toThrow()
  expect(
    await discover(
      await read('Shabbat.5b'),
      (ref) => onPage(topics, ref),
      read,
      async () => {
        throw Error('Unexpected external request')
      },
    ),
  ).toStrictEqual([])
  const additional = await discover(
    await read('Shabbat.6a'),
    (ref) => onPage(topics, ref),
    read,
    async (_, lines) => {
      expect(lines[0]).toBe('Shabbat.6a.4')
      return [
        { start: 1, end: 1, title: 'אחרי' },
        { start: 2, end: 5, title: 'עוד' },
      ]
    },
  )
  expect(
    onPage([...topics, ...additional], 'Shabbat.6a').map((t) => t.title),
  ).toStrictEqual(['אחרון', 'אחרי'])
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
  expect(calls).toBe(2)
  expect(topics.length).toBe(1)
  expect(topics[0].parts.map((p) => p.ref)).toStrictEqual([
    'Berakhot.7a',
    'Berakhot.7b',
    'Berakhot.8a',
    'Berakhot.8b',
    'Berakhot.9a',
  ])
  expect(continuation(topics[0], 'Berakhot.8b')).toBe(
    '(המשך מהעמוד הקודם, מסתיים בעמוד הבא)',
  )
  expect(continuation(topics[0], 'Berakhot.8a')).toMatch(/ט׳ ע״א/)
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
    expect(seen).toStrictEqual(new Set([ref, neighbour]))
  }
  await discover(
    await read('Nazir.33a'),
    () => [],
    read,
    async (_, lines) => {
      expect(lines[8]).toBe('Nazir.34a.1')
      return [
        { start: 1, end: 4, title: 'א' },
        { start: 5, end: 8, title: 'ב' },
        { start: 9, end: 12, title: 'ג' },
      ]
    },
  )
})
test('reject incomplete mappings and source ranges', async () => {
  await expect(
    discover(
      await read('Shabbat.3a'),
      () => [],
      read,
      async () => [{ start: 1, end: 3, title: 'חסר' }],
    ),
  ).rejects.toThrow()
  await expect(
    excerpts([{ ref: 'Shabbat.3a', start: 2, end: 5 }], read),
  ).rejects.toThrow()
  const known: Sugya[] = [
    { title: 'קיים', parts: [{ ref: 'Berakhot.2b', start: 1, end: 2 }] },
  ]
  await expect(
    discover(
      await read('Berakhot.2b'),
      (ref) => onPage(known, ref),
      async () => {
        throw Error('offline')
      },
      async () => {
        throw Error('Unexpected external request')
      },
    ),
  ).rejects.toThrow()
})
