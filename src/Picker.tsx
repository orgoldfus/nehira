import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  BookOpen,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Search,
  X,
} from 'lucide-react'
import { hebrew, locationOf, pages } from './study.ts'
import { changeDaf, filterBooks } from './navigation.ts'
import './BookPicker.css'
import { StudyLink } from './StudyMode.tsx'
import { dafLink } from './daf/guide.ts'

const compact = globalThis.window?.matchMedia('(max-width: 650px)')

function subscribeToWidth(update: () => void) {
  compact.addEventListener('change', update)
  return () => compact.removeEventListener('change', update)
}

type PageChoice = {
  draft: string
  setDraft: (ref: string) => void
}

export function BookPicker({ initialRef }: { initialRef: string }) {
  const mobile = useSyncExternalStore(subscribeToWidth, () => compact.matches)
  const [draft, setDraft] = useState(initialRef)
  if (mobile) return <MobileBookPicker draft={draft} setDraft={setDraft} />
  if (!draft) return <BookIndex />

  const { name } = locationOf(draft)
  return (
    <main className="picker">
      <a
        className="back"
        href="#"
        onClick={initialRef ? undefined : () => setDraft('')}
      >
        <ChevronRight />
        כל המסכתות
      </a>
      <h1>מסכת {name}</h1>
      <PageForm draft={draft} setDraft={setDraft} />
    </main>
  )
}

function StudyQuestion() {
  return (
    <h1 className="study-question">
      <img src="/study-question.svg" alt="מה נלמד היום?" />
    </h1>
  )
}

export function ProjectCredit() {
  return <footer>נהירא נבנה על ידי אור גולדפוס</footer>
}

function HomeCredits() {
  return (
    <>
      <HandwritingCredit />
      <ProjectCredit />
    </>
  )
}

function HandwritingCredit() {
  return (
    <aside className="font-credit" aria-labelledby="handwriting-title">
      <h2 id="handwriting-title">בכתב ידם</h2>
      <p>
        בנהירא שולבו גופנים המבוססים על כתב ידם של שני לוחמים שנפלו במלחמת
        ״חרבות ברזל״.
      </p>
      <div>
        <a
          href="https://www.ot-hayim.co.il/fonts/eitan-rosenzweig/"
          target="_blank"
          rel="noreferrer"
        >
          איתן דב רוזנצוויג ז״ל
        </a>{' '}
        <span>
          (הלוגו <img src="/nehira.svg" alt="נהירא" />)
        </span>
      </div>
      <div>
        <a
          href="https://www.ot-hayim.co.il/fonts/avi-goldberg/"
          target="_blank"
          rel="noreferrer"
        >
          הרב אבי גולדברג ז״ל
        </a>{' '}
        <span>
          (
          <img
            className="question-sample"
            src="/study-question.svg"
            alt="מה נלמד היום?"
          />
          )
        </span>
      </div>
      <p>
        את הגופנים עיצב אוריה בן דוד במסגרת מיזם ההנצחה ״
        <a href="https://www.ot-hayim.co.il/" target="_blank" rel="noreferrer">
          אות.חיים
        </a>
        ״.
      </p>
      <figure>
        <blockquote>״כָּתְבֵם עַל־לוּחַ לִבֶּךָ״</blockquote>
        <figcaption>משלי ז׳, ג׳</figcaption>
      </figure>
    </aside>
  )
}

function BookIndex() {
  const [query, setQuery] = useState('')
  const groups = filterBooks(query)
  const first = groups[0]?.books[0]?.[0]
  return (
    <main className="index">
      <div className="index-head">
        <StudyQuestion />
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            if (first) location.hash = 'pick/' + first
          }}
        >
          <Search />
          <input
            type="search"
            placeholder="חיפוש מסכת"
            aria-label="חיפוש מסכת"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="ניקוי החיפוש"
              onClick={(e) => {
                setQuery('')
                e.currentTarget.form?.querySelector('input')?.focus()
              }}
            >
              <X />
            </button>
          )}
        </form>
      </div>
      {groups.map(({ name, art, books }) => (
        <section key={name} className="order" aria-label={'סדר ' + name}>
          <h2>
            <img src={'/tractates/' + art + '.webp'} alt="" />
            {name}
          </h2>
          <div>
            {books.map(([book, title]) => (
              <a key={book} href={'#pick/' + book}>
                {title}
              </a>
            ))}
          </div>
        </section>
      ))}
      {!first && (
        <p className="status" role="status">
          לא נמצאה מסכת בשם הזה.
        </p>
      )}
      {!query.trim() && <HomeCredits />}
    </main>
  )
}

