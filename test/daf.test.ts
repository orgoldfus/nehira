import { expect, onTestFinished, spyOn, test } from 'bun:test'
import { pages } from '../src/study.ts'
import { tractates } from '../src/tractates.ts'
import { dafLink, readerRoute } from '../src/daf/guide.ts'
import { layoutAddress, loadDaf } from '../src/daf/torah.ts'
import { camera, segmentIndex } from '../src/daf/view.ts'

test('all supported sides round-trip and address their own Gemara, excluding catchwords', () => {
  const ids = new Set<string>()
  for (const [book] of tractates) {
    for (const ref of pages(book)) {
      const { amud, pageId } = layoutAddress(ref)
      const link = dafLink(ref, 25, 3)
      expect(readerRoute(link.slice(link.indexOf('?')))).toEqual({
        ref,
        start: 25,
        resume: 3,
        pick: '',
      })
      expect(pageId).toBe(ref.toLowerCase().replace('.', '/'))
      ids.add(pageId)
      expect(segmentIndex(amud + ':25', amud)).toBe(24)
    }
  }
  expect(ids.size).toBe(5349)
  expect(segmentIndex('2a:0', '2a')).toBe(-1)
  expect(segmentIndex('2b:1', '2a')).toBe(-1)
  expect(segmentIndex('59b:2:1', '59b')).toBe(-1)
})

const paper = { width: 1010, height: 1630 }
for (const [width, height] of [
  [320, 344],
  [390, 620],
  [844, 280],
  [1280, 680],
]) {
  test(`fits the entire daf and centers a selection at ${width} x ${height}`, () => {
    const lens = camera({ width, height }, paper)
    expect(lens.full.scale * paper.width).toBeLessThanOrEqual(width + 0.01)
    expect(lens.full.scale * paper.height).toBeLessThanOrEqual(height + 0.01)
    for (const mark of [
      { x: 320, y: 160, width: 370, height: 210 },
      { x: 335, y: 715, width: 60, height: 24 },
      { x: 315, y: 1080, width: 650, height: 124 },
    ]) {
      const { x, y, scale } = lens.focus(mark)
      expect(x + mark.x * scale).toBeGreaterThanOrEqual(0)
      expect(x + (mark.x + mark.width) * scale).toBeLessThanOrEqual(width)
      expect(y + mark.y * scale).toBeGreaterThanOrEqual(0)
      expect(y + (mark.y + mark.height) * scale).toBeLessThanOrEqual(height)
    }
  })
}
test('pinch follows the midpoint and cannot drag the sheet off screen', () => {
  const lens = camera({ width: 390, height: 620 }, paper)
  const start = { x: -300, y: -350, scale: 1 }
  const moved = lens.move(start, 1.5, { x: 120, y: 210 }, { x: 100, y: 185 })
  expect(moved.x + 420 * moved.scale).toBe(100)
  expect(moved.y + 560 * moved.scale).toBe(185)
  expect(lens.move(moved, 0.01)).toEqual(lens.full)
  const edge = lens.move(moved, 100, { x: 0, y: 0 }, { x: 1e5, y: 1e5 })
  expect(edge).toEqual({ scale: lens.max, x: 0, y: 0 })
})

test('the original footer stays on the daf and its links open outside the reader', async () => {
  const request = spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ data: { pageId: 'bava_metzia/59b' } }))
    .mockResolvedValueOnce(
      Response.json({ bava_metzia: { heTitle: 'בבא מציעא', chapters: [] } }),
    )
  onTestFinished(() => request.mockRestore())
  const links = [
    { target: '', rel: '' },
    { target: '', rel: '' },
  ]
  const page = new Map<string, object>()
  const foot = {
    querySelectorAll: () => links,
    remove: () => page.delete('.daf-foot'),
  }
  const container = {
    ownerDocument: {
      defaultView: {
        mountDaf() {
          page.set('.daf-frame', {})
          page.set('.daf-foot', foot)
        },
      },
    },
    querySelectorAll: () => [
      {
        dataset: {
          refs: 'bava_metzia 59b:16 bava_metzia 60a:20 rashi_on_bava_metzia 59b:55',
        },
      },
    ],
    querySelector: (selector: string) => page.get(selector),
  } as unknown as HTMLElement
  expect(
    await loadDaf(
      container,
      'Bava_Metzia.59b',
      () => {},
      new AbortController().signal,
    ),
  ).toBe(16)
  expect(request.mock.calls[1][0]).toBe(
    'https://torahlm.org/json/daf/bava_metzia/59b',
  )
  expect(page.get('.daf-foot')).toBe(foot)
  for (const link of links) expect(link.target).toBe('_blank')
})

test('missing and mismatched layouts are rejected before the renderer mounts', async () => {
  const request = spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ data: { pageId: 'shabbat/2b' } }))
  onTestFinished(() => request.mockRestore())
  const container = {} as HTMLElement
  for (const ref of ['Niddah.2a', 'Shabbat.2a']) {
    await expect(
      loadDaf(container, ref, () => {}, new AbortController().signal),
    ).rejects.toThrow()
  }
})
