import { publishSnapshots, seedReview, snapshotFile } from './review.ts'
import { openDatabase } from './database.ts'
import { serve } from './index.ts'
import { createLibrary } from './library.ts'
import { log } from './logging.ts'

// Only this listener is public. The study server still checks the loopback
// host and Sec-Fetch-Site, just as it does for local study.
export function proxy(
  upstream: URL,
  domain: string,
  port: number,
  hostname: string,
  openDaf = false,
) {
  const publicOrigin = 'https://' + domain
  const preview = new HTMLRewriter().on(
    'meta[property="og:url"], meta[property="og:image"], meta[name="twitter:image"]',
    {
      element(tag) {
        const content = tag.getAttribute('content')!
        if (!content.startsWith(publicOrigin + '/')) {
          const url = new URL(content, publicOrigin)
          tag.setAttribute('content', publicOrigin + url.pathname + url.search)
        }
      },
    },
  )
  return Bun.serve({
    port,
    hostname,
    development: false,
    async fetch(req, server) {
      const { pathname, search } = new URL(req.url)
      if (pathname === '/healthz') return new Response('ok')
      const origin = req.headers.get('origin')
      if (
        req.headers.get('host') !== domain ||
        (origin !== null && origin !== publicOrigin)
      )
        return new Response(null, { status: 403 })
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return new Response(null, { status: 405 })
      if (openDaf && pathname === '/') {
        return Response.redirect(publicOrigin + '/daf/index.html', 302)
      }
      const headers = new Headers()
      const site = req.headers.get('sec-fetch-site')
      if (site !== null) headers.set('sec-fetch-site', site)
      if (pathname.startsWith('/api/')) server.timeout(req, 0)
      const response = await fetch(upstream.origin + pathname + search, {
        method: req.method,
        headers,
        redirect: 'manual',
        signal: req.signal,
      })
      if (
        req.method === 'GET' &&
        (pathname === '/' || pathname === '/index.html')
      )
        return preview.transform(response)
      return response
    },
  })
}

if (import.meta.main) {
  const {
    RAILWAY_PUBLIC_DOMAIN: domain,
    RAILWAY_VOLUME_MOUNT_PATH: mount,
    RAILWAY_ENVIRONMENT_NAME: environment,
    NEHIRA_REVIEW_SOURCE: source,
    NEHIRA_REVIEW_PUBLISH: publish,
  } = Bun.env
  if (!domain || !mount) throw Error('Railway domain and volume required')
  const path = mount + '/nehira.sqlite'
  const review = /-pr-\d+$/.test(environment ?? '')
  if (review) {
    delete Bun.env.OPENAI_API_KEY
    if (source) await seedReview(path, () => snapshotFile(source).bytes())
  }
  if (!Bun.file(path).size) throw Error('Missing Nehira database')
  const db = openDatabase(path)
  const local = serve(createLibrary(db), 0)
  const server = proxy(
    local.url,
    domain,
    Number(Bun.env.PORT || 8080),
    '0.0.0.0',
    review && Bun.env.RAILWAY_GIT_BRANCH === 'prototype/mobile-daf',
  )
  log('server.listening', {
    port: server.port,
    generationEnabled: !!Bun.env.OPENAI_API_KEY,
  })
  process.on('exit', db.close)
  if (environment === 'production' && publish) publishSnapshots(path, publish)
}
