import { useEffect, useRef } from 'react'
import { ArrowUpLeft, X } from 'lucide-react'
import { StudyLink } from '../StudyMode.tsx'
import { Diagram } from '../Diagram.tsx'
import { atStep, type Guide, type Position } from './guide.ts'

export function GuidePicker({
  position,
  guide,
  failed,
  retry,
  choose,
  close,
}: {
  position: Position
  guide?: Guide
  failed: boolean
  retry: () => void
  choose: (position: Position) => void
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const segment = position.index + 1
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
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
                <button onClick={retry}>נסו שוב</button>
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
            <StudyLink href={guide.href}>
              {guide.continues
                ? 'לסוגיה המלאה ולהמשך בעמוד הבא'
                : 'לסיכום ולהסבר המורחב'}{' '}
              <ArrowUpLeft />
            </StudyLink>
          </div>
        )}
      </div>
    </dialog>
  )
}
