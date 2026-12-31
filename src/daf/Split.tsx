import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { total } from './guide.ts'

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

// Keep the external page renderer and its global styles in the reader's
// document. Only local passage numbers cross the frame boundary.
export function listenForPassage(
  peer: Window,
  follow: (segment: number) => void,
  ready?: () => void,
) {
  function read(event: MessageEvent) {
    if (event.origin !== location.origin || event.source !== peer) return
    if (event.data === 'daf-ready') return ready?.()
    const segment = event.data?.dafSegment
    if (Number.isInteger(segment) && segment >= 1 && segment <= total)
      follow(segment)
  }
  window.addEventListener('message', read)
  return () => window.removeEventListener('message', read)
}

export function DafPane({
  segment,
  follow,
}: {
  segment: number
  follow: (segment: number) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  function sync() {
    frame.current?.contentWindow?.postMessage(
      { dafSegment: segment },
      location.origin,
    )
  }
  useLayoutEffect(sync, [segment])
  useLayoutEffect(
    () => listenForPassage(frame.current!.contentWindow!, follow, sync),
    [follow, segment],
  )
  return (
    <iframe
      ref={frame}
      title="דף גמרא – ברכות ב ע״א"
      src="/daf/index.html?pane"
    />
  )
}
