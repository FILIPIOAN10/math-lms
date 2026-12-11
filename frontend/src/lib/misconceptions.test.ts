import { describe, expect, it } from 'vitest'
import type { ClassMisconception } from '@/lib/api'
import { catchUpStudentIds, classMisconceptionLine, misconceptionNote, misconceptionTally } from '@/lib/misconceptions'

const mistake = (over: Partial<ClassMisconception> = {}): ClassMisconception => ({
  id: 1,
  name: 'Adună numitorii',
  chapter: null,
  students: 2,
  times: 5,
  sure: 2,
  questions: 3,
  hits: [
    { studentId: 10, fullName: 'Ana', times: 3, sure: 2, rightSince: false },
    { studentId: 11, fullName: 'Ion', times: 2, sure: 0, rightSince: true },
  ],
  ...over,
})

describe('misconceptions', () => {
  it('says how often, where and when', () => {
    expect(misconceptionTally({ times: 1, tests: 1, lastAt: '2026-12-09T10:00:00Z' })).toMatch(/^O dată · ultima dată pe 9 dec\. 2026$/)
    expect(misconceptionTally({ times: 3, tests: 2, lastAt: '2026-12-09T10:00:00Z' })).toMatch(/^De 3 ori, în 2 teste · /)
    expect(misconceptionTally({ times: 20, tests: 1, lastAt: '2026-12-09T10:00:00Z' })).toMatch(/^De 20 de ori · /)
  })

  it('says a sure mistake needs clearing up, a fixed one that it was answered right since', () => {
    expect(misconceptionNote({ times: 2, sure: 2, rightSince: false })).toBe('De fiecare dată ai zis „Știu sigur”: merită lămurită, nu doar exersată.')
    expect(misconceptionNote({ times: 3, sure: 1, rightSince: false }, false)).toBe('O dată a zis „Știu sigur”: merită lămurită, nu doar exersată.')
    expect(misconceptionNote({ times: 1, sure: 1, rightSince: false }, false)).toBe('A zis „Știu sigur”: merită lămurită, nu doar exersată.')
    expect(misconceptionNote({ times: 3, sure: 0, rightSince: false })).toBeNull()
    expect(misconceptionNote({ times: 3, sure: 3, rightSince: true })).toBe('Ai răspuns corect de atunci.')
    expect(misconceptionNote({ times: 3, sure: 3, rightSince: true }, false)).toBe('A răspuns corect de atunci.')
  })

  it('gives the catch-up homework to who has not fixed it', () => {
    expect(catchUpStudentIds(mistake())).toEqual([10])
  })

  it('sums the class up in one line', () => {
    expect(classMisconceptionLine(mistake(), 24)).toBe('2 din 24 de elevi · 5 răspunsuri, 2 cu „Știu sigur” · 1 a răspuns corect de atunci')
    expect(classMisconceptionLine(mistake({ sure: 0, hits: [] }), 3)).toBe('2 din 3 elevi · 5 răspunsuri')
  })
})
