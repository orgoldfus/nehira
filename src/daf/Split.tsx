import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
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
  const [root, setRoot] = useState<HTMLElement | null>(null)
  return (
    <>
      <iframe
        className={props.pane ? 'split-daf' : 'mobile-daf'}
        inert={!props.visible}
        title="דף גמרא – ברכות ב ע״א"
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
