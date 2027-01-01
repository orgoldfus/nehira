import { createContext, useContext, type ReactNode } from 'react'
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
      תרשים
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
        <StudyLink href={href}>{regular}</StudyLink>
      )}
      {active === 'daf' ? (
        <span aria-current="page">{page}</span>
      ) : (
        <StudyLink href={href}>{page}</StudyLink>
      )}
    </div>
  )
}

export const StudyNavigation = createContext<((href: string) => void) | null>(
  null,
)

export function StudyLink({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  const navigate = useContext(StudyNavigation)
  return (
    <a
      href={href}
      className={className}
      target="_top"
      onClick={(event) => {
        if (
          !navigate ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return
        event.preventDefault()
        navigate(href)
      }}
    >
      {children}
    </a>
  )
}
