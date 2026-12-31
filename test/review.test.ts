import { expect, test, onTestFinished } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/database.ts'
import { seedReview, snapshot } from '../server/review.ts'

function volumes() {
  const dir = mkdtempSync(join(tmpdir(), 'nehira-review-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return {
    production: join(dir, 'production.sqlite'),
    review: join(dir, 'review.sqlite'),
  }
}

test('a PR gets an independent SQLite copy once, including existing lessons', async () => {
  const { production, review } = volumes()
  const db = openDatabase(production)
  const ref = 'Berakhot.2a'
  const key = ref + ':1'
  db.saveSource({ ref, edition: 'test', license: 'test', text: ['משנה'] })
  db.saveTopics([{ title: 'בדיקה', parts: [{ ref, start: 1, end: 1 }] }])
  db.saveLesson(key, { summary: 'סיכום', expanded: [], rows: [] })
  await seedReview(review, async () => snapshot(production))
  const pr = openDatabase(review)
  try {
    expect(pr.lesson(key)?.summary).toBe('סיכום')
    expect(pr.topics(ref)).toEqual(db.topics(ref))
    expect(pr.source(ref)).toEqual(db.source(ref))
    pr.saveSource({
      ref: 'Berakhot.2b',
      edition: 'test',
      license: 'test',
      text: ['גמרא'],
    })
    expect(db.source('Berakhot.2b')).toBeUndefined()
    await seedReview(review, async () => {
      throw Error('unexpected download')
    })
    expect(pr.source('Berakhot.2b')).toBeDefined()
  } finally {
    pr.close()
    db.close()
  }
})

test('a corrupt or interrupted download leaves the PR volume ready for a retry', async () => {
  const { review } = volumes()
  await expect(
    seedReview(review, async () => new Uint8Array([1, 2, 3])),
  ).rejects.toThrow()
  expect(existsSync(review)).toBe(false)
  await expect(
    seedReview(review, async () => {
      throw Error('offline')
    }),
  ).rejects.toThrow('offline')
  expect(existsSync(review)).toBe(false)
})
