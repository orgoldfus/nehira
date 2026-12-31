import { AsyncLocalStorage } from 'node:async_hooks'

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

export function logRequest(req: Request, handle: () => Promise<Response>) {
  const start = performance.now()
  const context: RequestContext = {
    id: crypto.randomUUID(),
    summary: {},
    sourceHits: 0,
    openaiCalls: 0,
  }
  function finish(status?: number) {
    const level = !status
      ? 'warn'
      : status >= 500
        ? 'error'
        : status >= 400
          ? 'warn'
          : 'info'
    log(
      status ? 'request.finished' : 'request.aborted',
      {
        method: req.method,
        status,
        durationMs: elapsed(start),
        sourceHits: context.sourceHits,
        openaiCalls: context.openaiCalls,
        totalTokens: context.totalTokens,
        ...context.summary,
      },
      level,
    )
  }
  return requests.run(context, async () => {
    // Other callers can still be waiting on the same library operation.
    const abort = () => requests.run(context, () => finish())
    req.signal.addEventListener('abort', abort, { once: true })
    try {
      const response = await handle()
      response.headers.set('X-Request-ID', context.id)
      response.headers.set('Cache-Control', 'no-store')
      if (!req.signal.aborted) finish(response.status)
      return response
    } finally {
      req.signal.removeEventListener('abort', abort)
    }
  })
}
