import { describe, expect, it } from 'vitest'
import { type ProgressPointDto } from './api'
import { gradeTrend } from './studentSummary'

const point = (score: number, maxScore = 10): ProgressPointDto => ({
  attemptId: score, quizId: 1, quizTitle: 'T', submittedAt: '2026-11-01T10:00:00Z', score, maxScore, percent: score * 10,
})

describe('gradeTrend', () => {
  it('has nothing to say without a graded test', () => {
    expect(gradeTrend([])).toBeNull()
  })

  it('gives the average and the last grades, oldest first, with no direction for a single test', () => {
    const trend = gradeTrend([point(5)])
    expect(trend).toEqual({ average: 5.5, tests: 1, last: [5.5], direction: null })
  })

  it('keeps only the last three grades', () => {
    expect(gradeTrend([point(0), point(5), point(10), point(10)])?.last).toEqual([5.5, 10, 10])
  })

  it('goes up when the last grade is half a point above the ones before it', () => {
    expect(gradeTrend([point(4), point(4), point(6)])?.direction).toBe('up')
  })

  it('goes down when it is half a point below', () => {
    expect(gradeTrend([point(8), point(8), point(6)])?.direction).toBe('down')
  })

  it('stays flat for a smaller change', () => {
    expect(gradeTrend([point(6), point(6), point(6)])?.direction).toBe('flat')
  })

  it('ignores a test worth no points', () => {
    expect(gradeTrend([point(0, 0), point(10)])).toEqual({ average: 10, tests: 1, last: [10], direction: null })
  })
})
