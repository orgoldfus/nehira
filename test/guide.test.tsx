import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { route } from '../src/navigation.ts'
import { StudyMode } from '../src/StudyMode.tsx'
import { Diagram } from '../src/Diagram.tsx'
import {
  atSegment,
  atStep,
  pageGuide,
  readerLink,
  regularLink,
  splitLink,
  splitPosition,
} from '../src/daf/guide.ts'
import type { GuideLesson } from '../src/study.ts'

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

test('the regular view preserves either a free passage or the exact diagram node', () => {
  const list = regularLink({ index: 12 })
  expect(route(new URL(list, 'https://example.org').hash)).toEqual({
    ref: 'Berakhot.2a',
    start: 0,
    pick: '',
    resume: 13,
  })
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
  expect(html).toContain('לימוד רגיל')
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
