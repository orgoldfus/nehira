import { useEffect, useState } from 'react'
import { locationOf, sourceUrl, type SourcePage } from '../study.ts'

// Sefaria groups comments by passage. They are for display only and
// must never affect the numbering or selection of Gemara segments.
async function commentary(
  ref: string,
  signal: AbortSignal,
): Promise<SourcePage> {
  const res = await fetch(
    'https://www.sefaria.org/api/v3/texts/' +
      ref +
      '?version=hebrew&return_format=text_only',
    { signal },
  )
  if (!res.ok) throw Error()
  const data = await res.json()
  if (data.ref !== ref.replaceAll('_', ' ').replace('.', ' ')) throw Error()
  const version = data.versions?.find(
    (v: { language: string }) => v.language === 'he',
  )
  const text = version?.text
    ?.flat()
    .filter((line: unknown) => typeof line === 'string' && line.trim())
  if (!text?.length) throw Error()
  return {
    ref,
    text,
    edition: version.versionTitleInHebrew || version.versionTitle,
    license: version.license,
  }
}

function Margin({ refName, title }: { refName: string; title: string }) {
  const [source, setSource] = useState<SourcePage>()
  useEffect(() => {
    const controller = new AbortController()
    commentary(
      refName,
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    )
      .then((page) => {
        if (!controller.signal.aborted) setSource(page)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [refName])
  return (
    <aside>
      {source && (
        <>
          <b>{title}</b> {source.text.join(' ')}
          <Credit source={source} />
        </>
      )}
    </aside>
  )
}

function Credit({ source }: { source: SourcePage }) {
  return (
    <a href={sourceUrl(source.ref)} target="_blank" rel="noreferrer">
      ספריא · {source.edition} · {source.license}
    </a>
  )
}

export function TextPage({
  page,
  index,
  select,
}: {
  page: SourcePage
  index: number
  select: (i: number) => void
}) {
  const rashi = (
    <Margin key="rashi" refName={'Rashi_on_' + page.ref} title="רש״י" />
  )
  const tosafot = (
    <Margin key="tosafot" refName={'Tosafot_on_' + page.ref} title="תוספות" />
  )
  const first = page.ref.endsWith('a')
  return (
    <article className="text-page" dir="rtl">
      <h2>{locationOf(page.ref).caption}</h2>
      {first ? rashi : tosafot}
      <div>
        {page.text.map((line, i) => (
          <span key={i} aria-current={index === i} onClick={() => select(i)}>
            {line}{' '}
          </span>
        ))}
      </div>
      {first ? tosafot : rashi}
      <Credit source={page} />
    </article>
  )
}

export function textHighlight(container: HTMLElement) {
  const mark = container
    .querySelector('[aria-current=true]')!
    .getBoundingClientRect()
  const origin = container.getBoundingClientRect()
  const scale = origin.width / container.offsetWidth
  return {
    x: (mark.left - origin.left) / scale,
    y: (mark.top - origin.top) / scale,
    width: mark.width / scale,
    height: mark.height / scale,
  }
}
