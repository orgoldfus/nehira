import { BookOpen, Network } from 'lucide-react'
import './StudyMode.css'

export function StudyMode({
  active,
  href,
}: {
  active: 'lesson' | 'daf'
  href: string
}) {
  const regular = (
    <>
      <Network aria-hidden="true" />
      לימוד רגיל
    </>
  )
  const page = (
    <>
      <BookOpen aria-hidden="true" />
      דף גמרא
    </>
  )
  return (
    <div className="study-mode" role="navigation" aria-label="מצב לימוד">
      {active === 'lesson' ? (
        <span aria-current="page">{regular}</span>
      ) : (
        <a href={href}>{regular}</a>
      )}
      {active === 'daf' ? (
        <span aria-current="page">{page}</span>
      ) : (
        <a href={href}>{page}</a>
      )}
    </div>
  )
}
