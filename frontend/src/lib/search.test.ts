import { describe, expect, it } from 'vitest'
import { matchesQuery, searchKey, wordsOnly } from '@/lib/search'

describe('matchesQuery', () => {
  it('matches everything for an empty query', () => {
    expect(matchesQuery('', 'Ana Pop')).toBe(true)
    expect(matchesQuery('   ', null)).toBe(true)
  })

  it('ignores case and Romanian diacritics, in both directions', () => {
    expect(matchesQuery('stefan', 'Ștefan Ionescu')).toBe(true)
    expect(matchesQuery('ȘTEFAN', 'stefan')).toBe(true)
    expect(matchesQuery('tarta', 'Țarță')).toBe(true) // comma and cedilla forms both fold
    expect(searchKey('Ţară')).toBe('tara')
  })

  it('wants every word, each in any field', () => {
    expect(matchesQuery('ana 7a', 'Ana Pop', 'ana@scoala.ro', '7A')).toBe(true)
    expect(matchesQuery('ana 8b', 'Ana Pop', '7A')).toBe(false)
  })

  it('finds a test by its number, not every test with that digit somewhere', () => {
    const about = 'Timp de lucru: 2 ore.'
    const found = (query: string) => ['Testul 1 — Evaluarea', 'Testul 2 — Evaluarea', 'Testul 8 — Evaluarea', 'Testul 21 — Evaluarea', 'Testul 100 — Evaluarea']
      .filter((title) => matchesQuery(query, title, 'Clasa 8A', wordsOnly(about))).map((title) => Number(/\d+/.exec(title)![0]))

    expect(found('Testul 2 — Evaluarea')).toEqual([2])
    expect(found('testul 2 - evaluarea')).toEqual([2]) // typed with a plain hyphen
    expect(found('2')).toEqual([2])
    expect(found('Testul 1')).toEqual([1])
    expect(found('testul 8')).toEqual([8]) // not all of them, for being of 8A
    expect(found('testul')).toHaveLength(5)
    expect(found('lucru')).toHaveLength(5)
  })

  it('still finds a student by the number of their class', () => {
    expect(matchesQuery('ana 8', 'Ana Pop', 'ana12@scoala.ro', '8A')).toBe(true)
    expect(matchesQuery('ana 8', 'Ana Pop', 'ana12@scoala.ro', '7A')).toBe(false)
  })

  it('skips empty fields', () => {
    expect(matchesQuery('pop', null, undefined, 'Ana Pop')).toBe(true)
    expect(matchesQuery('pop', null)).toBe(false)
  })
})
