import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronLeft,
  ChevronRight,
  Focus,
  Maximize,
  Minus,
  Plus,
} from 'lucide-react'
import '@fontsource-variable/frank-ruhl-libre'
import '@fontsource-variable/heebo'
import './reader.css'
import { highlight, loadDaf } from './torah.ts'
import { camera, type Point, type View } from './view.ts'

const total = 14
const initial: View = { x: 0, y: 0, scale: 1 }

function Reader() {
  const stage = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selection, select] = useState({ index: 0 })
  const { index } = selection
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
    loadDaf(page, (i) => {
      if (i >= 0 && i < total && !dragged.current) select({ index: i })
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
      setView(controls.focus(highlight(paper.current!, selection.index)))
    } catch {
      setStatus('error')
    }
  }, [controls, selection])
  useEffect(() => {
    if (ready && size.width) focus()
  }, [ready, focus, size.width])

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
    <main>
      <header>
        <span className="logo" role="img" aria-label="נהירא" />
        <h1>ברכות ב ע״א</h1>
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
        <div className="zoom">
          <button
            aria-label="הגדלה"
            disabled={!ready || view.scale >= controls.max}
            onClick={() => setView(controls.move(view, 1.25))}
          >
            <Plus />
          </button>
          <button disabled={!ready} onClick={focus}>
            <Focus />
            מיקוד בקטע
          </button>
          <button
            aria-label="הקטנה"
            disabled={!ready || full}
            onClick={() => setView(controls.move(view, 0.8))}
          >
            <Minus />
          </button>
        </div>
        <div className="progress" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <i
              key={i}
              className={i === index ? 'current' : i < index ? 'past' : ''}
            />
          ))}
        </div>
        <nav>
          <button
            disabled={!ready || !index}
            onClick={() => select({ index: index - 1 })}
          >
            <ChevronRight />
            הקודם
          </button>
          <strong aria-live="polite">
            קטע {index + 1} מתוך {total}
          </strong>
          <button
            disabled={!ready || index === total - 1}
            onClick={() => select({ index: index + 1 })}
          >
            הבא
            <ChevronLeft />
          </button>
        </nav>
        <small>לחצו על קטע בגמרא לבחירה · גררו להזזה וצבטו לזום</small>
      </footer>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Reader />)
