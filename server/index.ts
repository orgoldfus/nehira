import index from '../index.html'
import frame from '../src/daf/frame.html'
import reader from '../src/daf/index.html'
import { pages } from '../src/study.ts'
import { openDatabase } from './database.ts'
import { createLibrary } from './library.ts'
import { errorFields, log, logRequest, summarize } from './logging.ts'

const root = import.meta.dir + '/..'
const notFound = () => new Response('Not Found', { status: 404 })

export function serve(
  library: ReturnType<typeof createLibrary>,
  port: number,
  dev = false,
) {
  function api(
    req: Request,
    server: Bun.Server<unknown>,
    read: () => Promise<Response>,
  ) {
    return logRequest(req, async () => {
      if (
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(
          req.headers.get('host') ?? '',
        ) ||
        ![null, 'same-origin', 'none'].includes(
          req.headers.get('sec-fetch-site'),
        )
      )
        return new Response('Forbidden', { status: 403 })
      if (req.method !== 'GET' && req.method !== 'HEAD') return notFound()
      // A single page may require multiple sequential model calls.
      server.timeout(req, 0)
      return read()
    })
  }

  const home = dev ? index : Bun.file(root + '/dist/index.html')
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    development: dev,
    routes: {
      '/api/page/:ref': (req, server) =>
        api(req, server, async () => {
          const { ref } = req.params
          summarize({ route: '/api/page/:ref' })
          if (!pages(ref.split('.')[0]).includes(ref)) return notFound()
          summarize({ ref })
          try {
            const page = await library.readPage(
              ref,
              new URL(req.url).searchParams.has('saved'),
            )
            summarize({
              topics: page.topics.length,
              incomplete: page.incomplete,
            })
            return Response.json(page)
          } catch (error) {
            summarize(errorFields(error))
            return Response.json(
              {
                error:
                  'לא הצלחתי לטעון את העמוד מספריא. בדקו את החיבור ונסו שוב.',
              },
              { status: 502 },
            )
          }
        }),
      '/api/lesson/:ref/:start': (req, server) =>
        api(req, server, async () => {
          const { ref, start } = req.params
          summarize({ route: '/api/lesson/:ref/:start' })
          if (
            !pages(ref.split('.')[0]).includes(ref) ||
            !/^\d{1,3}$/.test(start)
          )
            return notFound()
          summarize({ ref, start: Number(start) })
          try {
            const lesson = await library.readLesson(
              ref,
              Number(start),
              new URL(req.url).searchParams.has('saved'),
            )
            return lesson ? Response.json(lesson) : notFound()
          } catch (error) {
            summarize(errorFields(error))
            return Response.json(
              {
                error:
                  'לא הצלחתי לטעון את הסוגיה המלאה. אפשר לנסות שוב או לעבור למקור.',
              },
              { status: 502 },
            )
          }
        }),
      '/api/*': (req, server) => api(req, server, async () => notFound()),
      '/': home,
      '/index.html': home,
      '/daf/frame.html': dev ? frame : Bun.file(root + '/dist/daf/frame.html'),
      '/daf/index.html': dev ? reader : Bun.file(root + '/dist/daf/index.html'),
      '/*': { dir: root + (dev ? '/public' : '/dist') },
    },
  })
}

if (import.meta.main) {
  const dev = Bun.argv.includes('--dev')
  const db = openDatabase(
    Bun.env.NEHIRA_DB_PATH || root + '/.data/nehira.sqlite',
  )
  const server = serve(createLibrary(db), Number(Bun.env.PORT || 5173), dev)
  log('server.listening', {
    url: server.url.origin,
    dev,
    generationEnabled: !!Bun.env.OPENAI_API_KEY,
  })
  process.on('exit', db.close)
}
