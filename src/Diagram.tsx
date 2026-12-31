import React from 'react'
import {
  BookOpen,
  Users,
  MessageCircleQuestion,
  Lightbulb,
  ScrollText,
} from 'lucide-react'
import type { Lesson, Step } from './study.ts'
import './Diagram.css'

function Connector({
  count,
  merge = false,
}: {
  count: number
  merge?: boolean
}) {
  return (
    <div className={'connector ' + (merge ? 'merge' : '')} aria-hidden="true">
      {count > 1 && (
        <div className="fork" style={{ width: 100 - 100 / count + '%' }} />
      )}
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={'stem ' + (count === 2 ? 'pair' : '')}>
          <i />
        </div>
      ))}
    </div>
  )
}
export function Diagram({
  lesson,
  show,
  current,
}: {
  lesson: Pick<Lesson, 'rows'>
  current?: (step: Step) => boolean
  show: (s: Step) => void
}) {
  return (
    <div className="diagram">
      {lesson.rows.map((row, i) => {
        const previous = lesson.rows[i - 1]?.length
        return (
          <React.Fragment key={i}>
            {previous > 1 && <Connector count={previous} merge />}
            {i > 0 && (previous === 1 || row.length > 1) && (
              <Connector count={row.length} />
            )}
            <div className={'row count' + row.length}>
              {row.map((s, j) => {
                const many = row.length > 1
                const Icon = many
                  ? Users
                  : i === 0
                    ? BookOpen
                    : s.label === 'מעשה'
                      ? ScrollText
                      : /שאלה|קושיה/.test(s.label)
                        ? MessageCircleQuestion
                        : Lightbulb
                const variant = many
                  ? 'v' + j
                  : !i
                    ? 'root'
                    : Icon === Lightbulb
                      ? 'answer'
                      : 'plain'
                return (
                  <div className="slot" key={j}>
                    <button
                      className={'node ' + variant}
                      aria-current={current?.(s) ? 'step' : undefined}
                      onClick={() => show(s)}
                    >
                      <span>
                        <Icon />
                        {s.label}
                      </span>
                      <strong>{s.title}</strong>
                    </button>
                  </div>
                )
              })}
            </div>
          </React.Fragment>
        )
      })}
    </div>
  )
}
