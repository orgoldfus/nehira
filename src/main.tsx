import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpLeft,
  CircleHelp,
  X,
  Trash2,
  LibraryBig,
  RefreshCw,
} from 'lucide-react'
import '@fontsource-variable/frank-ruhl-libre'
import '@fontsource-variable/heebo'
import '@fontsource/noto-serif-hebrew/hebrew-400.css'
import './style.css'
import {
  opening,
  citation,
  continuation,
  type GuideLesson,
  topicAt,
  locationOf,
  pages,
  sourceUrl,
  type Page,
  type Step,
  type PageTopic,
} from './study.ts'
import { BookPicker, ProjectCredit } from './Picker.tsx'
import { Diagram } from './Diagram.tsx'
import { StudyMode, StudyLink, StudyNavigation } from './StudyMode.tsx'
import { DafPane, useWide } from './daf/Split.tsx'
import {
  atStep,
  dafLink,
  lessonGuide,
  readerRoute,
  readerOrdinal,
  type Guide,
  type Position,
  readerLink,
  splitLink,
  splitPosition,
  stepAddress,
} from './daf/guide.ts'
import { route } from './navigation.ts'

function go(ref: string, start = 0) {
  location.hash = ref + '/' + start
}

function useLoad<T>(path: string, savedOnly = false) {
  const [result, set] = useState<{
    path: string
    data?: T
    error?: string
    partial?: boolean
  }>({
    path: '',
  })
  const [retry, count] = useState(0)
  // A background miss or partial mapping must not prevent an explicit
  // request from loading the full discussion.
  const current = result.path === path && (savedOnly || !result.partial)
  const loaded = current && !!result.data
  useEffect(() => {
    if (!path || loaded) return
    const abort = new AbortController()
    fetch(path + (savedOnly ? '?saved' : ''), { signal: abort.signal })
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw Error(data.error || 'אירעה שגיאה בטעינה')
        if (!abort.signal.aborted)
          set({ path, data, partial: savedOnly && data.incomplete })
      })
      .catch((err) => {
        if (!abort.signal.aborted)
          set({
            path,
            partial: savedOnly,
            error:
              err instanceof SyntaxError ? 'אירעה שגיאה בטעינה' : err.message,
          })
      })
    return () => abort.abort()
  }, [path, retry, savedOnly, loaded])
  return {
    ...(current ? result : {}),
    reload: () => {
      set({ path: '' })
      count((n) => n + 1)
    },
  }
}

function Header({ open }: { open: (name: 'help' | 'saved') => void }) {
  return (
    <header>
      <div className="top">
        <a className="brand" href="#" aria-label="נהירא – בחירת מסכת">
          <img src="/book.svg" alt="" />
          <svg className="wordmark" viewBox="0 0 2260 876" aria-hidden="true">
            <use href="/nehira.svg#wordmark" />
          </svg>
        </a>
        <div className="utilities">
          <button onClick={() => open('saved')}>
            <Bookmark />
            שמורים
          </button>
          <button aria-label="עזרה" title="עזרה" onClick={() => open('help')}>
            <CircleHelp />
          </button>
        </div>
      </div>
    </header>
  )
}

