import {
  citation,
  type PageTopic,
  type GuideLesson,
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
  return dafLink(steps[index].segment, index + 1)
}

export function lessonGuide(topic: PageTopic, lesson: GuideLesson) {
  const guide = pageGuide(lesson)
  if (!guide.steps.length) return
  return {
    ...guide,
    title: topic.title,
    href: '/index.html#' + amud + '/' + topic.start,
  }
}

export type Guide = NonNullable<ReturnType<typeof lessonGuide>>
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

// Free reading opens the lesson containing the passage. Guided reading
// also preserves which of several steps citing that passage was selected.
export function regularLink(position: Position) {
  if (position.guide)
    return position.guide.href + '/step/' + (position.step + 1)
  return splitLink(position.index + 1)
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
  if (!Number.isInteger(segment) || segment < 1 || segment > total) segment = 1
  const entry =
    (ordinal && steps[ordinal - 1]) ||
    steps.find((item) => item.segment === segment)
  return { segment: entry?.segment ?? segment, step: entry?.step }
}

// A saved lesson hash can contain an old or out-of-range step ordinal.
// A printed-page URL also specifies the actual segment being highlighted.
export function readerOrdinal(
  steps: Guide['steps'],
  ordinal?: number,
  segment?: number,
) {
  const entry = ordinal && steps[ordinal - 1]
  return entry && (segment === undefined || segment === entry.segment)
    ? ordinal
    : undefined
}

export function readerRoute(search: string) {
  const params = new URLSearchParams(search)
  const segment = Number(params.get('segment'))
  const ordinal = Number(params.get('step'))
  return {
    ref: amud,
    start:
      Number.isInteger(segment) && segment >= 1 && segment <= total
        ? segment
        : 1,
    resume: Number.isSafeInteger(ordinal) && ordinal > 0 ? ordinal : undefined,
    pick: '',
  }
}

export function dafLink(segment: number, ordinal?: number) {
  return (
    '/daf/index.html?segment=' + segment + (ordinal ? '&step=' + ordinal : '')
  )
}
