import { expect, mock, onTestFinished, test } from 'bun:test'
import { serve } from '../server/index.ts'
import { proxy } from '../server/railway.ts'

test('Railway accepts the public host and preserves API origin checks', async () => {
  const readLesson = mock(async () => undefined)
  const local = serve(
    {
      readLesson,
      readPage: async () => {
        throw Error()
      },
    },
    0,
    true,
  )
  const domain = 'nehira.example'
  const edge = proxy(local.url, domain, 0, '127.0.0.1')
  onTestFinished(() => {
    edge.stop(true)
    local.stop(true)
  })
  const url = new URL('/api/lesson/Berakhot.2a/1', edge.url)
  expect((await fetch(new URL('/healthz', edge.url))).status).toBe(200)
  for (const path of ['/', '/index.html']) {
    const home = await fetch(new URL(path, edge.url), {
      headers: { host: domain, 'x-forwarded-host': 'outside.example' },
    })
    const html = await home.text()
    expect(html).toContain('content="https://nehira.example/"')
    expect(
      html.match(/https:\/\/nehira\.example\/nehira-share\.jpg/g),
    ).toHaveLength(2)
  }
  for (const headers of [
    { host: 'outside.example' },
    { host: domain, origin: 'https://outside.example' },
    { host: domain, 'sec-fetch-site': 'cross-site' },
    { host: domain, 'sec-fetch-site': 'same-site' },
  ] as HeadersInit[]) {
    expect((await fetch(url, { headers })).status).toBe(403)
  }
  expect(readLesson).not.toHaveBeenCalled()
  const response = await fetch(url, {
    headers: { host: domain, 'sec-fetch-site': 'same-origin' },
  })
  expect(response.status).toBe(404)
  expect(response.headers.get('x-request-id')).toBeTruthy()
  expect(readLesson).toHaveBeenCalledWith('Berakhot.2a', 1, false)
})

test('the mobile prototype opens first while normal study and checks stay available', async () => {
  const host = 'review.example'
  const local = serve(
    {
      readPage: async () => {
        throw Error()
      },
      readLesson: async () => undefined,
    },
    0,
    true,
  )
  const edge = proxy(local.url, host, 0, '127.0.0.1', true)
  onTestFinished(() => {
    edge.stop(true)
    local.stop(true)
  })
  const response = await fetch(edge.url, {
    headers: { host },
    redirect: 'manual',
  })
  expect(response.status).toBe(302)
  expect(response.headers.get('location')).toBe(
    'https://review.example/daf/index.html',
  )
  expect(
    (await fetch(new URL('/index.html', edge.url), { headers: { host } }))
      .status,
  ).toBe(200)
  expect(
    (
      await fetch(edge.url, {
        headers: { host: 'outside.example' },
        redirect: 'manual',
      })
    ).status,
  ).toBe(403)
})
