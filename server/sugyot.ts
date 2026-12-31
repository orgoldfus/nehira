import {
  bare,
  pages,
  type Excerpt,
  type PageTopic,
  type Part,
  type SourcePage,
  type Sugya,
} from '../src/study.ts'
import { mapTopics, validateMap } from './analysis.ts'

type Read = (ref: string) => Promise<SourcePage>

export function onPage(known: Sugya[], ref: string): PageTopic[] {
  return known
    .flatMap(({ title, parts }) => {
      const local = parts.find((p) => p.ref === ref)
      return local ? [{ title, parts, start: local.start, end: local.end }] : []
    })
    .sort((a, b) => a.start - b.start)
}

export async function excerpts(parts: Part[], read: Read): Promise<Excerpt[]> {
  return Promise.all(
    parts.map(async (part, index) => {
      const page = await read(part.ref)
      if (
        part.start < 1 ||
        part.end > page.text.length ||
        part.start > part.end ||
        (index > 0 && part.start !== 1) ||
        (index < parts.length - 1 && part.end !== page.text.length)
      )
        throw Error('Source range no longer available')
      return {
        ...page,
        ...part,
        text: page.text.slice(part.start - 1, part.end),
      }
    }),
  )
}

// Walk back from the first segment, even when the user opened a later amud.
// Background is never numbered or included in the diagram's citation range.
export async function precedingContext(first: Excerpt, read: Read) {
  const beginsMishnah = (line: string) => /^מתני[׳']/.test(line.trimStart())
  if (beginsMishnah(bare(first.text[0]))) return []
  const refs = pages(first.ref.split('.')[0])
  const index = refs.indexOf(first.ref)
  const context: string[] = []
  let remaining = 5000
  for (let back = 0; back <= 2 && index >= back; back++) {
    if (!back && first.start === 1) continue
    if (back && remaining <= 2000) break
    const page = await read(refs[index - back]).catch(() => undefined)
    if (!page) break // A missing optional page must not block the lesson.
    const end = back ? page.text.length : first.start - 1
    for (let i = end - 1; i >= 0; i--) {
      const line = bare(page.text[i])
      remaining -= line.length
      if (remaining < 0) return context
      context.unshift(line)
      if (beginsMishnah(line)) return context
    }
  }
  return context
}

// Convert the model's continuous numbering back into local Sefaria references.
function project(parts: Part[], start: number, end: number) {
  let offset = 0
  const ranges: Part[] = []
  for (const part of parts) {
    const size = part.end - part.start + 1
    const lo = Math.max(1, start - offset)
    const hi = Math.min(size, end - offset)
    if (lo <= hi)
      ranges.push({
        ref: part.ref,
        start: part.start + lo - 1,
        end: part.start + hi - 1,
      })
    offset += size
  }
  return ranges
}

export async function discover(
  page: SourcePage,
  lookup: (ref: string) => PageTopic[],
  read: Read,
  map = mapTopics,
): Promise<Sugya[]> {
  const refs = pages(page.ref.split('.')[0])
  const index = refs.indexOf(page.ref)
  if (index < 0) throw Error('Unknown page')
  // A mapped neighbour can cover a prefix or suffix of this page. Never
  // reclassify those segments: both entry points must open the same sugya.
  const local = lookup(page.ref)
  const gaps: Part[] = []
  let next = 1
  for (const t of local) {
    if (t.start < next || t.end > page.text.length)
      throw Error('Invalid known range')
    if (t.start > next)
      gaps.push({ ref: page.ref, start: next, end: t.start - 1 })
    next = t.end + 1
  }
  if (next <= page.text.length)
    gaps.push({ ref: page.ref, start: next, end: page.text.length })

  const found: Sugya[] = []
  for (const gap of gaps) {
    const parts = [gap]
    let left = index
    let right = index
    async function extend(direction: -1 | 1) {
      const before = direction === -1
      const ref = refs[before ? --left : ++right]
      if (!ref) return false
      const other = await read(ref)
      const fixed = lookup(ref)
      const start = before ? (fixed.at(-1)?.end ?? 0) + 1 : 1
      const end =
        !before && fixed.length ? fixed[0].start - 1 : other.text.length
      if (start <= end) {
        const part = { ref, start, end }
        if (before) parts.unshift(part)
        else parts.push(part)
      }
      return !fixed.length && !!refs[before ? left - 1 : right + 1]
    }
    let [leftOpen, rightOpen] = await Promise.all([
      gap.start === 1 && index > 0 && extend(-1),
      gap.end === page.text.length && index < refs.length - 1 && extend(1),
    ])
    while (true) {
      const context = await excerpts(parts, read)
      const lines = context.flatMap((p) => p.text)
      const title = parts.map((p) => p.ref).join(' → ')
      const mapped = validateMap(
        { topics: await map(title, lines) },
        lines.length,
      )
      const first = context
        .slice(0, parts.indexOf(gap))
        .reduce((n, p) => n + p.text.length, 1)
      const last = first + gap.end - gap.start
      const relevant = mapped.filter((t) => t.start <= last && t.end >= first)
      // Check both sides after every re-map. Expanding one side can also
      // change where the model places the boundary on the other side.
      const back = leftOpen && relevant[0].start === 1
      const forward = rightOpen && relevant.at(-1)!.end === lines.length
      if (!back && !forward) {
        for (const t of relevant) {
          found.push({ title: t.title, parts: project(parts, t.start, t.end) })
        }
        break
      }
      if (back) leftOpen = await extend(-1)
      if (forward) rightOpen = await extend(1)
    }
  }
  return found
}
