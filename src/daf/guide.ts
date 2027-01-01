import {
  citation,
  pages,
  type PageTopic,
  type GuideLesson,
  type Step,
} from '../study.ts'

// Ordinals in shared links are local to the selected amud. Resolve the
// continuous citation before filtering, including for parallel answers.
export function pageGuide(lesson: GuideLesson, amud: string) {
  const steps: { step: Step; segment: number }[] = []
  const rows = lesson.rows
    .map((row) =>
      row.filter((step) => {
        const { ref, segment } = citation(lesson.sources, step.source)
        if (ref !== amud) return false
        steps.push({ step, segment })
        return true
      }),
    )
    .filter((row) => row.length)
  return {
    rows,
    steps,
    continues: lesson.sources.at(-1)?.ref !== amud,
  }
}

export function stepAddress(lesson: GuideLesson, step: Step) {
  const { ref, segment } = citation(lesson.sources, step.source)
  const { steps } = pageGuide(lesson, ref)
  const index = steps.findIndex((item) => item.step === step)
  if (index < 0) throw Error('Missing diagram step')
  return { ref, segment, ordinal: index + 1 }
}

export function readerLink(lesson: GuideLesson, step: Step) {
  const { ref, segment, ordinal } = stepAddress(lesson, step)
  return dafLink(ref, segment, ordinal)
}

export function lessonGuide(
  amud: string,
  topic: PageTopic,
  lesson: GuideLesson,
) {
  const guide = pageGuide(lesson, amud)
  if (!guide.steps.length) return
  const all = lesson.rows.flat()
  const preceding = all[all.indexOf(guide.steps[0].step) - 1]
  const following = all[all.indexOf(guide.steps.at(-1)!.step) + 1]
  return {
    ...guide,
    title: topic.title,
    href: splitLink(amud, topic.start),
    previous: preceding ? readerLink(lesson, preceding) : undefined,
    next: following ? readerLink(lesson, following) : undefined,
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

export function regularLink(amud: string, position: Position) {
  if (position.guide)
    return position.guide.href + '/step/' + (position.step + 1)
  return splitLink(amud, position.index + 1)
}

export function splitLink(amud: string, segment: number, ordinal?: number) {
  return (
    '/index.html#' + amud + '/' + segment + (ordinal ? '/step/' + ordinal : '')
  )
}

export function splitPosition(
  steps: Guide['steps'],
  segment: number,
  total: number | undefined,
  ordinal?: number,
) {
  if (
    !Number.isSafeInteger(segment) ||
    segment < 1 ||
    (total !== undefined && segment > total)
  )
    segment = 1
  const entry =
    (ordinal && steps[ordinal - 1]) ||
    steps.find((item) => item.segment === segment)
  return { segment: entry?.segment ?? segment, step: entry?.step }
}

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
  // The first prototype's bookmarks had no ref.
  const ref = params.get('ref') ?? 'Berakhot.2a'
  const segment = Number(params.get('segment'))
  const ordinal = Number(params.get('step'))
  if (!pages(ref.split('.')[0]).includes(ref)) return
  return {
    ref,
    start: Number.isSafeInteger(segment) && segment >= 1 ? segment : 1,
    resume: Number.isSafeInteger(ordinal) && ordinal > 0 ? ordinal : undefined,
    pick: '',
  }
}

export function dafLink(ref: string, segment?: number, ordinal?: number) {
  const params = new URLSearchParams({ ref })
  if (segment) params.set('segment', String(segment))
  if (ordinal) params.set('step', String(ordinal))
  return '/daf/index.html?' + params
}
