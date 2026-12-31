import {
  citation,
  topicAt,
  type GuideLesson,
  type Page,
  type Step,
} from '../study.ts'

export const amud = 'Berakhot.2a'
export const total = 14

// A step number identifies a node even when several nodes cite one segment.
// Keep row order, including parallel answers, and resolve citations before
// limiting the reader to the prototype amud.
export function pageGuide(lesson: GuideLesson) {
  const steps = new Map<Step, number>()
  const rows = lesson.rows
    .map((row) =>
      row.filter((step) => {
        const { ref, segment } = citation(lesson.sources, step.source)
        if (ref !== amud) return false
        steps.set(step, segment)
        return true
      }),
    )
    .filter((row) => row.length)
  return {
    rows,
    steps: Array.from(steps, ([step, segment]) => ({ step, segment })),
    continues: lesson.sources.at(-1)?.ref !== amud,
  }
}

export function readerLink(lesson: GuideLesson, step: Step) {
  const { steps } = pageGuide(lesson)
  const index = steps.findIndex((item) => item.step === step)
  if (index < 0) return
  return (
    '/daf/index.html?segment=' + steps[index].segment + '&step=' + (index + 1)
  )
}

export async function loadGuide(segment: number, signal: AbortSignal) {
  async function get(path: string) {
    const response = await fetch(path, { signal })
    if (!response.ok) throw Error()
    return response.json()
  }
  const page: Page = await get('/api/page/' + amud)
  const topic = topicAt(page.topics, segment)
  if (!topic) throw Error()
  const lesson: GuideLesson = await get(
    '/api/lesson/' + amud + '/' + topic.start,
  )
  const guide = pageGuide(lesson)
  if (!guide.steps.length) throw Error()
  return {
    ...guide,
    title: topic.title,
    href: '/index.html#' + amud + '/' + topic.start,
  }
}

export type Guide = Awaited<ReturnType<typeof loadGuide>>
export type Position = { index: number } & (
  { guide: Guide; step: number } | { guide?: undefined; step?: undefined }
)

export function atStep(guide: Guide, step: number): Position {
  return { index: guide.steps[step].segment - 1, guide, step }
}

export function atSegment(position: Position, index: number): Position {
  if (position.index === index) return position
  const guide = position.guide
  if (guide) {
    const step = guide.steps.findIndex((s) => s.segment === index + 1)
    if (step >= 0) return atStep(guide, step)
  }
  return { index }
}

// Keep the original list and lesson hash prefixes. Two steps can share a
// segment, so the guided return link needs the step ordinal.
export function regularLink(position: Position) {
  if (position.guide)
    return position.guide.href + '/step/' + (position.step + 1)
  return '/index.html#' + amud + '/0/segment/' + (position.index + 1)
}

// A link from the printed page can point inside a topic. Lesson links
// identify the topic by its start and the precise node by its ordinal.
export function splitLink(segment: number, ordinal?: number) {
  return (
    '/index.html#' + amud + '/' + segment + (ordinal ? '/step/' + ordinal : '')
  )
}

export function splitPosition(
  steps: ReturnType<typeof pageGuide>['steps'],
  segment: number,
  ordinal?: number,
) {
  const entry =
    (ordinal && steps[ordinal - 1]) ||
    steps.find((item) => item.segment === segment)
  return { segment: entry?.segment ?? segment, step: entry?.step }
}