type Saved = { ref: string; start: number; title: string }
function getSaved(): Saved[] {
  try {
    return JSON.parse(localStorage.getItem('nehira-saved') || '[]')
  } catch {
    return []
  }
}
function Dialog({
  children,
  close,
}: {
  children: ReactNode
  close: () => void
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = el.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-labelledby="dialog-title"
      ref={el}
      onCancel={(e) => {
        e.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <section>
        <button className="close" aria-label="סגירה" onClick={close}>
          <X />
        </button>
        {children}
      </section>
    </dialog>
  )
}
function Status({
  error,
  reload,
  pageRef,
  children,
}: {
  error?: string
  reload: () => void
  pageRef?: string
  children: ReactNode
}) {
  if (!error) {
    const page = pageRef && locationOf(pageRef)
    return (
      <div className={page ? 'loading loading-page' : 'loading'} role="status">
        <div className="loading-art" aria-hidden="true">
          {page && (
            <img
              className="loading-scene"
              src={'/tractates/' + page.book + '.webp'}
              alt=""
            />
          )}
        </div>
        {page && <strong>{page.caption}</strong>}
        <span>{children}</span>
      </div>
    )
  }
  return (
    <div className="status" role="status">
      {error}
      <button onClick={reload}>
        <RefreshCw />
        ניסיון חוזר
      </button>
    </div>
  )
}
type Bookmarks = {
  saved: Saved[]
  persist: (items: Saved[]) => void
}

function SaveTopic({
  pageRef,
  topic,
  saved,
  persist,
}: Bookmarks & { pageRef: string; topic: PageTopic }) {
  const matches = (s: Saved) =>
    topic.parts.some(
      (part) =>
        part.ref === s.ref && s.start >= part.start && s.start <= part.end,
    )
  const marked = saved.some(matches)
  const label = marked ? 'הסרה מהשמורים' : 'שמירה'
  return (
    <button
      className="save"
      aria-label={label + ' של הסוגיה ' + topic.title}
      title={label}
      aria-pressed={marked}
      onClick={() =>
        persist(
          marked
            ? saved.filter((s) => !matches(s))
            : [
                { ref: pageRef, start: topic.start, title: topic.title },
                ...saved,
              ],
        )
      }
    >
      <Bookmark fill={marked ? 'currentColor' : 'none'} />
    </button>
  )
}

type StudyPosition = ReturnType<typeof splitPosition> & {
  steps: Guide['steps']
  follow: (segment: number, ordinal?: number, ref?: string) => void
}

function LessonPage({
  result,
  position,
  split,
  page,
  topic,
  resume,
  saved,
  persist,
}: Bookmarks & {
  result: ReturnType<typeof useLoad<GuideLesson>>
  position: StudyPosition
  split: boolean
  page: Page
  topic: PageTopic
  resume: boolean
}) {
  const { data: lesson, error, reload } = result
  const [selected, show] = useState<Step | null>(null)
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [])
  const first = locationOf(topic.parts[0].ref)
  const last = locationOf(topic.parts.at(-1)!.ref)
  const source = selected && lesson && citation(lesson.sources, selected.source)
  const { steps } = position
  const active = split || resume ? position.step : undefined
  const daf = selected && lesson && readerLink(lesson, selected)
  const readerStep = resume ? active : steps[0]?.step
  const switchHref = lesson && readerStep && readerLink(lesson, readerStep)
  const allSteps = lesson?.rows.flat() ?? []
  const current = active ? allSteps.indexOf(active) : -1
  function followStep(step: Step) {
    if (!lesson) return
    const address = stepAddress(lesson, step)
    const start = topic.parts.find((part) => part.ref === address.ref)!.start
    position.follow(start, address.ordinal, address.ref)
  }
  useLayoutEffect(() => {
    if (split) show(null)
    const node = main.current?.querySelector('.node[aria-current=step]')
    if (!node) return
    if (!split) {
      node.scrollIntoView({ block: 'center' })
      return
    }
    const reveal = () => node.scrollIntoView({ block: 'nearest' })
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(main.current!.querySelector('.lesson-content')!)
    return () => observer.disconnect()
  }, [active, split])
  const materials = lesson && (
    <>
      <details className="lesson-panel expanded">
        <summary>
          הסבר מורחב לסוגיה <ChevronDown aria-hidden="true" />
        </summary>
        <div className="expanded-text">
          {lesson.expanded.map(({ heading, body }, index) => (
            <section key={index}>
              <h2>{heading}</h2>
              <p>{body}</p>
            </section>
          ))}
          {!!lesson.aids?.length && (
            <footer>
              מקורות עזר לסיכום ולהסבר
              {lesson.aids.map(({ ref, name, page, edition, license }) => (
                <div key={ref}>
                  <a href={sourceUrl(ref)} target="_blank" rel="noreferrer">
                    {name} על {locationOf(page).caption}
                  </a>
                  {' · '}
                  {edition} {license && <bdi>({license})</bdi>}
                </div>
              ))}
            </footer>
          )}
        </div>
      </details>
      <details className="lesson-panel full-source">
        <summary>
          לשון הסוגיה המלאה <ChevronDown aria-hidden="true" />
        </summary>
        {lesson.sources.map((part) => (
          <section key={part.ref}>
            <a
              href={sourceUrl(part.ref + '.' + part.start)}
              target="_blank"
              rel="noreferrer"
            >
              {locationOf(part.ref).caption} <ArrowUpLeft />
            </a>
            {part.text.map((line, i) => (
              <p key={part.start + i}>{line}</p>
            ))}
            <footer>
              {part.edition} ({part.license})
            </footer>
          </section>
        ))}
      </details>
    </>
  )
  return (
    <main
      className="lesson-page"
      ref={main}
      tabIndex={-1}
      aria-labelledby="lesson-title"
    >
      <div className="lesson-actions">
        <button
          className="back"
          onClick={() => {
            if (history.state?.fromList) history.back()
            else location.replace('#' + page.ref + '/0')
          }}
        >
          <ChevronRight />
          חזרה לסוגיות
        </button>
        {!split && (
          <StudyMode
            active="lesson"
            href={switchHref || dafLink(page.ref, position.segment)}
          />
        )}
        <SaveTopic
          pageRef={page.ref}
          topic={topic}
          saved={saved}
          persist={persist}
        />
      </div>
      <div className="lesson-content">
        <div className="lesson-text">
          <div className="trail">
            {first.caption}
            {topic.parts.length > 1 && ' – ' + last.amudLabel}
          </div>
          <h1 id="lesson-title">{topic.title}</h1>
          {lesson && !split && <p>{lesson.summary}</p>}
        </div>
        {lesson ? (
          <>
            {split ? (
              <details className="lesson-more">
                <summary>
                  סיכום, הסבר ומקורות <ChevronDown />
                </summary>
                <p>{lesson.summary}</p>
                {materials}
              </details>
            ) : (
              materials
            )}
            {split && <div className="diagram-heading">תרשים הסוגיה</div>}
            <Diagram
              lesson={lesson}
              current={(s) => s === active}
              show={(s) => {
                if (split || steps.some((entry) => entry.step === s))
                  followStep(s)
                if (!split) show(s)
              }}
            />
            <footer>
              ההסבר נוצר בעזרת בינה מלאכותית. כדאי לבדוק אותו מול המקור.
            </footer>
          </>
        ) : (
          <Status error={error} reload={reload}>
            מכין סיכום, הסבר ותרשים…
          </Status>
        )}
      </div>
      {split && lesson && (
        <section className="step-explanation" aria-label="הסבר השלב">
          {active && current >= 0 ? (
            <>
              <nav aria-label="מעבר בין שלבים">
                <button
                  disabled={!current}
                  onClick={() => followStep(allSteps[current - 1])}
                >
                  <ChevronRight />
                  השלב הקודם
                </button>
                <span>
                  שלב {current + 1} מתוך {allSteps.length}
                </span>
                <button
                  disabled={current + 1 === allSteps.length}
                  onClick={() => followStep(allSteps[current + 1])}
                >
                  השלב הבא
                  <ChevronLeft />
                </button>
              </nav>
              <div key={current} aria-live="polite">
                <strong>
                  {active.label} · {active.title}
                </strong>
                <p>{active.detail}</p>
                <details>
                  <summary>לשון הגמרא</summary>
                  <blockquote>
                    {citation(lesson.sources, active.source).text}
                  </blockquote>
                  <a
                    href={sourceUrl(page.ref + '.' + position.segment)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    קטע {position.segment} בספריא <ArrowUpLeft />
                  </a>
                </details>
              </div>
            </>
          ) : (
            <p>אין שלב בתרשים שמפנה ישירות לקטע הזה.</p>
          )}
        </section>
      )}
      {selected && source && (
        <Dialog close={() => show(null)}>
          <div className="trail">{selected.label}</div>
          <h2 id="dialog-title">{selected.title}</h2>
          <p>{selected.detail}</p>
          <blockquote>{source.text}</blockquote>
          {daf && !split && (
            <StudyLink className="show-daf" href={daf}>
              <BookOpen /> הצגה בצורת הדף
            </StudyLink>
          )}
          <a
            target="_blank"
            rel="noreferrer"
            href={sourceUrl(source.ref + '.' + source.segment)}
          >
            {locationOf(source.ref).caption}, קטע {source.segment} בספריא{' '}
            <ArrowUpLeft />
          </a>
        </Dialog>
      )}
    </main>
  )
}

export function TopicList({
  page,
  resume,
  saved,
  persist,
  reload,
}: Bookmarks & {
  page: Page
  resume?: number
  reload: () => void
}) {
  const wide = useWide()
  const { book, caption } = locationOf(page.ref)
  const segment = resume && resume <= page.text.length ? resume : undefined
  const active = segment && topicAt(page.topics, segment)
  const refs = pages(book)
  const index = refs.indexOf(page.ref)
  const previous = refs[index - 1]
  const following = refs[index + 1]
  useLayoutEffect(() => {
    const { scrollTop, selected } = history.state ?? {}
    if (selected) {
      window.scrollTo(0, scrollTop)
      document
        .getElementById('topic-' + selected)
        ?.focus({ preventScroll: true })
    }
  }, [])
  function explain(e: React.MouseEvent<HTMLAnchorElement>, t: PageTopic) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0)
      return
    e.preventDefault()
    history.replaceState({ scrollTop: window.scrollY, selected: t.start }, '')
    go(page.ref, t.start)
    history.replaceState({ fromList: true }, '')
  }
  return (
    <main className="topic-list">
      {!wide && <StudyMode active="lesson" href={dafLink(page.ref, segment)} />}
      <div className="pager">
        <button
          aria-label="לעמוד הקודם"
          disabled={!previous}
          onClick={() => go(previous)}
        >
          <ChevronRight />
        </button>
        <h1>
          <a href={'#pick/' + page.ref} title="בחירת דף ועמוד">
            {caption}
            <ChevronDown />
          </a>
        </h1>
        <button
          aria-label="לעמוד הבא"
          disabled={!following}
          onClick={() => go(following)}
        >
          <ChevronLeft />
        </button>
      </div>
      <h2 className="topic-heading">סוגיות בעמוד</h2>
      {page.incomplete && (
        <div className="notice" role="status">
          {page.warning ? (
            <>
              {page.warning}
              <button onClick={reload}>
                <RefreshCw />
                ניסיון חוזר
              </button>
            </>
          ) : page.topics.length ? (
            'מציג רק את הסוגיות שכבר מופו.'
          ) : (
            'עדיין אין מיפוי סוגיות לעמוד הזה.'
          )}
        </div>
      )}
      {page.topics.length > 0 && (
        <ul aria-label="סוגיות בעמוד">
          {page.topics.map((t) => {
            const note = continuation(t, page.ref)
            return (
              <li key={t.start}>
                <SaveTopic
                  pageRef={page.ref}
                  topic={t}
                  saved={saved}
                  persist={persist}
                />
                <a
                  className="topic-row"
                  aria-current={active === t ? 'location' : undefined}
                  id={'topic-' + t.start}
                  href={'#' + page.ref + '/' + t.start}
                  onClick={(e) => explain(e, t)}
                >
                  <span>
                    <strong>{t.title}</strong>
                    {note && <span className="continuation">{note}</span>}
                    <small>{opening(page.text[t.start - 1] ?? '')}</small>
                  </span>
                  <ChevronLeft />
                </a>
              </li>
            )
          })}
        </ul>
      )}
      <footer>
        {page.edition} ({page.license})
      </footer>
    </main>
  )
}

