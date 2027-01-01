import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronUp,
  Network,
  BookOpen,
  ChevronRight,
  Focus,
  Maximize,
  Minus,
  Plus,
} from 'lucide-react'
import { refit, highlight, loadDaf } from './torah.ts'
import { camera, type Point, type View } from './view.ts'
import { GuidePicker } from './GuidePicker.tsx'
import { StudyMode, StudyLink } from '../StudyMode.tsx'
import {
  atSegment,
  atStep,
  total,
  regularLink,
  type Guide,
  type Position,
} from './guide.ts'

const initial: View = { x: 0, y: 0, scale: 1 }

export type ReaderProps = {
  pane: boolean
  picker: boolean
  showPicker: (open: boolean) => void
  selection: Position
  select: (next: Position) => void
  available?: Guide
  failed: boolean
  retry: () => void
}

export function Reader({
  pane,
  picker,
  showPicker,
  selection,
  select,
  available,
  failed,
  retry,
}: ReaderProps) {
  const credit = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [expanded, expand] = useState(false)
  const { index, guide, step } = selection
  const current = guide && guide.steps[step].step
  const count = guide?.steps.length ?? total
  const number = step ?? index
  function choose(next: Position) {
    select(next)
    showPicker(false)
    expand(false)
  }
  const onPassage = useRef<(i: number) => void>(() => {})
  onPassage.current = (i) => select(atSegment(selection, i))
  function advance(delta: number) {
    const n = number + delta
    select(guide ? atStep(guide, n) : { index: n })
  }
  const [view, setView] = useState(initial)
  const [moving, setMoving] = useState(false)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const fingers = useRef(new Map<number, Point>()).current
  const dragged = useRef(false)
  const lastTap = useRef(0)
  const ready = status === 'ready'
  const [pageSize, setPageSize] = useState({ width: 1, height: 1 })
  const controls = useMemo(() => camera(size, pageSize), [size, pageSize])
  const full = view.scale <= controls.full.scale + 0.001

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      })
    })
    observer.observe(stage.current!)
    const page = paper.current!
    loadDaf(page, credit.current!, (i) => {
      if (i >= 0 && i < total && !dragged.current) onPassage.current(i)
    }).then(
      () => {
        setPageSize({ width: page.offsetWidth, height: page.offsetHeight })
        setStatus('ready')
      },
      () => setStatus('error'),
    )
    return () => observer.disconnect()
  }, [])

  const focus = useCallback(() => {
    try {
      setView(controls.focus(highlight(paper.current!, index)))
    } catch {
      setStatus('error')
    }
  }, [controls, index])
  useEffect(() => {
    if (ready && size.width) focus()
  }, [ready, focus, size.width])

  useEffect(() => {
    if (!ready) return
    const fonts = paper.current!.ownerDocument.fonts
    function refitPage(event: FontFaceSetLoadEvent) {
      if (
        !event.fontfaces.some(
          (face) =>
            face.family === 'TorahAppVilna' || face.family === 'MekorotRashi',
        )
      )
        return
      if (!paper.current) return
      refit(paper.current)
      focus()
    }
    fonts.addEventListener('loadingdone', refitPage)
    return () => fonts.removeEventListener('loadingdone', refitPage)
  }, [ready, focus])

  function toggle() {
    if (full) focus()
    else setView(controls.full)
  }
  function point(event: React.PointerEvent) {
    const rect = stage.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  function down(event: React.PointerEvent) {
    if (!ready || event.button !== 0 || fingers.size >= 2) return
    if (!fingers.size) dragged.current = false
    else dragged.current = true
    fingers.set(event.pointerId, point(event))
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
  }
  function move(event: React.PointerEvent) {
    const a = fingers.get(event.pointerId)
    if (!a) return
    const b = point(event)
    if (!dragged.current && Math.hypot(a.x - b.x, a.y - b.y) < 6) return
    dragged.current = true
    setMoving(true)
    fingers.set(event.pointerId, b)
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1]
    if (!other) {
      setView((v) => controls.move(v, 1, a, b))
      return
    }
    const distance = (p: Point) =>
      Math.max(1, Math.hypot(p.x - other.x, p.y - other.y))
    const midpoint = (p: Point) => ({
      x: (p.x + other.x) / 2,
      y: (p.y + other.y) / 2,
    })
    setView((v) =>
      controls.move(v, distance(b) / distance(a), midpoint(a), midpoint(b)),
    )
  }
  function up(event: React.PointerEvent) {
    fingers.delete(event.pointerId)
    if (!fingers.size) setMoving(false)
  }
  return (
    <main className={pane ? 'pane' : undefined}>
      <header>
        <span className="logo" role="img" aria-label="נהירא" />
        <h1>ברכות ב ע״א</h1>
        {pane ? (
          <button disabled={!ready} onClick={focus}>
            <Focus /> מיקוד בקטע
          </button>
        ) : (
          <StudyMode active="daf" href={regularLink(selection)} />
        )}
        <button
          aria-label="הגדלה"
          disabled={!ready || view.scale >= controls.max}
          onClick={() => setView(controls.move(view, 1.25))}
        >
          <Plus />
        </button>
        <button
          aria-label="הקטנה"
          disabled={!ready || full}
          onClick={() => setView(controls.move(view, 0.8))}
        >
          <Minus />
        </button>
        <button disabled={!ready} onClick={toggle} aria-pressed={full}>
          <Maximize /> כל הדף
        </button>
      </header>
      <div
        ref={stage}
        className="stage"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(event) => {
          if (!ready || (event.target as Element).closest('a')) return
          if (dragged.current) {
            lastTap.current = 0
            event.stopPropagation()
            return
          }
          const now = Date.now()
          if (now - lastTap.current < 320) {
            event.stopPropagation()
            toggle()
            lastTap.current = 0
          } else lastTap.current = now
        }}
        onWheel={(event) => {
          if (ready)
            setView((v) => controls.move(v, Math.exp(-event.deltaY * 0.002)))
        }}
      >
        <div
          ref={paper}
          className="paper"
          data-moving={moving}
          style={{
            visibility: ready ? 'visible' : 'hidden',
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        />
        {!ready && (
          <div className="status" role="status">
            {status === 'loading' ? (
              'טוען את צורת הדף…'
            ) : (
              <>
                לא הצלחנו להציג את הדף.
                <button onClick={() => location.reload()}>נסו שוב</button>
              </>
            )}
          </div>
        )}
      </div>
      <footer>
        {!pane && (
          <div className="tools">
            <button
              aria-haspopup="dialog"
              className="diagram-link"
              onClick={() => showPicker(true)}
            >
              <Network />
              תרשים הסוגיה
            </button>
            <button disabled={!ready} aria-label="מיקוד בקטע" onClick={focus}>
              <Focus />
              {!current && 'מיקוד בקטע'}
            </button>
            {current && (
              <button onClick={() => choose({ index })}>
                <BookOpen />
                קריאה חופשית
              </button>
            )}
          </div>
        )}
        {current && (
          <div className="step-info" aria-live="polite">
            <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
              <span>
                <b>{current.label}</b> {current.title}
              </span>
              <span className="step-toggle">
                {expanded ? 'סגירה' : 'הסבר'}
                <ChevronUp />
              </span>
            </button>
            {expanded && <p key={step}>{current.detail}</p>}
          </div>
        )}
        <div className="progress" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <i
              key={i}
              className={i === number ? 'current' : i < number ? 'past' : ''}
            />
          ))}
        </div>
        <nav>
          <button disabled={!ready || !number} onClick={() => advance(-1)}>
            <ChevronRight /> הקודם
          </button>
          <strong aria-live="polite">
            {current ? 'שלב' : 'קטע'} {number + 1} מתוך {count}
          </strong>
          {guide?.continues && number === count - 1 ? (
            <StudyLink href={guide.href}>
              לסוגיה המלאה
              <ChevronLeft />
            </StudyLink>
          ) : (
            <button
              disabled={!ready || number === count - 1}
              onClick={() => advance(1)}
            >
              הבא
              <ChevronLeft />
            </button>
          )}
        </nav>
        <div ref={credit} className="credit" dir="ltr" />
      </footer>
      {picker && !pane && (
        <GuidePicker
          position={selection}
          guide={available}
          failed={failed}
          retry={retry}
          choose={choose}
          close={() => showPicker(false)}
        />
      )}
    </main>
  )
}
