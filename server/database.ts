import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { AidSource, Lesson, SourcePage, Sugya } from '../src/study.ts'
import { onPage } from './sugyot.ts'

type SavedLesson = Lesson & { aids?: AidSource[]; retryAids?: boolean }

// All amudim of one discussion point to its first segment.
export function keyOf(topic: Sugya) {
  const first = topic.parts[0]
  return first.ref + ':' + first.start
}

export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS source_pages (
      ref TEXT PRIMARY KEY,
      data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sugyot (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      parts TEXT NOT NULL CHECK(json_valid(parts)),
      lesson TEXT CHECK(lesson IS NULL OR json_valid(lesson))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS page_sugyot (
      ref TEXT NOT NULL,
      sugya_id TEXT NOT NULL REFERENCES sugyot(id) ON DELETE CASCADE,
      PRIMARY KEY (ref, sugya_id)
    ) STRICT;
  `)

  const getSource = db.prepare('SELECT data FROM source_pages WHERE ref = ?')
  const insertSource = db.prepare(
    'INSERT INTO source_pages VALUES (?, ?) ON CONFLICT(ref) DO NOTHING',
  )
  const findTopics = db.prepare(`
    SELECT title, parts FROM page_sugyot JOIN sugyot ON sugya_id = id WHERE ref = ?
  `)
  const insertTopic = db.prepare(`
    INSERT INTO sugyot(id, title, parts) VALUES (?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `)
  const link = db.prepare('INSERT INTO page_sugyot VALUES (?, ?)')
  const getLesson = db.prepare('SELECT lesson FROM sugyot WHERE id = ?')
  const updateLesson = db.prepare(
    `UPDATE sugyot SET lesson = ? WHERE id = ? AND
      (lesson IS NULL OR json_type(lesson, '$.aids') IS NULL
       OR json_extract(lesson, '$.retryAids') = 1)`,
  )

  // Publish the full map and all its cross-page references together.
  function saveTopics(topics: Sugya[]) {
    if (!topics.length) return
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const topic of topics) {
        const key = keyOf(topic)
        const inserted = insertTopic.run(
          key,
          topic.title,
          JSON.stringify(topic.parts),
        )
        if (inserted.changes) {
          for (const part of topic.parts) link.run(part.ref, key)
        }
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    close: () => db.close(),
    source(ref: string): SourcePage | undefined {
      const row = getSource.get(ref)
      if (row) return JSON.parse(String(row.data))
    },
    saveSource(page: SourcePage) {
      insertSource.run(page.ref, JSON.stringify(page))
    },
    topics(ref: string) {
      const topics = findTopics.all(ref).map((row) => ({
        title: String(row.title),
        parts: JSON.parse(String(row.parts)),
      }))
      return onPage(topics, ref)
    },
    saveTopics,
    lesson(key: string): SavedLesson | undefined {
      const row = getLesson.get(key)
      if (row?.lesson) return JSON.parse(String(row.lesson))
    },
    saveLesson(key: string, lesson: SavedLesson) {
      updateLesson.run(JSON.stringify(lesson), key)
    },
  }
}
