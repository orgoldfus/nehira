import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { Database } from 'bun:sqlite'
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
  const db = new Database(path, { strict: true, create: true })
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

  const getSource = db.query<{ data: string }, [string]>(
    'SELECT data FROM source_pages WHERE ref = ?',
  )
  const insertSource = db.prepare(
    'INSERT INTO source_pages VALUES (?, ?) ON CONFLICT(ref) DO NOTHING',
  )
  const findTopics = db.query<{ title: string; parts: string }, [string]>(`
    SELECT title, parts FROM page_sugyot JOIN sugyot ON sugya_id = id WHERE ref = ?
  `)
  const insertTopic = db.prepare(`
    INSERT INTO sugyot(id, title, parts) VALUES (?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `)
  const link = db.prepare('INSERT INTO page_sugyot VALUES (?, ?)')
  const getLesson = db.query<{ lesson: string | null }, [string]>(
    'SELECT lesson FROM sugyot WHERE id = ?',
  )
  const updateLesson = db.prepare(
    `UPDATE sugyot SET lesson = ? WHERE id = ? AND
      (lesson IS NULL OR json_type(lesson, '$.aids') IS NULL
       OR json_extract(lesson, '$.retryAids') = 1)`,
  )

  // Publish the full map and all its cross-page references together.
  const saveTopics = db.transaction((topics: Sugya[]) => {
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
  }).immediate

  return {
    close: () => db.close(),
    source(ref: string): SourcePage | undefined {
      const row = getSource.get(ref)
      if (row) return JSON.parse(row.data)
    },
    saveSource(page: SourcePage) {
      insertSource.run(page.ref, JSON.stringify(page))
    },
    topics(ref: string) {
      const topics = findTopics.all(ref).map((row) => ({
        title: row.title,
        parts: JSON.parse(row.parts),
      }))
      return onPage(topics, ref)
    },
    saveTopics,
    lesson(key: string): SavedLesson | undefined {
      const row = getLesson.get(key)
      if (row?.lesson) return JSON.parse(row.lesson)
    },
    saveLesson(key: string, lesson: SavedLesson) {
      updateLesson.run(JSON.stringify(lesson), key)
    },
  }
}
