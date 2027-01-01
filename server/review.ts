import { Database } from 'bun:sqlite'
import { S3Client } from 'bun'
import { existsSync } from 'node:fs'
import { link, unlink } from 'node:fs/promises'
import { log } from './logging.ts'

// Railway uses virtual-hosted S3 addressing. The reader and writer have
// separate credentials, both scoped to a bucket containing just this file.
export function snapshotFile(config: string) {
  const { endpoint, bucketName, region, accessKeyId, secretAccessKey } =
    JSON.parse(config)
  const url = new URL(endpoint)
  url.hostname = bucketName + '.' + url.hostname
  return new S3Client({
    endpoint: url.origin,
    virtualHostedStyle: true,
    region,
    accessKeyId,
    secretAccessKey,
  }).file('nehira.sqlite')
}

export function snapshot(path: string) {
  const db = new Database(path, { readonly: true })
  try {
    db.exec('BEGIN')
    return db.serialize()
  } finally {
    db.close()
  }
}

// Install only on an empty review volume. Never replace a live database,
// including on a redeploy of the same PR.
export async function seedReview(
  path: string,
  read: () => Promise<Uint8Array>,
) {
  if (existsSync(path)) return
  const bytes = await read()
  const temp = path + '.' + crypto.randomUUID()
  try {
    await Bun.write(temp, bytes)
    const check = new Database(temp, { readonly: true })
    try {
      if (check.query('PRAGMA integrity_check').values()[0]?.[0] !== 'ok')
        throw Error('Invalid review snapshot')
      check.query('SELECT ref FROM source_pages LIMIT 1').get()
      check.query('SELECT lesson FROM sugyot LIMIT 1').get()
      check.query('SELECT ref FROM page_sugyot LIMIT 1').get()
    } finally {
      check.close()
    }
    await link(temp, path)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

// Publishing is optional. Storage failures must never block production.
export function publishSnapshots(path: string, config: string) {
  let published = -1
  async function publish() {
    try {
      const modified = Bun.file(path).lastModified
      if (published !== modified) {
        await snapshotFile(config).write(snapshot(path))
        published = modified
      }
    } catch {
      log('review.snapshot_failed', {}, 'warn')
    }
    setTimeout(publish, 5 * 60 * 1000).unref()
  }
  void publish()
}
