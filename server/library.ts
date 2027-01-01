import type { Page, PageTopic, SourcePage, GuideLesson } from '../src/study.ts'
import { explain, mapTopics, validateLesson } from './analysis.ts'
import { readCommentaries, segmentText } from './commentaries.ts'
import { discover, excerpts, precedingContext } from './sugyot.ts'
import { keyOf, type openDatabase } from './database.ts'
import { count, elapsed, errorFields, log, summarize } from './logging.ts'

async function fetchSource(ref: string): Promise<SourcePage> {
  const url =
    'https://www.sefaria.org/api/v3/texts/' +
    ref +
    '?version=hebrew&return_format=text_only'
  const res = await fetch(url, { signal: AbortSignal.timeout(14000) })
  if (!res.ok)
    throw Object.assign(Error('Sefaria ' + res.status), { status: res.status })
  const data = await res.json()
  const v = data.versions?.find(
    (v: { language: string }) => v.language === 'he',
  )
  if (
    ref.includes('_on_') &&
    data.ref &&
    data.ref !== ref.replaceAll('_', ' ').replace('.', ' ')
  )
    throw Error('Unexpected Sefaria reference')
  return {
    ref,
    text: segmentText(ref, v?.text),
    edition: v.versionTitleInHebrew || v.versionTitle,
    license: v.license,
  }
}

// Keep only in-flight requests in memory. All completed reads go through SQLite.
function share<T>(
  resource: 'source' | 'page' | 'lesson',
  pending: Map<string, Promise<T>>,
  key: string,
  read: () => Promise<T>,
) {
  const current = pending.get(key)
  if (current) {
    summarize({ [resource + 'Shared']: true })
    return current
  }
  const task = read().finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

export function createLibrary(
  db: ReturnType<typeof openDatabase>,
  services = {
    fetchSource,
    mapTopics,
    explain,
    canGenerate: !!Bun.env.OPENAI_API_KEY,
  },
) {
  const sources = new Map<string, Promise<SourcePage>>()
  const requests = new Map<string, Promise<Page>>()
  const lessons = new Map<string, Promise<GuideLesson>>()
  const mapping = new Map<string, Promise<void>>()

  function readSource(ref: string) {
    return share('source', sources, ref, async () => {
      const saved = db.source(ref)
      if (saved) {
        count('sourceHits')
        return saved
      }
      const started = performance.now()
      const source = await services.fetchSource(ref).catch((error) => {
        log(
          'sefaria.failed',
          {
            ref,
            durationMs: elapsed(started),
            ...errorFields(error),
          },
          ref.includes('_on_') ? 'warn' : 'error',
        )
        throw error
      })
      log('sefaria.fetched', {
        ref,
        durationMs: elapsed(started),
        segments: source.text.length,
      })
      db.saveSource(source)
      return source
    })
  }

  // Neighbours can share a sugya. Re-read known ranges after earlier mappings
  // in this tractate commit, without holding a DB transaction over the network.
  async function ensureMapped(page: SourcePage) {
    const book = page.ref.split('.')[0]
    const previous = mapping.get(book) ?? Promise.resolve()
    const task = previous
      .catch(() => {})
      .then(async () => {
        const fresh = await discover(
          page,
          db.topics,
          readSource,
          services.mapTopics,
        )
        db.saveTopics(fresh)
      })
    mapping.set(book, task)
    try {
      await task
    } finally {
      if (mapping.get(book) === task) mapping.delete(book)
    }
  }

  function readPage(ref: string, savedOnly = false) {
    const request = savedOnly ? 'saved:' + ref : ref
    return share('page', requests, request, async () => {
      const page = await readSource(ref)
      const complete = (topics: PageTopic[]) =>
        topics.reduce((n, t) => n + t.end - t.start + 1, 0) === page.text.length
      let topics = db.topics(ref)
      summarize({
        topicsCache: complete(topics)
          ? 'hit'
          : topics.length
            ? 'partial'
            : 'miss',
      })
      let warning
      if (!savedOnly && !complete(topics) && services.canGenerate) {
        try {
          await ensureMapped(page)
        } catch (error) {
          log('mapping.failed', { ref, ...errorFields(error) }, 'warn')
          warning = 'לא הצלחתי לזהות את כל הסוגיות בעמוד.'
        }
        topics = db.topics(ref)
      }
      return { ...page, topics, incomplete: !complete(topics), warning }
    })
  }

  async function readLesson(ref: string, start: number, savedOnly = false) {
    const matches = (t: PageTopic) => t.start === start
    const topic =
      db.topics(ref).find(matches) ??
      (savedOnly ? undefined : (await readPage(ref)).topics.find(matches))
    if (!topic) return
    const key = keyOf(topic)
    const request = savedOnly ? 'saved:' + key : key
    return share('lesson', lessons, request, async () => {
      const saved = db.lesson(key)
      summarize({
        lessonCache: saved ? 'hit' : 'miss',
      })
      if (savedOnly && !saved) return
      const sources = await excerpts(topic.parts, readSource)
      const lines = sources.flatMap((p) => p.text)
      const range = { title: topic.title, start: 1, end: lines.length }
      const previous = saved && {
        ...validateLesson(saved, range),
        aids: saved.aids ?? [],
        sources,
      }
      if (
        previous &&
        (!services.canGenerate || (saved?.aids && !saved.retryAids))
      )
        return previous
      // Let the reader display cached prose, but allow the next explicit
      // lesson request to retry missing commentary.
      if (savedOnly && previous) return { ...previous, incomplete: true }
      if (!services.canGenerate) throw Error('No model configured')
      const { aids, retry } = await readCommentaries(topic.parts, readSource)
      const credits = aids.map((aid) => aid.source)
      summarize({ aidPages: credits.length, retryAids: retry })

      // An older or partially enriched lesson only needs new prose when
      // additional commentary actually became available.
      if (previous && saved && credits.length <= previous.aids.length) {
        if (!retry && credits.length === previous.aids.length)
          db.saveLesson(key, {
            ...saved,
            aids: previous.aids,
            retryAids: false,
          })
        return previous
      }
      try {
        const lesson = validateLesson(
          await services.explain(
            sources.map((p) => p.ref).join(' → '),
            lines,
            range,
            await precedingContext(sources[0], readSource),
            aids,
            previous?.rows,
          ),
          range,
        )
        db.saveLesson(key, { ...lesson, aids: credits, retryAids: retry })
        return { ...lesson, aids: credits, sources }
      } catch (error) {
        if (!previous) throw error
        log('lesson.refreshFailed', { ref, ...errorFields(error) }, 'warn')
        return previous
      }
    })
  }

  return { readPage, readLesson }
}
