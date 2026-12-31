import {
  bare,
  type AidSource,
  type Part,
  type SourcePage,
} from '../src/study.ts'

const commentaries = [
  { prefix: 'Rashi_on_', name: 'רש״י' },
  { prefix: 'Steinsaltz_on_', name: 'ביאור שטיינזלץ' },
]

export type Aid = { source: AidSource; notes: string[] }

// Sefaria indexes both works by the Gemara segment. Rashi can have several
// comments per segment, empty slots, and no entries for the end of an amud.
export function segmentText(ref: string, text: unknown): string[] {
  if (!Array.isArray(text) || !text.length) throw Error('No Hebrew text')
  return text.map((entry) => {
    if (ref.startsWith('Rashi_on_')) {
      if (!Array.isArray(entry) || !entry.every((s) => typeof s === 'string'))
        throw Error('Invalid Rashi segment')
      return entry.join('\n')
    }
    if (typeof entry !== 'string') throw Error('Invalid text segment')
    return entry
  })
}

export async function readCommentaries(
  parts: Part[],
  read: (ref: string) => Promise<SourcePage>,
) {
  let retry = false
  // Limit concurrent downloads to one amud per commentary.
  const groups = await Promise.all(
    commentaries.map(async ({ prefix, name }) => {
      const aids: Aid[] = []
      let offset = 0
      for (const part of parts) {
        const page = await read(prefix + part.ref).catch((error) => {
          if (error?.status !== 404) retry = true
          return undefined
        })
        if (page) {
          const notes: string[] = []
          for (let i = part.start; i <= part.end; i++) {
            const text = page.text[i - 1]?.trim()
            if (text)
              notes.push(
                'על קטע ' + (offset + i - part.start + 1) + ' — ' + bare(text),
              )
          }
          if (notes.length) {
            const { ref, edition, license } = page
            aids.push({
              source: { name, page: part.ref, ref, edition, license },
              notes,
            })
          }
        }
        offset += part.end - part.start + 1
      }
      return aids
    }),
  )
  return { aids: groups.flat(), retry }
}
