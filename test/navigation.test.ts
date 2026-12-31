import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeDaf, filterBooks, route, sedarim } from '../src/navigation.ts'
import { tractates } from '../src/tractates.ts'
import { pages } from '../src/study.ts'

test('the home screen does not request a daf, including for unknown locations', () => {
  for (const hash of [
    '',
    '#',
    '#pick',
    '#pick/Other',
    '#Other.2a',
    '#Nazir.33b/0',
  ]) {
    assert.deepEqual(route(hash), { ref: '', start: 0, pick: '' })
  }
})
test('the six orders cover all books exactly once', () => {
  assert.deepEqual(
    sedarim.map((s) => s.books.length),
    [1, 11, 7, 8, 9, 1],
  )
  assert.deepEqual(
    sedarim.flatMap((s) => s.books),
    tractates,
  )
  for (const [book] of tractates) {
    const target = route('#pick/' + book)
    assert.equal(target.pick, pages(book)[0])
    assert.equal(target.ref, '')
    for (const ref of pages(book)) {
      assert.equal(route('#' + ref + '/0').ref, ref)
    }
  }
})
test('Hebrew search tolerates vowels, spaces and a leading מסכת', () => {
  assert.deepEqual(
    filterBooks('בבא').flatMap((s) => s.books.map((t) => t[0])),
    ['Bava_Kamma', 'Bava_Metzia', 'Bava_Batra'],
  )
  assert.equal(filterBooks('מסכת בָּבָא־מְצִיעָא')[0].books[0][0], 'Bava_Metzia')
  assert.deepEqual(filterBooks('missing'), [])
})
test('side choice is retained when available and corrected at boundaries', () => {
  assert.equal(changeDaf('Berakhot.2b', 3), 'Berakhot.3b')
  assert.equal(changeDaf('Berakhot.2b', 64), 'Berakhot.64a')
  assert.equal(changeDaf('Tamid.26a', 25), 'Tamid.25b')
  assert.equal(changeDaf('Nazir.32b', 33), 'Nazir.33a')
})
test('direct lesson links and returning to page selection keep their references', () => {
  assert.deepEqual(route('#Bava_Metzia.2a/5'), {
    ref: 'Bava_Metzia.2a',
    start: 5,
    pick: '',
  })
  assert.equal(route('#pick/Berakhot.2b').pick, 'Berakhot.2b')
})
