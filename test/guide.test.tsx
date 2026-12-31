import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Diagram } from '../src/Diagram.tsx'
import { atSegment, atStep, pageGuide, readerLink } from '../src/daf/guide.ts'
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
