import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { route } from '../src/navigation.ts'
import { StudyMode } from '../src/StudyMode.tsx'
import { Diagram } from '../src/Diagram.tsx'
import { DafPane } from '../src/daf/Split.tsx'
import {
  atSegment,
  atStep,
  readerRoute,
  readerOrdinal,
  dafLink,
  pageGuide,
  readerLink,
  regularLink,
  splitLink,
  splitPosition,
} from '../src/daf/guide.ts'
import { topicAt, type GuideLesson } from '../src/study.ts'

const step = (source: number) => ({
  source,
  label: 'תשובה',
  title: 'כותרת',
  detail: 'הסבר',
})
const first = step(1)
const parallel = step(1)
const last = step(2)
const nextPage = step(3)
const lesson: GuideLesson = {
  expanded: [],
  summary: '',
  rows: [[first, parallel], [last], [nextPage]],
  sources: [
    {
      ref: 'Berakhot.2a',
      start: 13,
      end: 14,
      text: ['א', 'ב'],
      edition: '',
      license: '',
    },
    {
      ref: 'Berakhot.2b',
      start: 1,
      end: 1,
      text: ['ג'],
      edition: '',
      license: '',
    },
  ],
}
const guide = { ...pageGuide(lesson), title: 'סוגיה', href: '#' }

test('the mobile reader offers the diagram while the external renderer is pending', () => {
  const render = (visible: boolean) =>
    renderToStaticMarkup(
      <DafPane
        pane={false}
        visible={visible}
        selection={{ index: 8 }}
        select={() => {}}
        picker={false}
        showPicker={() => {}}
        failed={false}
        retry={() => {}}
      />,
    )
  expect(render(true)).toContain('href="/index.html#Berakhot.2a/9"')
  expect(render(true)).toContain('role="status"')
  expect(render(false)).not.toContain('role="status"')
})

test('two diagram nodes can open the same passage without losing the selected step', () => {
  expect(readerLink(lesson, first)).toBe('/daf/index.html?segment=13&step=1')
  expect(readerLink(lesson, parallel)).toBe('/daf/index.html?segment=13&step=2')
  const selected = atStep(guide, 1)
  expect(selected.index).toBe(12)
  expect(atSegment(selected, 12).step).toBe(1)
  expect(atSegment(selected, 13).step).toBe(2)
  expect(atSegment(selected, 10)).toEqual({ index: 10 })
})

test('a cross-page lesson keeps local branches and excludes the next amud', () => {
  expect(guide.rows).toEqual([[first, parallel], [last]])
  expect(guide.continues).toBe(true)
  expect(atStep(guide, 2).index).toBe(13)
  expect(readerLink(lesson, nextPage)).toBeUndefined()
  const html = renderToStaticMarkup(
    <Diagram
      lesson={guide}
      current={(step) => step === parallel}
      show={() => {}}
    />,
  )
  expect(html.match(/aria-current="step"/g)).toHaveLength(1)
  expect(html).toContain('row count2')
})

test('switching from free reading opens the lesson containing the passage', () => {
  const topics = [
    { title: 'א', start: 1, end: 12 },
    { title: 'ב', start: 13, end: 14 },
  ]
  for (const segment of [1, 9, 13, 14]) {
    const link = regularLink({ index: segment - 1 })
    const at = route(new URL(link, 'https://example.org').hash)
    expect(at.ref).toBe('Berakhot.2a')
    expect(at.start).toBe(segment)
    expect(at.resume).toBeUndefined()
    expect(topicAt(topics, at.start)).toBe(topics[segment < 13 ? 0 : 1])
  }
  expect(route('#Berakhot.2a/0/segment/9').resume).toBe(9)
})

test('switching from guided reading preserves the exact diagram node', () => {
  const lessonUrl = regularLink(
    atStep({ ...guide, href: '/index.html#Berakhot.2a/13' }, 1),
  )
  const at = route(new URL(lessonUrl, 'https://example.org').hash)
  expect(at).toEqual({ ref: 'Berakhot.2a', start: 13, pick: '', resume: 2 })
  expect(readerLink(lesson, guide.steps[at.resume! - 1].step)).toBe(
    '/daf/index.html?segment=13&step=2',
  )
  expect(route('#Berakhot.2a/0/step/2').resume).toBeUndefined()
  expect(route('#Berakhot.2a/13/step/0').resume).toBeUndefined()
  const html = renderToStaticMarkup(<StudyMode active="daf" href={lessonUrl} />)
  expect(html).toContain('aria-current="page"')
  expect(html).toContain('href="' + lessonUrl + '"')
  expect(html).toContain('תרשים')
})

test('the split view follows the selected step or finds a local step for a passage', () => {
  const link = splitLink(13, 2)
  const at = route(new URL(link, 'https://example.org').hash)
  expect(splitPosition(guide.steps, at.start, at.resume)).toEqual({
    segment: 13,
    step: parallel,
  })
  expect(splitPosition(guide.steps, 13, 3)).toEqual({ segment: 14, step: last })
  expect(splitPosition(guide.steps, 14)).toEqual({ segment: 14, step: last })
  expect(splitPosition(guide.steps, 13, 99).step).toBe(first)
  expect(splitPosition(guide.steps, 12)).toEqual({
    segment: 12,
    step: undefined,
  })
})

test('the reader restores free and guided positions from shared URLs', () => {
  const read = (link: string) =>
    readerRoute(new URL(link, 'https://example.org').search)
  expect(read(dafLink(14))).toEqual({
    ref: 'Berakhot.2a',
    start: 14,
    resume: undefined,
    pick: '',
  })
  expect(read(readerLink(lesson, parallel)!)).toEqual({
    ref: 'Berakhot.2a',
    start: 13,
    resume: 2,
    pick: '',
  })
  expect(readerRoute('?segment=15&step=-2')).toEqual(readerRoute(''))
  expect(readerOrdinal(guide.steps, 2, 13)).toBe(2)
  expect(readerOrdinal(guide.steps, 2, 14)).toBeUndefined()
  expect(readerOrdinal(guide.steps, 99)).toBeUndefined()
})
