import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCommentaries, segmentText } from '../server/commentaries.ts'

test('match nested Rashi and flat Steinsaltz to the continuous Gemara numbering across amudim', async () => {
  const pages: Record<string, unknown> = {
    'Rashi_on_Bava_Metzia.2a': [['לפני'], [], ['ראשון', 'שני']],
    'Rashi_on_Bava_Metzia.2b': [[], ['שלישי'], ['אחרי']],
    'Steinsaltz_on_Bava_Metzia.2a': ['לפני', 'א', '', 'ב'],
    'Steinsaltz_on_Bava_Metzia.2b': ['ג', 'ד', 'אחרי'],
  }
  const { aids, retry } = await readCommentaries(
    [
      { ref: 'Bava_Metzia.2a', start: 2, end: 4 },
      { ref: 'Bava_Metzia.2b', start: 1, end: 2 },
    ],
    async (ref) => ({
      ref,
      text: segmentText(ref, pages[ref]),
      edition: 'ed',
      license: 'lic',
    }),
  )
  assert.equal(retry, false)
  assert.deepEqual(
    aids.map((a) => a.notes),
    [
      ['על קטע 2 — ראשון\nשני'],
      ['על קטע 5 — שלישי'],
      ['על קטע 1 — א', 'על קטע 3 — ב'],
      ['על קטע 4 — ג', 'על קטע 5 — ד'],
    ],
  )
  assert.deepEqual(aids[1].source, {
    name: 'רש״י',
    ref: 'Rashi_on_Bava_Metzia.2b',
    page: 'Bava_Metzia.2b',
    edition: 'ed',
    license: 'lic',
  })
})

test('missing commentary and empty segments leave no false attribution or retry', async () => {
  const result = await readCommentaries(
    [{ ref: 'Tamid.25b', start: 2, end: 2 }],
    async (ref) => {
      if (ref.startsWith('Rashi_'))
        throw Object.assign(Error(), { status: 404 })
      return { ref, text: ['קודם', ' ', 'אחרי'], edition: '', license: '' }
    },
  )
  assert.deepEqual(result, { aids: [], retry: false })
  assert.throws(() => segmentText('Berakhot.2a', [['a']]))
  assert.throws(() => segmentText('Rashi_on_Berakhot.2a', [['a'], [null]]))
})
