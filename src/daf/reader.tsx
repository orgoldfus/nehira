import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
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
import '@fontsource-variable/frank-ruhl-libre'
import '@fontsource-variable/heebo'
import './reader.css'
import { refit, highlight, loadDaf } from './torah.ts'
import { camera, type Point, type View } from './view.ts'
import { GuidePicker } from './GuidePicker.tsx'
import { listenForPassage, useWide } from './Split.tsx'
import { StudyMode } from '../StudyMode.tsx'
import {
  atSegment,
  atStep,
  total,
  regularLink,
  splitLink,
  type Position,
} from './guide.ts'

const params = new URLSearchParams(location.search)
const segment = Number(params.get('segment'))
const start =
  Number.isInteger(segment) && segment >= 1 && segment <= total
    ? segment - 1
    : 0
const pane = params.has('pane') && window.parent !== window
const requested = pane ? -1 : Number(params.get('step')) - 1
const initial: View = { x: 0, y: 0, scale: 1 }

function Reader() {
  const wide = useWide() && !pane
  const stage = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selection, select] = useState<Position>({ index: start })
  const [picker, showPicker] = useState<'diagram' | 'link' | null>(
    requested >= 0 ? 'link' : null,
  )
  const [expanded, expand] = useState(false)
  const { index, guide, step } = selection
  const current = guide && guide.steps[step].step
  const count = guide?.steps.length ?? total
  const number = step ?? index
  const choose = useCallback((next: Position) => {
    select(next)
    showPicker(null)
    expand(false)
  }, [])
  function follow(index: number) {
    if (pane)
      window.parent.postMessage({ dafSegment: index + 1 }, location.origin)
    else select((previous) => atSegment(previous, index))
  }
  useEffect(() => {
    if (!pane) return
    const stop = listenForPassage(window.parent, (segment) =>
      select({ index: segment - 1 }),
    )
    window.parent.postMessage('daf-ready', location.origin)
    return stop
  }, [])
  function advance(delta: number) {
    const n = number + delta
    if (guide) select(atStep(guide, n))
    else follow(n)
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
    if (wide) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      })
    })
    observer.observe(stage.current!)
    const page = paper.current!
    loadDaf(page, (i) => {
      if (i >= 0 && i < total && !dragged.current) follow(i)
    }).then(
      () => {
        setPageSize({ width: page.offsetWidth, height: page.offsetHeight })
        setStatus('ready')
      },
      () => setStatus('error'),
    )
    return () => observer.disconnect()
  }, [wide])

  const focus = useCallback(() => {
    try {
      setView(controls.focus(highlight(paper.current!, index)))
    } catch {
      setStatus('error')
    }
  }, [controls, index])
  useEffect(() => {
    if (!wide && ready && size.width) focus()
  }, [ready, focus, size.width, wide])

  useEffect(() => {
    if (!ready || wide) return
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
    document.fonts.addEventListener('loadingdone', refitPage)
    return () => document.fonts.removeEventListener('loadingdone', refitPage)
  }, [ready, focus, wide])

  // A reload or a shared link should return to this step. Traversing the
  // diagram should not add a browser history entry for every tap.
  useEffect(() => {
    if (pane) return
    if (wide) {
      const ordinal = picker === 'link' ? requested : step
      location.replace(
        splitLink(index + 1, ordinal === undefined ? undefined : ordinal + 1),
      )
      return
    }
    if (picker === 'link') return
    const url = new URL(location.href)
    if (index || guide) url.searchParams.set('segment', String(index + 1))
    else url.searchParams.delete('segment')
    if (guide) url.searchParams.set('step', String(step + 1))
    else url.searchParams.delete('step')
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }, [index, guide, step, picker, wide])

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
  if (wide) return null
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
              onClick={() => showPicker('diagram')}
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
            <a href={guide.href}>
              לסוגיה המלאה
              <ChevronLeft />
            </a>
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
        {!pane && !current && (
          <small>לחצו על קטע בגמרא ובחרו שלב בתרשים הסוגיה</small>
        )}
      </footer>
      {picker && (
        <GuidePicker
          position={selection}
          initialStep={picker === 'link' ? requested : undefined}
          choose={choose}
          close={() => showPicker(null)}
        />
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Reader />)
