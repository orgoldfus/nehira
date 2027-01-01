import { expect, onTestFinished, spyOn, test } from 'bun:test'
import { loadDaf } from '../src/daf/torah.ts'
import { camera, segmentIndex } from '../src/daf/view.ts'

test('only segments of Berakhot 2a are selectable, excluding the catchword from 2b', () => {
  expect(segmentIndex('2a:1')).toBe(0)
  expect(segmentIndex('2a:14')).toBe(13)
  expect(segmentIndex('2a:0')).toBe(-1)
  expect(segmentIndex('2b:1')).toBe(-1)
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
  const request = spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ data: { pageId: 'berakhot/2a' } }),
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
    querySelector: (selector: string) => page.get(selector),
  } as unknown as HTMLElement
  await loadDaf(container, () => {})
  expect(page.get('.daf-foot')).toBe(foot)
  for (const link of links) expect(link.target).toBe('_blank')
})
