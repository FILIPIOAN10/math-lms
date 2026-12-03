import { describe, expect, it } from 'vitest'
import { ItemTimer, RECOMMENDED_MINUTES, formatGrade, minutesLine, simulationLink, warningAt } from '@/lib/simulation'

describe('simulation', () => {
  it('writes the grade the Romanian way, with two decimals', () => {
    expect(formatGrade(7.2)).toBe('7,20')
    expect(formatGrade(10)).toBe('10,00')
    expect(formatGrade(null)).toBe('—')
  })

  it('recommends 20 / 35 / 55 minutes per section', () => {
    expect(RECOMMENDED_MINUTES['SUBIECTUL I']).toBe(20)
    expect(RECOMMENDED_MINUTES['SUBIECTUL al II-lea']).toBe(35)
    expect(RECOMMENDED_MINUTES['SUBIECTUL al III-lea']).toBe(55)
  })

  it('says how a section went against the recommended time', () => {
    expect(minutesLine(38 * 60, 20)).toBe('38 min, recomandat ~20')
    expect(minutesLine(30, 20)).toBe('1 min, recomandat ~20')
    expect(minutesLine(0, 20)).toBe('0 min, recomandat ~20')
  })

  it('warns at 60, 15 and 5 minutes left, once each', () => {
    expect(warningAt(61 * 60, 59 * 60)).toBe(60)
    expect(warningAt(16 * 60, 14 * 60)).toBe(15)
    expect(warningAt(5 * 60 + 1, 4 * 60)).toBe(5)
    expect(warningAt(40 * 60, 39 * 60)).toBeNull()
  })

  it('counts the seconds on the current question and hands over deltas', () => {
    let now = 0
    const timer = new ItemTimer(() => now)
    timer.focus(1)
    now = 10_000
    timer.focus(2) // 10 s on question 1
    now = 15_000
    expect(timer.flush()).toEqual({ 1: 10, 2: 5 })
    now = 18_000
    expect(timer.flush()).toEqual({ 2: 3 }) // only what came since
  })

  it('does not count while paused (the page hidden)', () => {
    let now = 0
    const timer = new ItemTimer(() => now)
    timer.focus(1)
    now = 4_000
    timer.pause()
    now = 60_000
    timer.resume()
    now = 62_000
    expect(timer.flush()).toEqual({ 1: 6 })
  })
})

describe('simulationLink', () => {
  it('opens the running one, the self-grading or the report', () => {
    expect(simulationLink({ attemptId: 5, quizId: 9, status: 'IN_PROGRESS' }).to).toBe('/quizzes/9/take?simulare=1')
    expect(simulationLink({ attemptId: 5, quizId: 9, status: 'SUBMITTED' }, 'SELF').to).toBe('/simulare/5/autoevaluare')
    expect(simulationLink({ attemptId: 5, quizId: 9, status: 'SUBMITTED' }, 'TEACHER').to).toBe('/simulare/5/raport')
    expect(simulationLink({ attemptId: 5, quizId: 9, status: 'GRADED' }, 'SELF').to).toBe('/simulare/5/raport')
  })
})
