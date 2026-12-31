import express from 'express'
import { fileURLToPath } from 'node:url'
import { pages } from '../src/study.ts'
import { openDatabase } from './database.ts'
import { createLibrary } from './library.ts'
import { errorFields, log, logRequest, summarize } from './logging.ts'

const app = express()
const port = Number(process.env.PORT || 5173)
const dev = process.argv.includes('--dev')
const db = openDatabase(
  process.env.NEHIRA_DB_PATH ||
    fileURLToPath(new URL('../.data/nehira.sqlite', import.meta.url)),
)
const { readPage, readLesson } = createLibrary(db)

app.use('/api', logRequest, (req, res, next) => {
  if (
    !['127.0.0.1', 'localhost'].includes(req.hostname) ||
    !['same-origin', 'none', undefined].includes(req.get('sec-fetch-site'))
  ) {
    res.sendStatus(403)
    return
  }
  res.setHeader('Cache-Control', 'no-store')
  next()
})
app.get('/api/page/:ref', async (req, res) => {
  const { ref } = req.params
  if (!pages(ref.split('.')[0]).includes(ref)) {
    res.sendStatus(404)
    return
  }
  summarize({ ref })
  try {
    const page = await readPage(ref)
    summarize({ topics: page.topics.length, incomplete: page.incomplete })
    res.json(page)
  } catch (error) {
    summarize(errorFields(error))
    res.status(502).json({
      error: 'לא הצלחתי לטעון את העמוד מספריא. בדקו את החיבור ונסו שוב.',
    })
  }
})
app.get('/api/lesson/:ref/:start', async (req, res) => {
  const { ref, start } = req.params
  if (!pages(ref.split('.')[0]).includes(ref) || !/^\d{1,3}$/.test(start)) {
    res.sendStatus(404)
    return
  }
  summarize({ ref, start: Number(start) })
  try {
    const lesson = await readLesson(ref, Number(start))
    if (!lesson) {
      res.sendStatus(404)
      return
    }
    res.json(lesson)
  } catch (error) {
    summarize(errorFields(error))
    res.status(502).json({
      error: 'לא הצלחתי לטעון את הסוגיה המלאה. אפשר לנסות שוב או לעבור למקור.',
    })
  }
})
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: false,
      watch: { ignored: ['**/.data/**'] },
      // Vite compiles the deny list before configResolved. Keep its defaults.
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key,p12,pfx,cer,der}',
          '.npmrc',
          '.yarnrc.yml',
          '**/.git/**',
          '**/.data/**',
          '*.sqlite*',
          '*.db',
          '*.db-*',
        ],
      },
    },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else app.use(express.static('dist'))
app
  .listen(port, '127.0.0.1', () =>
    log('server.listening', {
      url: 'http://127.0.0.1:' + port,
      dev,
      generationEnabled: !!process.env.OPENAI_API_KEY,
    }),
  )
  .on('close', db.close)
