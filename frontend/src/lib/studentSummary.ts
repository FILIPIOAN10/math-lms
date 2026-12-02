import { type ProgressPointDto } from '@/lib/api'
import { romanianGrade } from '@/lib/grades'

/** How far the last grade must be from the ones before it to call it a change. */
const CHANGE = 0.5
/** How many grades the summary shows, and the last grade is compared with (the ones before it). */
const SHOWN = 3

export interface GradeTrend {
  /** The mean of every graded test, to two decimals. */
  average: number
  tests: number
  /** The last grades, oldest first. */
  last: number[]
  /** The last grade against the mean of up to three before it; null with one test only. */
  direction: 'up' | 'down' | 'flat' | null
}

/** „Pe scurt” on the teacher's page of a student: the average and where the grades are going. */
export function gradeTrend(points: ProgressPointDto[]): GradeTrend | null {
  const grades = points
    .map((p) => romanianGrade(p.score, p.maxScore))
    .filter((g): g is number => g !== null)
  if (grades.length === 0) return null
  const average = Math.round((grades.reduce((a, b) => a + b, 0) / grades.length) * 100) / 100
  let direction: GradeTrend['direction'] = null
  if (grades.length > 1) {
    const latest = grades[grades.length - 1]
    const before = grades.slice(Math.max(0, grades.length - 1 - SHOWN), grades.length - 1)
    const diff = latest - before.reduce((a, b) => a + b, 0) / before.length
    direction = diff >= CHANGE ? 'up' : diff <= -CHANGE ? 'down' : 'flat'
  }
  return { average, tests: grades.length, last: grades.slice(-SHOWN), direction }
}