function MobileBookPicker({ draft, setDraft }: PageChoice) {
  const [query, setQuery] = useState('')
  const books = filterBooks(query).flatMap((group) => group.books)
  const current = draft ? locationOf(draft) : null
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const selected = books[active]?.[0]

  useEffect(() => {
    if (!list.current) return
    if (active < 0) list.current.scrollTop = 0
    else list.current.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, query])

  function search(value: string) {
    setQuery(value)
    setActive(-1)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setActive(-1)
    if (current) setQuery('')
  }

  function choose(book: string) {
    if (current?.book !== book) setDraft(pages(book)[0])
    setQuery('')
    close()
    // Dismiss the keyboard or release the list toggle after a touch selection.
    const focused = document.activeElement
    if (
      focused instanceof HTMLElement &&
      input.current?.form?.contains(focused)
    )
      focused.blur()
  }

  return (
    <main className="book-picker">
      <StudyQuestion />
      <form
        role="search"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) close()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
            if (current) input.current?.select()
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            input.current?.focus()
            setOpen(true)
            const last = books.length - 1
            if (last < 0) return
            if (e.key === 'ArrowDown') setActive(Math.min(active + 1, last))
            else setActive(active < 0 ? last : Math.max(active - 1, 0))
          }
        }}
        onSubmit={(e) => {
          e.preventDefault()
          const book = selected ?? books[0]?.[0]
          if (book && (selected || query.trim())) choose(book)
          else setOpen(true)
        }}
      >
        <div className="book-field">
          {(!current || open) && <Search aria-hidden="true" />}
          <input
            ref={input}
            role="combobox"
            aria-label="בחירת מסכת"
            aria-expanded={open}
            aria-controls="book-list"
            aria-autocomplete="list"
            aria-activedescendant={selected}
            placeholder="בחרו או חפשו מסכת"
            autoComplete="off"
            enterKeyHint="search"
            value={!open && current ? (current.name ?? '') : query}
            onFocus={(e) => {
              if (current) e.currentTarget.select()
              else setOpen(true)
            }}
            onClick={() => setOpen(true)}
            onChange={(e) => search(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              aria-label="ניקוי החיפוש"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                search('')
                input.current?.focus()
              }}
            >
              <X />
            </button>
          ) : (
            <button
              type="button"
              aria-label={open ? 'סגירת הרשימה' : 'הצגת כל המסכתות'}
              aria-expanded={open}
              aria-controls="book-list"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                // Keep focus inside the form without opening the touch keyboard.
                e.currentTarget.focus()
                if (open) close()
                else setOpen(true)
              }}
            >
              <ChevronDown />
            </button>
          )}
        </div>
        <ul
          id="book-list"
          role="listbox"
          aria-label="מסכתות"
          ref={list}
          hidden={!open}
          onMouseDown={(e) => e.preventDefault()}
        >
          {open &&
            books.map(([book, title]) => (
              <li
                key={book}
                id={book}
                role="option"
                aria-selected={book === selected}
                onClick={() => choose(book)}
              >
                {title}
              </li>
            ))}
        </ul>
        {open && !books.length && <p role="status">לא נמצאה מסכת בשם הזה.</p>}
      </form>
      {draft && !open && <PageForm draft={draft} setDraft={setDraft} />}
      {!draft && !open && !query.trim() && <HomeCredits />}
    </main>
  )
}

function PageForm({ draft, setDraft }: PageChoice) {
  const { book, daf } = locationOf(draft)
  const options = pages(book)
  const numbers = [...new Set(options.map((p) => locationOf(p).daf))]
  return (
    <form
      className="page-form"
      onSubmit={(e) => {
        e.preventDefault()
        history.replaceState(null, '', '#pick/' + draft)
        location.hash = draft + '/0'
      }}
    >
      <img className="plate" src={'/tractates/' + book + '.webp'} alt="" />
      <label>
        דף
        <span className="select">
          <select
            aria-label="דף"
            value={daf}
            onChange={(e) => setDraft(changeDaf(draft, Number(e.target.value)))}
          >
            {numbers.map((n) => (
              <option key={n} value={n}>
                {hebrew(n)} ({n})
              </option>
            ))}
          </select>
          <ChevronDown />
        </span>
      </label>
      <fieldset>
        <legend>עמוד</legend>
        <div className="sides">
          {['a', 'b'].map((side, i) => {
            const page = book + '.' + daf + side
            return (
              <button
                type="button"
                key={page}
                aria-label={'עמוד ' + (i ? 'ב׳' : 'א׳')}
                aria-pressed={draft === page}
                disabled={!options.includes(page)}
                onClick={() => setDraft(page)}
              >
                {i ? 'ב׳' : 'א׳'}
              </button>
            )
          })}
        </div>
      </fieldset>
      <button className="primary">
        לרשימת הסוגיות <ArrowLeft />
      </button>
      <StudyLink className="open-daf" href={dafLink(draft)}>
        <BookOpen aria-hidden="true" /> לפתיחת דף הגמרא
      </StudyLink>
    </form>
  )
}
