import { expect, mock, onTestFinished, test } from 'bun:test'
import { serve } from '../server/index.ts'

const page = {
  ref: 'Berakhot.2a',
  edition: '',
  license: '',
  text: ['מאימתי'],
  topics: [],
  incomplete: true,
}

function start() {
  const readPage = mock(async () => page)
  const readLesson = mock(async () => undefined)
  const server = serve({ readPage, readLesson }, 0, true)
  onTestFinished(() => server.stop(true))
  function get(path: string, init?: RequestInit) {
    return fetch(new URL(path, server.url), init)
  }
  return { url: server.url, get, readPage, readLesson }
}

test('only local, valid API requests reach the library', async () => {
  const { get, readPage, readLesson } = start()
  const path = '/api/page/' + page.ref
  const blocked: HeadersInit[] = [
    { host: 'outside.example' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
  ]
  for (const headers of blocked) {
    expect((await get(path, { headers })).status).toBe(403)
  }
  expect((await get(path, { method: 'POST' })).status).toBe(404)
  for (const url of [
    '/api/page/Other.2a',
    '/api/lesson/Berakhot.2a/1000',
    '/api/nope',
  ]) {
    expect((await get(url)).status).toBe(404)
  }
  expect(readPage).not.toHaveBeenCalled()
  expect(readLesson).not.toHaveBeenCalled()

  const response = await get(path, {
    headers: { 'sec-fetch-site': 'same-origin' },
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.get('x-request-id')).toBeTruthy()
  expect(await response.json()).toEqual(page)
  expect(readPage).toHaveBeenCalledWith(page.ref)
  expect((await get('/api/lesson/Berakhot.2a/1')).status).toBe(404)
  expect(readLesson).toHaveBeenCalledWith(page.ref, 1)
})

test.skipIf(process.platform !== 'darwin' && !Bun.which('google-chrome'))(
  'the topic list shows its heading without a Sefaria link',
  async () => {
    const { url } = start()
    await using view = new Bun.WebView({
      backend: process.platform === 'darwin' ? 'webkit' : 'chrome',
    })
    await view.navigate(`${url}#${page.ref}/0`)
    await view.scrollTo('main h2')
    expect(
      await view.evaluate('document.querySelector("main h2").textContent'),
    ).toBe('סוגיות בעמוד')
    expect(
      await view.evaluate(
        `document.querySelectorAll('main a[href*="sefaria.org"]').length`,
      ),
    ).toBe(0)
  },
)

test('link previews can read the Hebrew card without running the app', async () => {
  const { get, readPage, readLesson } = start()
  const tags = new Map<string, string>()
  await new HTMLRewriter()
    .on('head meta[content]', {
      element(tag) {
        const key = tag.getAttribute('property') ?? tag.getAttribute('name')
        if (key) tags.set(key, tag.getAttribute('content')!)
      },
    })
    .transform(await get('/'))
    .text()

  expect(tags.get('og:locale')).toBe('he_IL')
  expect(tags.get('og:title')).toContain('נהירא')
  expect(tags.get('og:description')).toBeTruthy()
  expect(tags.get('og:image:alt')).toBeTruthy()
  expect(tags.get('twitter:card')).toBe('summary_large_image')
  for (const key of ['title', 'description', 'image', 'image:alt']) {
    expect(tags.get('twitter:' + key)).toBe(tags.get('og:' + key))
  }

  const image = new URL(tags.get('og:image')!)
  expect(image.protocol).toBe('https:')
  expect(tags.get('og:url')).toBe(image.origin + '/')
  const response = await get(image.pathname)
  expect(response.status).toBe(200)
  expect(tags.get('og:image:type')).toBe(response.headers.get('content-type')!)
  const { width, height } = await new Bun.Image(
    await response.blob(),
  ).metadata()
  expect(tags.get('og:image:width')).toBe(String(width))
  expect(tags.get('og:image:height')).toBe(String(height))
  expect(readPage).not.toHaveBeenCalled()
  expect(readLesson).not.toHaveBeenCalled()
})

test('development serves the bundled app and public artwork only', async () => {
  const { get } = start()
  const html = await (await get('/')).text()
  expect(html).toContain('id="root"')
  const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1]
  expect(script).toBeTruthy()
  const client = await get(script!)
  expect(client.status).toBe(200)
  expect(client.headers.get('content-type')).toContain('javascript')
  expect(
    (await get('/tractates/Berakhot.webp')).headers.get('content-type'),
  ).toBe('image/webp')
  for (const path of [
    '/.env',
    '/.data/nehira.sqlite',
    '/.git/config',
    '/server/index.ts',
    '/package.json',
  ]) {
    expect((await get(path)).status, path).toBe(404)
  }
})
