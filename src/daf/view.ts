export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type View = Point & { scale: number }

export function segmentIndex(ref: string, amud: string) {
  const match = /^(\d+[ab]):([1-9]\d*)$/.exec(ref)
  return match?.[1] === amud ? Number(match[2]) - 1 : -1
}

export function camera(screen: Size, paper: Size) {
  const min = Math.min(screen.width / paper.width, screen.height / paper.height)
  const max = Math.max(2, min * 3)
  const clamp = (scale: number) => Math.min(max, Math.max(min, scale))
  function limit(offset: number, space: number) {
    return space >= 0 ? space / 2 : Math.max(space, Math.min(offset, 0))
  }
  function bound(x: number, y: number, scale: number): View {
    return {
      x: limit(x, screen.width - paper.width * scale),
      y: limit(y, screen.height - paper.height * scale),
      scale,
    }
  }
  const center = { x: screen.width / 2, y: screen.height / 2 }
  return {
    full: bound(0, 0, min),
    max,
    // Keep the same point on paper under the fingers as they move apart.
    move(view: View, factor: number, from = center, to = from) {
      const scale = clamp(view.scale * factor)
      const ratio = scale / view.scale
      return bound(
        to.x - (from.x - view.x) * ratio,
        to.y - (from.y - view.y) * ratio,
        scale,
      )
    },
    focus(mark: Point & Size) {
      // Short passages should keep the surrounding Gemara column in view.
      const width = Math.max(mark.width, paper.width * 0.375)
      const scale = clamp(
        Math.min(
          1.25,
          (screen.width - 32) / width,
          (screen.height - 40) / mark.height,
        ),
      )
      const middle = Math.min(
        mark.x + width / 2,
        Math.max(paper.width / 2, mark.x + mark.width - width / 2),
      )
      const top = Math.max(20, (screen.height - mark.height * scale) * 0.38)
      return bound(center.x - middle * scale, top - mark.y * scale, scale)
    },
  }
}
