import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

type Fields = Record<string, string | number | boolean | undefined>
type Level = 'info' | 'warn' | 'error'
type RequestContext = {
  id: string
  summary: Fields
  sourceHits: number
  openaiCalls: number
  totalTokens?: number
}
const requests = new AsyncLocalStorage<RequestContext>()

// Only log selected metadata. SDK errors can contain prompts or credentials.
export function errorFields(error: unknown): Fields {
  if (!(error instanceof Error)) return { error: 'UnknownError' }
  const code = 'code' in error ? error.code : undefined
  return {
    error: error.constructor.name,
    code:
      typeof code === 'string' && /^[a-zA-Z0-9_]{1,64}$/.test(code)
        ? code
        : undefined,
    upstreamStatus:
      'status' in error && typeof error.status === 'number'
        ? error.status
        : undefined,
  }
}

export function log(event: string, fields: Fields, level: Level = 'info') {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    event,
    requestId: requests.getStore()?.id,
    ...fields,
  })
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

export function summarize(fields: Fields) {
  const context = requests.getStore()
  if (context) Object.assign(context.summary, fields)
}

export function count(
  field: 'sourceHits' | 'openaiCalls' | 'totalTokens',
  n = 1,
) {
  const context = requests.getStore()
  if (context) context[field] = (context[field] ?? 0) + n
}

export function elapsed(start: number) {
  return Math.round(performance.now() - start)
}

export const logRequest: RequestHandler = (req, res, next) => {
  const start = performance.now()
  const context: RequestContext = {
    id: randomUUID(),
    summary: {},
    sourceHits: 0,
    openaiCalls: 0,
  }
  res.setHeader('X-Request-ID', context.id)
  // The socket can close outside the original async context, including on abort.
  res.once('close', () =>
    requests.run(context, () => {
      const aborted = !res.writableFinished
      let level: Level = 'info'
      if (aborted) level = 'warn'
      else if (res.statusCode >= 500) level = 'error'
      else if (res.statusCode >= 400) level = 'warn'
      log(
        aborted ? 'request.aborted' : 'request.finished',
        {
          method: req.method,
          route: req.route?.path,
          status: aborted ? undefined : res.statusCode,
          durationMs: elapsed(start),
          sourceHits: context.sourceHits,
          openaiCalls: context.openaiCalls,
          totalTokens: context.totalTokens,
          ...context.summary,
        },
        level,
      )
    }),
  )
  requests.run(context, next)
}
