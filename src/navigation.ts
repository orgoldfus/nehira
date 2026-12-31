import { bare, locationOf, pages } from './study.ts'
import { tractates } from './tractates.ts'

const orders = [
  ['זרעים', 'Berakhot', 'Berakhot'],
  ['מועד', 'Shabbat', 'Rosh_Hashanah'],
  ['נשים', 'Yevamot', 'Kiddushin'],
  ['נזיקין', 'Bava_Kamma', 'Bava_Kamma'],
  ['קדשים', 'Zevachim', 'Menachot'],
  ['טהרות', 'Niddah', 'Niddah'],
]

export const sedarim = orders.map(([name, first, art], i) => {
  const start = tractates.findIndex(([book]) => book === first)
  const next = orders[i + 1]?.[1]
  const end = next
    ? tractates.findIndex(([book]) => book === next)
    : tractates.length
  return { name, art, books: tractates.slice(start, end) }
})

export function filterBooks(query: string) {
  const clean = (s: string) => bare(s).replace(/[\s"'׳״־-]/g, '')
  const term = clean(query).replace(/^מסכת/, '')
  return sedarim
    .map(({ name, art, books }) => ({
      name,
      art,
      books: books.filter(([, title]) => clean(title).includes(term)),
    }))
    .filter((group) => group.books.length)
}

export function route(hash: string) {
  const [path, value, mode, ordinal] = hash.replace(/^#/, '').split('/')
  if (path === 'pick' && value) {
    const options = pages(value.split('.')[0])
    if (options.length)
      return {
        pick: options.includes(value) ? value : options[0],
        ref: '',
        start: 0,
      }
  }
  const ref = pages(path.split('.')[0]).includes(path) ? path : ''
  const start = ref ? Number(value) || 0 : 0
  const resume =
    ref && mode === (start ? 'step' : 'segment') && /^[1-9]\d*$/.test(ordinal)
      ? Number(ordinal)
      : undefined
  return { ref, start, pick: '', ...(resume ? { resume } : {}) }
}

export function changeDaf(ref: string, daf: number) {
  const book = locationOf(ref).book
  const prefix = book + '.' + daf
  const options = pages(book).filter(
    (p) => p === prefix + 'a' || p === prefix + 'b',
  )
  return options.find((p) => p.at(-1) === ref.at(-1)) ?? options[0] ?? ref
}
