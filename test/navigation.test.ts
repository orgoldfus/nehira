import { expect, test } from 'bun:test'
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
    expect(route(hash)).toStrictEqual({ ref: '', start: 0, pick: '' })
  }
})
test('the six orders cover all books exactly once', () => {
  expect(sedarim.map((s) => s.books.length)).toStrictEqual([1, 11, 7, 8, 9, 1])
  expect(sedarim.flatMap((s) => s.books)).toStrictEqual(tractates)
  for (const [book] of tractates) {
    const target = route('#pick/' + book)
    expect(target.pick).toBe(pages(book)[0])
    expect(target.ref).toBe('')
    for (const ref of pages(book)) {
      expect(route('#' + ref + '/0').ref).toBe(ref)
    }
  }
})
test('Hebrew search tolerates vowels, spaces and a leading מסכת', () => {
  expect(
    filterBooks('בבא').flatMap((s) => s.books.map((t) => t[0])),
  ).toStrictEqual(['Bava_Kamma', 'Bava_Metzia', 'Bava_Batra'])
  expect(filterBooks('מסכת בָּבָא־מְצִיעָא')[0].books[0][0]).toBe('Bava_Metzia')
  expect(filterBooks('missing')).toStrictEqual([])
})
test('side choice is retained when available and corrected at boundaries', () => {
  expect(changeDaf('Berakhot.2b', 3)).toBe('Berakhot.3b')
  expect(changeDaf('Berakhot.2b', 64)).toBe('Berakhot.64a')
  expect(changeDaf('Tamid.26a', 25)).toBe('Tamid.25b')
  expect(changeDaf('Nazir.32b', 33)).toBe('Nazir.33a')
})
test('direct lesson links and returning to page selection keep their references', () => {
  expect(route('#Bava_Metzia.2a/5')).toStrictEqual({
    ref: 'Bava_Metzia.2a',
    start: 5,
    pick: '',
  })
  expect(route('#pick/Berakhot.2b').pick).toBe('Berakhot.2b')
})
