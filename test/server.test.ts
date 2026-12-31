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
  return { get, readPage, readLesson }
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
