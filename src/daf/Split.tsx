import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { locationOf } from '../study.ts'
import { StudyMode } from '../StudyMode.tsx'
import { regularLink } from './guide.ts'
import { Reader, type ReaderProps } from './reader.tsx'

const wide =
  typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)')

function subscribe(change: () => void) {
  if (!wide) return () => {}
  wide.addEventListener('change', change)
  return () => wide.removeEventListener('change', change)
}

export function useWide() {
  return useSyncExternalStore(
    subscribe,
    () => wide && wide.matches,
    () => false,
  )
}

// The renderer owns its document and styles. A portal lets both views use
// the same React state without reloading the frame when the mode changes.
export function DafPane(props: ReaderProps & { visible: boolean }) {
  const [root, setRoot] = useState<HTMLElement | null>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (root !== undefined) return
    const timeout = setTimeout(() => setRoot(null), 15000)
    return () => clearTimeout(timeout)
  }, [root, attempt])
  return (
    <>
      {props.visible && !root && (
        <div className="daf-pending">
          {!props.pane && (
            <StudyMode
              active="daf"
              href={regularLink(props.pageRef, props.selection)}
            />
          )}
          <div className="status" role="status">
            {root === undefined ? (
              'טוען את צורת הדף…'
            ) : (
              <>
                לא הצלחנו להציג את הדף.
                <button
                  onClick={() => {
                    setRoot(undefined)
                    retry((n) => n + 1)
                  }}
                >
                  נסו שוב
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <iframe
        key={attempt}
        className={props.pane ? 'split-daf' : 'mobile-daf'}
        inert={!props.visible || !root}
        title={'דף גמרא – ' + locationOf(props.pageRef).caption}
        src="/daf/frame.html"
        onLoad={(event) =>
          setRoot(
            event.currentTarget.contentDocument?.getElementById('root') ?? null,
          )
        }
      />
      {root && createPortal(<Reader {...props} />, root)}
    </>
  )
}
