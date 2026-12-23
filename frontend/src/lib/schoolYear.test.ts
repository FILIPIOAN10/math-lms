import { describe, expect, it } from 'vitest'
import { schoolYearStart } from '@/lib/gradebookPeriod'
import { dayOfEndedYear, likelyStep, nextClassName } from '@/lib/schoolYear'

describe('the new school year, read from the name of a class', () => {
  it.each([
    ['5A', '6A'],
    ['7 B', '8 B'],
    ['Clasa a 9-a', 'Clasa a 10-a'],
    ['a 11-a C', 'a 12-a C'],
    ['a V-a B', 'a VI-a B'],
    ['VIIA', 'VIIIA'],
    ['Clasa a IX-a A', 'Clasa a X-a A'],
    ['6A 2025-2026', '7A 2026-2027'],
    ['2025–2026 · 6A', '2026–2027 · 7A'],
    ['6A (2025/26)', '7A (2026/27)'],
  ])('the students of „%s” move to „%s”', (name, next) => {
    expect(likelyStep(name)).toBe('next')
    expect(nextClassName(name)).toBe(next)
  })

  it.each(['8A', 'Clasa a 8-a B', 'a VIII-a', 'VIII C', '12 D', 'a XII-a'])('those of „%s” finished their school', (name) => {
    expect(likelyStep(name)).toBe('finished')
  })

  it('an eighth grade can still go on in the same school; after the twelfth there is no next', () => {
    expect(nextClassName('8A')).toBe('9A')
    expect(nextClassName('12A')).toBe('')
  })

  it.each([
    ['2026-06-20T10:00:00Z', 2025], ['2026-09-14T10:00:00Z', 2025], ['2026-10-20T10:00:00Z', 2025],
    ['2026-11-20T10:00:00Z', 2026], ['2027-01-20T10:00:00Z', 2026],
  ])('a class put away on %s is of the school year that began in %i', (archivedAt, year) => {
    expect(schoolYearStart(dayOfEndedYear(archivedAt))).toBe(year)
  })

  it.each(['Grupa 2', 'Olimpici', 'Meditații marți', 'Vacanță 2026', 'Grupa XY', 'Vlad', ''])(
    '„%s” says no grade: it stays as it is', (name) => {
      expect(likelyStep(name)).toBe('stay')
      expect(nextClassName(name)).toBe('')
    })
})
