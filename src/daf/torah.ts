import { locationOf } from '../study.ts'
import { segmentIndex } from './view.ts'

type Selection = { passage: { ref: string }; comment: unknown } | null
interface Renderer extends Window {
  fitLine(line: Element): void
  mountDaf(
    container: HTMLElement,
    page: unknown,
    options: {
      select: boolean
      chapters: object
      onSelect: (selection: Selection) => boolean
    },
  ): Promise<string>
  markDaf(
    container: HTMLElement,
    marks: { book: string; ref: string; color: string }[],
  ): number[]
}
function renderer(element: HTMLElement) {
  return element.ownerDocument.defaultView as unknown as Renderer
}

export function layoutAddress(ref: string) {
  const [book, amud] = ref.split('.')
  const slug = book.toLowerCase()
  return { slug, amud, pageId: slug + '/' + amud }
}

export async function loadDaf(
  container: HTMLElement,
  ref: string,
  select: (index: number) => void,
  signal: AbortSignal,
) {
  const { slug, amud, pageId } = layoutAddress(ref)
  const chapters = fetch('https://daf.torahapp.org/data/chapters.json', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
  const response = await fetch('https://torahlm.org/json/daf/' + pageId, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if (!response.ok) throw Error()
  const { data } = await response.json()
  if (data?.pageId !== pageId) throw Error()
  const chapter = (await chapters)?.[slug]
  signal.throwIfAborted()
  await renderer(container).mountDaf(container, data, {
    select: true,
    chapters: {
      [slug]: chapter ?? { heTitle: locationOf(ref).name, chapters: [] },
    },
    onSelect(selection) {
      if (selection && !selection.comment) {
        const index = segmentIndex(selection.passage.ref, amud)
        if (index >= 0) select(index)
      }
      return false
    },
  })
  const foot = container.querySelector('.daf-foot')
  if (!container.querySelector('.daf-frame') || !foot) throw Error()
  // Leave the bilingual credit on the printed page. External links should
  // open outside the frame so following them keeps the reader intact.
  foot.querySelectorAll('a').forEach((link) => {
    link.target = '_blank'
    link.rel = 'noreferrer'
  })
  // A free reader can start before Sefaria's page request finishes.
  // Each fitted line lists (book, ref) pairs, including catchwords.
  let count = 0
  container
    .querySelectorAll<HTMLElement>('.daf-frame p[data-refs]')
    .forEach((line) => {
      const refs = line.dataset.refs!.split(' ')
      for (let i = 0; i < refs.length; i += 2) {
        if (refs[i] === slug)
          count = Math.max(count, segmentIndex(refs[i + 1], amud) + 1)
      }
    })
  if (!count) throw Error()
  return count
}

// Read the renderer's actual highlights so a segment boundary in the middle
// of a line follows the fitted words, even with a fallback font.
export function highlight(container: HTMLElement, ref: string, index: number) {
  const { slug, amud } = layoutAddress(ref)
  const [count] = renderer(container).markDaf(container, [
    { book: slug, ref: amud + ':' + (index + 1), color: '#ffdf76a6' },
  ])
  const marks = container.querySelector<SVGGraphicsElement>('svg.own-marks')
  if (!count || !marks) throw Error()
  const box = marks.getBBox()
  const origin = container.getBoundingClientRect()
  const frame = marks.getBoundingClientRect()
  const scale = origin.width / container.offsetWidth
  const ratio = frame.width / Number(marks.getAttribute('width'))
  return {
    x: (frame.left - origin.left + box.x * ratio) / scale,
    y: (frame.top - origin.top + box.y * ratio) / scale,
    width: (box.width * ratio) / scale,
    height: (box.height * ratio) / scale,
  }
}

// The renderer measures screen widths when fonts reload on rotation.
// Fit lines at their natural size before measuring the new highlight.
export function refit(paper: HTMLElement) {
  const page = paper.querySelector<HTMLElement>('.daf-page')
  if (!page) return
  const transform = page.style.transform
  paper.dataset.measuring = 'true'
  page.style.transform = ''
  try {
    page.querySelectorAll('.daf-frame p').forEach(renderer(paper).fitLine)
  } finally {
    page.style.transform = transform
    delete paper.dataset.measuring
  }
}
