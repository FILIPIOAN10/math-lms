import { describe, expect, it } from 'vitest'
import { currentSemester } from '@/lib/reportPeriod'

describe('currentSemester', () => {
  it('September to December is the first semester, ending in January next year', () => {
    expect(currentSemester(new Date(2026, 8, 1))).toEqual({ from: '2026-09-01', to: '2027-01-31' })
    expect(currentSemester(new Date(2026, 11, 21))).toEqual({ from: '2026-09-01', to: '2027-01-31' })
  })

  it('January still belongs to the first semester of the school year that began last September', () => {
    expect(currentSemester(new Date(2027, 0, 15))).toEqual({ from: '2026-09-01', to: '2027-01-31' })
  })

  it('February to August is the second semester', () => {
    expect(currentSemester(new Date(2027, 1, 1))).toEqual({ from: '2027-02-01', to: '2027-08-31' })
    expect(currentSemester(new Date(2027, 7, 31))).toEqual({ from: '2027-02-01', to: '2027-08-31' })
  })
})
