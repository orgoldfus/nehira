import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TopicList } from '../src/main.tsx'

test('the topic list links to the lesson without a page-level Sefaria link', () => {
  const part = { ref: 'Berakhot.2a', start: 1, end: 1 }
  const page = {
    ref: part.ref,
    edition: '',
    license: '',
    text: ['מאימתי'],
    topics: [{ ...part, title: 'זמן קריאת שמע', parts: [part] }],
    incomplete: false,
  }
  const html = renderToStaticMarkup(
    <TopicList page={page} saved={[]} persist={() => {}} reload={() => {}} />,
  )
  expect(html).toContain('סוגיות בעמוד')
  expect(html).toContain('href="#Berakhot.2a/1"')
  expect(html).not.toContain('sefaria.org')
})
