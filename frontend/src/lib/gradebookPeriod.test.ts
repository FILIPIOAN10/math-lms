import { describe, expect, it } from 'vitest'
import { periodDays, periodValid, schoolYearStart } from '@/lib/gradebookPeriod'

describe('gradebook period', () => {
  it('the school year starts in September', () => {
    expect(schoolYearStart(new Date(2026, 11, 3))).toBe(2026)
    expect(schoolYearStart(new Date(2027, 0, 15))).toBe(2026)
    expect(schoolYearStart(new Date(2027, 8, 1))).toBe(2027)
  })

  it('names the days of each semester, of everything and of a custom range', () => {
    const today = new Date(2027, 2, 10)
    expect(periodDays('sem1', today)).toEqual({ from: '2026-09-01', to: '2027-01-31' })
    expect(periodDays('sem2', today)).toEqual({ from: '2027-02-01', to: '2027-08-31' })
    expect(periodDays('all', today)).toEqual({})
    expect(periodDays('custom', today, { from: '2026-10-01', to: '' })).toEqual({ from: '2026-10-01', to: undefined })
  })

  it('a range that ends before it starts is not valid', () => {
    expect(periodValid({ from: '2026-10-02', to: '2026-10-01' })).toBe(false)
    expect(periodValid({ from: '2026-10-01', to: '2026-10-01' })).toBe(true)
    expect(periodValid({})).toBe(true)
  })
})
