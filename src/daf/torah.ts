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

export async function loadDaf(
  container: HTMLElement,
  select: (index: number) => void,
) {
  const response = await fetch('https://torahlm.org/json/daf/berakhot/2a', {
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error()
  const { data } = await response.json()
  if (data?.pageId !== 'berakhot/2a') throw Error()
  await renderer(container).mountDaf(container, data, {
    select: true,
    chapters: {
      berakhot: {
        heTitle: 'ברכות',
        chapters: [
          { firstAmud: '2a', lastAmud: '13a', number: 1, name: 'מאימתי' },
        ],
      },
    },
    onSelect(selection) {
      if (selection && !selection.comment)
        select(segmentIndex(selection.passage.ref))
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
}

// Read the renderer's actual highlights so a segment boundary in the middle
// of a line follows the fitted words, even with a fallback font.
export function highlight(container: HTMLElement, index: number) {
  const [count] = renderer(container).markDaf(container, [
    { book: 'Berakhot', ref: '2a:' + (index + 1), color: '#ffdf76a6' },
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
