import { useEffect, useRef, useState } from 'react'
import { ArrowUpLeft, X } from 'lucide-react'
import { Diagram } from '../Diagram.tsx'
import { atStep, loadGuide, type Guide, type Position } from './guide.ts'

export function GuidePicker({
  position,
  initialStep,
  choose,
  close,
}: {
  position: Position
  initialStep?: number
  choose: (position: Position) => void
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [guide, setGuide] = useState<Guide | undefined>(position.guide)
  const [failed, fail] = useState(false)
  const segment = position.index + 1
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (guide || failed) return
    const request = new AbortController()
    loadGuide(segment, request.signal)
      .then((result) => {
        if (request.signal.aborted) return
        if (
          initialStep !== undefined &&
          result.steps[initialStep]?.segment === segment
        ) {
          choose(atStep(result, initialStep))
        } else setGuide(result)
      })
      .catch(() => {
        if (!request.signal.aborted) fail(true)
      })
    return () => request.abort()
  }, [guide, segment, failed, initialStep, choose])
  useEffect(() => {
    if (guide) {
      const node = ref.current?.querySelector<HTMLButtonElement>(
        '[aria-current=step]',
      )
      node?.scrollIntoView({ block: 'center' })
      node?.focus({ preventScroll: true })
    }
  }, [guide])
  const matches = guide?.steps.filter((s) => s.segment === segment) ?? []
  return (
    <dialog
      ref={ref}
      aria-labelledby="guide-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <div className="sheet-top">
          <button aria-label="סגירה" onClick={close}>
            <X />
          </button>
          <h2 id="guide-title">{guide?.title ?? 'תרשים הסוגיה'}</h2>
          {guide && (
            <p>
              {position.step !== undefined
                ? 'השלב הנוכחי מסומן בזהב'
                : matches.length > 1
                  ? 'כמה שלבים מפנים לקטע המסומן'
                  : matches.length
                    ? 'השלב שמתאים לקטע מסומן בזהב'
                    : 'אין שלב שמפנה ישירות לקטע הזה'}{' '}
              · בחרו שלב להצגה בדף
            </p>
          )}
        </div>
        {!guide ? (
          <div className="sheet-status" role="status">
            {failed ? (
              <>
                התרשים לא זמין כרגע.
                <button onClick={() => fail(false)}>נסו שוב</button>
              </>
            ) : (
              'טוען את התרשים…'
            )}
          </div>
        ) : (
          <div className="sheet-scroll">
            <Diagram
              lesson={guide}
              current={(step) =>
                position.step !== undefined
                  ? guide.steps[position.step].step === step
                  : matches.some((item) => item.step === step)
              }
              show={(step) =>
                choose(
                  atStep(
                    guide,
                    guide.steps.findIndex((item) => item.step === step),
                  ),
                )
              }
            />
            <a href={guide.href}>
              {guide.continues
                ? 'לסוגיה המלאה ולהמשך בעמוד ב׳'
                : 'לסיכום ולהסבר המורחב'}{' '}
              <ArrowUpLeft />
            </a>
          </div>
        )}
      </div>
    </dialog>
  )
}