function studyLocation() {
  const reader =
    location.pathname === '/daf/index.html' && readerRoute(location.search)
  if (reader) return { ...reader, daf: true }
  return { ...route(location.hash), daf: false }
}

function App() {
  const [at, setAt] = useState(studyLocation)
  const split = useWide() && !!at.ref
  const reading = at.daf && !split
  const [picker, showPicker] = useState(false)
  const savedOnly = reading && !at.resume && !picker
  const [modal, open] = useState<'help' | 'saved' | null>(null)
  const [saved, update] = useState<Saved[]>(getSaved)
  const {
    data: page,
    error,
    reload,
  } = useLoad<Page>(at.ref ? '/api/page/' + at.ref : '', savedOnly)
  // Older bookmarks may point to a segment inside the current topic.
  const topic = page && topicAt(page.topics, at.start)
  const result = useLoad<GuideLesson>(
    topic ? '/api/lesson/' + at.ref + '/' + topic.start : '',
    savedOnly,
  )
  const guide =
    topic && result.data ? lessonGuide(at.ref, topic, result.data) : undefined
  const steps = guide?.steps ?? []
  const segment = at.start || at.resume || 1
  const ordinal = at.start
    ? readerOrdinal(steps, at.resume, reading ? at.start : undefined)
    : undefined
  const position = splitPosition(steps, segment, page?.text.length, ordinal)
  function follow(segment: number, ordinal?: number, ref = at.ref) {
    if (ref !== at.ref) {
      navigate(splitLink(ref, segment, ordinal))
      return
    }
    if (!at.start) {
      go(at.ref, segment)
      return
    }
    if (segment === position.segment && !ordinal) return
    history.replaceState(history.state, '', splitLink(at.ref, segment, ordinal))
    setAt(studyLocation())
  }
  // Both modes share the current lesson, including the ordinal for parallel steps.
  const selection: Position =
    !split && guide && ordinal
      ? atStep(guide, ordinal - 1)
      : { index: position.segment - 1 }
  function navigate(href: string) {
    history.pushState(null, '', href)
    setAt(studyLocation())
    open(null)
    showPicker(false)
  }
  function select(next: Position) {
    if (split) return follow(next.index + 1)
    history.replaceState(
      history.state,
      '',
      dafLink(
        at.ref,
        next.index + 1,
        next.step === undefined ? undefined : next.step + 1,
      ),
    )
    setAt(studyLocation())
  }
  useLayoutEffect(() => {
    if (split && at.daf) {
      showPicker(false)
      history.replaceState(
        history.state,
        '',
        splitLink(at.ref, at.start, at.resume),
      )
      setAt(studyLocation())
    }
  }, [split, at])
  useEffect(() => {
    document.title =
      (topic ? topic.title + ' · ' : '') +
      (at.ref
        ? locationOf(at.ref).caption
        : at.pick
          ? 'מסכת ' + locationOf(at.pick).name
          : 'בחירת מסכת') +
      ' | נהירא'
  }, [at.ref, at.pick, topic])
  useLayoutEffect(() => {
    window.scrollTo({ top: 0 })
  }, [at.ref, at.pick])
  useEffect(() => {
    const read = () => {
      setAt(studyLocation())
      open(null)
      showPicker(false)
    }
    window.addEventListener('hashchange', read)
    window.addEventListener('popstate', read)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('popstate', read)
    }
  }, [])
  function persist(next: Saved[]) {
    update(next)
    try {
      localStorage.setItem('nehira-saved', JSON.stringify(next))
    } catch {
      /* Session only */
    }
  }
  return (
    <StudyNavigation.Provider value={navigate}>
      <Header open={open} />
      {at.ref && (
        <DafPane
          key={at.ref}
          pageRef={at.ref}
          page={page}
          pageError={!!error}
          pane={split}
          visible={reading || split}
          picker={picker}
          showPicker={showPicker}
          selection={selection}
          select={select}
          available={guide}
          failed={
            !!error ||
            !!result.error ||
            (!!page && !topic) ||
            (!!result.data && !guide)
          }
          retry={topic ? result.reload : reload}
        />
      )}
      {reading ? null : !at.ref ? (
        <BookPicker key={at.pick} initialRef={at.pick} />
      ) : page && topic ? (
        <LessonPage
          key={page.ref + '/' + topic.start}
          result={result}
          split={split}
          position={{ ...position, steps, follow }}
          page={page}
          topic={topic}
          resume={!!at.resume || at.start !== topic.start}
          saved={saved}
          persist={persist}
        />
      ) : page ? (
        <TopicList
          key={page.ref}
          resume={at.resume}
          page={page}
          saved={saved}
          persist={persist}
          reload={reload}
        />
      ) : (
        <Status error={error} reload={reload} pageRef={at.ref}>
          מכין את רשימת הסוגיות…
        </Status>
      )}
      {modal && (
        <Dialog close={() => open(null)}>
          {modal === 'help' ? (
            <>
              <h2 id="dialog-title">איך לומדים בנהירא?</h2>
              <p>
                בחרו מסכת, דף ועמוד. מצאו את הסוגיה לפי הכותרת ומילות הפתיחה בדף
                שלפניכם. לחצו עליה לסיכום ולתרשים המהלך. פתחו את ״הסבר מורחב
                לסוגיה״ כדי להכיר את הרקע ולהבין איך התפתח הדיון. לחיצה על שלב
                בתרשים תציג הסבר ואת לשון הגמרא. במסך רחב דף הגמרא מוצג לצד
                התרשים. בטלפון אפשר לעבור ביניהם בעזרת הבורר שבראש המסך.
              </p>
              <p>
                סוגיה שנמשכת בין עמודים מופיעה בכל אחד מהם. ההסבר והתרשים מקיפים
                את כל המהלך. ״לשון הסוגיה המלאה״ מציגה את המקור לפי סדר העמודים.
                הסימניות נשמרות בדפדפן הזה.
              </p>
              <ProjectCredit />
            </>
          ) : (
            <>
              <h2 id="dialog-title">סוגיות שמורות</h2>
              {!saved.length && (
                <p>
                  עדיין אין סוגיות שמורות. לחצו על הסימנייה ליד כותרת הסוגיה כדי
                  לחזור אליה בהמשך.
                </p>
              )}
              {saved.map((s) => (
                <div key={s.ref + s.start} className="saved">
                  <button
                    onClick={() => {
                      go(s.ref, s.start)
                      open(null)
                    }}
                  >
                    <LibraryBig />
                    {locationOf(s.ref).caption} · {s.title}
                  </button>
                  <button
                    aria-label="הסרה"
                    onClick={() => persist(saved.filter((t) => s !== t))}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </>
          )}
        </Dialog>
      )}
    </StudyNavigation.Provider>
  )
}
if (typeof document !== 'undefined')
  createRoot(document.getElementById('root')!).render(<App />)
