import { tractates } from './tractates.ts'
export type Topic = { title: string; start: number; end: number }
export type Part = { ref: string; start: number; end: number }
export type Sugya = { title: string; parts: Part[] }
// start/end remain local to the selected amud for existing URLs and bookmarks.
export type PageTopic = Topic & Sugya
export type Step = {
  label: string
  title: string
  detail: string
  source: number
}
export type Lesson = {
  summary: string
  expanded: { heading: string; body: string }[]
  rows: Step[][]
}
export type SourcePage = {
  ref: string
  text: string[]
  edition: string
  license: string
}
export type Excerpt = SourcePage & Part
export type AidSource = Pick<SourcePage, 'ref' | 'edition' | 'license'> & {
  name: string
  page: string
}
export type GuideLesson = Lesson & { sources: Excerpt[]; aids?: AidSource[] }
export type Page = SourcePage & {
  topics: PageTopic[]
  incomplete: boolean
  warning?: string
}
export const sourceUrl = (ref: string) =>
  'https://www.sefaria.org/' + ref + '?lang=he'
export const bare = (s: string) =>
  s.replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g, '')
export function topicAt<T extends Topic>(topics: T[], segment: number) {
  return topics.find((t) => t.start <= segment && segment <= t.end)
}
export function opening(line: string) {
  const words = bare(line).trim().split(/\s+/)
  const first = words.slice(0, 7).join(' ')
  const question = first.match(/^.+?\?/)
  if (question) return question[0]
  return words.length > 7 ? first.replace(/[,:;—–\s]+$/, '') + '…' : first
}
export function hebrew(n: number) {
  const raw = (
    'ק'.repeat(Math.floor(n / 100)) +
    ('יכלמנסעפצ'[Math.floor((n % 100) / 10) - 1] || '') +
    ('אבגדהוזחט'[(n % 10) - 1] || '')
  )
    .replace('יה', 'טו')
    .replace('יו', 'טז')
  return raw.length > 1 ? raw.slice(0, -1) + '״' + raw.slice(-1) : raw + '׳'
}
export function pages(book: string) {
  const entry = tractates.find((t) => t[0] === book)
  if (!entry) return []
  const [, , first, last, missing] = entry
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
    .filter((n) => !missing.includes(n))
    .map((n) => book + '.' + (Math.floor(n / 2) + 1) + (n % 2 ? 'b' : 'a'))
}
export function locationOf(ref: string) {
  const [book, amud] = ref.split('.')
  const name = tractates.find((t) => t[0] === book)?.[1]
  const daf = Number.parseInt(amud),
    side = amud.at(-1) === 'a' ? 'א׳' : 'ב׳'
  const amudLabel = hebrew(daf) + ' ע״' + side[0]
  return {
    book,
    name,
    daf,
    side,
    amudLabel,
    caption: name + ' ' + amudLabel,
  }
}

export function continuation(topic: Sugya, ref: string) {
  const index = topic.parts.findIndex((part) => part.ref === ref)
  if (index < 0) return ''
  const after = topic.parts.length - index - 1
  const notes = []
  if (index > 0) notes.push('המשך מהעמוד הקודם')
  if (after === 1) notes.push('מסתיים בעמוד הבא')
  if (after > 1)
    notes.push('מסתיים בדף ' + locationOf(topic.parts.at(-1)!.ref).amudLabel)
  return notes.length ? '(' + notes.join(', ') + ')' : ''
}

export function citation(sources: Excerpt[], source: number) {
  for (const page of sources) {
    if (source >= 1 && source <= page.text.length) {
      return {
        ref: page.ref,
        segment: page.start + source - 1,
        text: page.text[source - 1],
      }
    }
    source -= page.text.length
  }
  throw Error('Missing lesson source')
}
