import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { openDatabase } from '../server/database.ts'
import { createLibrary } from '../server/library.ts'
import { logRequest, summarize } from '../server/logging.ts'

test('API logs correlate usage, cache hits and failures without logging private content', async (t) => {
  const logs: string[] = []
  for (const method of ['log', 'warn', 'error'] as const)
    t.mock.method(console, method, (line: string) => logs.push(line))
  const key = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'sk-private-test'
  t.after(() => {
    if (key === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = key
  })
  const db = openDatabase(':memory:')
  t.after(db.close)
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
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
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
  const app = express()
  app.get('/api/:start', logRequest, async (req, res) => {
    summarize({ ref })
    try {
      await library.readLesson(ref, Number(req.params.start))
      res.sendStatus(200)
    } catch {
      res.sendStatus(502)
    }
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const read = (start: number) =>
    request(
      'http://127.0.0.1:' +
        address.port +
        '/api/' +
        start +
        '?secret=private-query',
      { headers: { authorization: 'Bearer private-auth' } },
    )
  const first = await read(1)
  const [cached, failed] = await Promise.all([read(1), read(2)])
  assert.deepEqual(
    [first.status, cached.status, failed.status],
    [200, 200, 502],
  )
  assert.equal(calls, 4)
  assert.doesNotMatch(logs.join(''), /private-|instructions|Bearer/)
  function event(response: Response, name: string, operation?: string) {
    const id = response.headers.get('x-request-id')
    assert.ok(id)
    const matches = logs
      .map((line) => JSON.parse(line))
      .filter(
        (entry) =>
          entry.requestId === id &&
          entry.event === name &&
          (!operation || entry.operation === operation),
      )
    assert.equal(matches.length, 1, name)
    return matches[0]
  }
  const usage = event(first, 'openai.finished', 'explain')
  assert.equal(event(first, 'openai.finished', 'diagram').totalTokens, 50)
  assert.equal(usage.operation, 'explain')
  assert.equal(usage.cachedInputTokens, 10)
  assert.equal(usage.reasoningTokens, 5)
  const generated = event(first, 'request.finished')
  assert.equal(generated.totalTokens, 100)
  assert.equal(generated.lessonCache, 'miss')
  assert.equal(generated.openaiCalls, 2)
  const hit = event(cached, 'request.finished')
  assert.equal(hit.lessonCache, 'hit')
  assert.equal(hit.openaiCalls, 0)
  assert.equal(hit.sourceHits, 1)
  assert.ok(hit.durationMs >= 0)
  assert.equal(event(failed, 'request.finished').status, 502)
  const error = event(failed, 'openai.failed')
  assert.equal(error.upstreamStatus, 429)
  assert.equal(error.code, 'rate_limit_exceeded')
})
