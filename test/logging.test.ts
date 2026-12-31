import { expect, test, onTestFinished, vi } from 'bun:test'
import { openDatabase } from '../server/database.ts'
import { createLibrary } from '../server/library.ts'
import { serve } from '../server/index.ts'

test('API logs correlate usage, cache hits and failures without logging private content', async () => {
  const logs: string[] = []
  for (const method of ['log', 'warn', 'error'] as const)
    vi.spyOn(console, method).mockImplementation((line: string) => {
      logs.push(line)
    })
  vi.stubEnv('OPENAI_API_KEY', 'sk-private-test')
  onTestFinished(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
  const db = openDatabase(':memory:')
  onTestFinished(db.close)
  const ref = 'Shabbat.8a'
  db.saveSource({
    ref,
    text: ['מתני׳ private-source', 'private-source'],
    edition: '',
    license: '',
  })
  db.saveTopics(
    [1, 2].map((start) => ({
      title: 'private-title',
      parts: [{ ref, start, end: start }],
    })),
  )
  const library = createLibrary(db)
  const request = globalThis.fetch
  let calls = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (String(url).includes('www.sefaria.org')) {
      const text = String(url).includes('Rashi_on_')
        ? [['private-rashi'], []]
        : ['private-steinsaltz', '']
      return Response.json({
        versions: [
          { language: 'he', text, versionTitle: 'test', license: 'test' },
        ],
      })
    }
    const diagram = JSON.parse(
      String(init.body),
    ).text.format.schema.required.includes('rows')
    if (++calls > 2 && !diagram)
      return Response.json(
        { error: { code: 'rate_limit_exceeded', message: 'private-error' } },
        { status: 429 },
      )
    return Response.json({
      status: 'completed',
      usage: {
        input_tokens: 30,
        input_tokens_details: { cached_tokens: 10 },
        output_tokens: 20,
        output_tokens_details: { reasoning_tokens: 5 },
        total_tokens: 50,
      },
      output: [
        {
          type: 'message',
          role: 'assistant',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                summary: 'private-result',
                expanded: [
                  'private-intro',
                  'private-discussion',
                  'private-end',
                ].map((heading) => ({ heading, body: 'private-text' })),
                rows: [
                  [
                    {
                      source: 1,
                      title: 'title',
                      detail: 'detail',
                      label: 'label',
                    },
                  ],
                ],
              }),
            },
          ],
        },
      ],
    })
  })
  const server = serve(library, 0, true)
  onTestFinished(() => server.stop(true))
  const read = (start: number) =>
    request(
      new URL(
        '/api/lesson/' + ref + '/' + start + '?secret=private-query',
        server.url,
      ),
      { headers: { authorization: 'Bearer private-auth' } },
    )
  const first = await read(1)
  const [cached, failed] = await Promise.all([read(1), read(2)])
  expect([first.status, cached.status, failed.status]).toStrictEqual([
    200, 200, 502,
  ])
  expect(calls).toBe(4)
  expect(logs.join('')).not.toMatch(/private-|instructions|Bearer/)
  function event(response: Response, name: string, operation?: string) {
    const id = response.headers.get('x-request-id')
    expect(id).toBeTruthy()
    const matches = logs
      .map((line) => JSON.parse(line))
      .filter(
        (entry) =>
          entry.requestId === id &&
          entry.event === name &&
          (!operation || entry.operation === operation),
      )
    expect(matches.length, name).toBe(1)
    return matches[0]
  }
  const usage = event(first, 'openai.finished', 'explain')
  expect(event(first, 'openai.finished', 'diagram').totalTokens).toBe(50)
  expect(usage.operation).toBe('explain')
  expect(usage.cachedInputTokens).toBe(10)
  expect(usage.reasoningTokens).toBe(5)
  const generated = event(first, 'request.finished')
  expect(generated.totalTokens).toBe(100)
  expect(generated.lessonCache).toBe('miss')
  expect(generated.openaiCalls).toBe(2)
  const hit = event(cached, 'request.finished')
  expect(hit.lessonCache).toBe('hit')
  expect(hit.openaiCalls).toBe(0)
  expect(hit.sourceHits).toBe(1)
  expect(hit.durationMs >= 0).toBeTruthy()
  expect(event(failed, 'request.finished').status).toBe(502)
  const error = event(failed, 'openai.failed')
  expect(error.upstreamStatus).toBe(429)
  expect(error.code).toBe('rate_limit_exceeded')
})
