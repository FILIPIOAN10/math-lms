import { describe, expect, it } from 'vitest'
import { allHandedIn, firstRunSteps, parentFirstRunSteps, studentFirstRunSteps, latestGrade, todoAssignments, upcomingDeadlines, weekSummary } from '@/lib/home'
import type { AssignmentSummary, MyAttemptDto, ProgressPointDto, StudentAssignment } from '@/lib/api'

const DAY = 86_400_000
const NOW = Date.parse('2026-10-10T12:00:00Z')
const at = (days: number) => new Date(NOW + days * DAY).toISOString()

const homework = (id: number, state: StudentAssignment['state']): StudentAssignment => ({
  assignmentId: id, quizId: id, quizTitle: `Q${id}`, schoolClassName: 'a 9-a', dueAt: at(1), state,
  late: false, overdue: false, attemptId: null, timeLimitMinutes: null, excused: false,
})

const assignment = (id: number, dueInDays: number, over: Partial<AssignmentSummary> = {}): AssignmentSummary => ({
  id, quizId: id, quizTitle: `Q${id}`, schoolClassId: 1, schoolClassName: 'a 9-a', dueAt: at(dueInDays),
  overdue: dueInDays < 0, enrolled: 20, done: 5, late: 0, inProgress: 0, notStarted: 15, excused: 0, forStudents: 0, availableFrom: null, ...over,
})

const point = (attemptId: number, submittedAt: string): ProgressPointDto => ({
  attemptId, quizId: 1, quizTitle: `T${attemptId}`, submittedAt, score: 8, maxScore: 10, percent: 80,
})

describe('todoAssignments', () => {
  it('keeps only homework that still has to be handed in, in the server order', () => {
    const list = [homework(1, 'IN_PROGRESS'), homework(2, 'SUBMITTED'), homework(3, 'NOT_STARTED'), homework(4, 'GRADED')]
    expect(todoAssignments(list).map((a) => a.assignmentId)).toEqual([1, 3])
  })
})

describe('latestGrade', () => {
  it('is the most recently handed-in graded test, whatever the list order', () => {
    const points = [point(1, '2026-10-01T10:00:00Z'), point(3, '2026-10-08T10:00:00Z'), point(2, '2026-10-05T10:00:00Z')]
    expect(latestGrade(points)?.attemptId).toBe(3)
  })

  it('is null before the first grade', () => {
    expect(latestGrade([])).toBeNull()
  })
})

describe('upcomingDeadlines', () => {
  it('lists open homework soonest first, with recently overdue homework that still misses students on top', () => {
    const list = [
      assignment(1, 5),
      assignment(2, -2), // overdue 2 days, 15 students missing -> needs attention
      assignment(3, 1),
      assignment(4, -3, { done: 20, notStarted: 0 }), // overdue but everyone handed in -> nothing to do
      assignment(5, -30), // overdue a month ago -> old news
    ]
    expect(upcomingDeadlines(list, NOW).map((a) => a.id)).toEqual([2, 3, 1])
  })

  it('shows at most `limit` rows', () => {
    const list = [1, 2, 3, 4, 5, 6, 7].map((d) => assignment(d, d))
    expect(upcomingDeadlines(list, NOW, 5)).toHaveLength(5)
  })

  it('puts open homework everybody handed in after the homework still missing papers, soonest first in each part', () => {
    const list = [
      assignment(1, 1, { done: 20, notStarted: 0 }), // due tomorrow but nothing left to chase
      assignment(2, 4),
      assignment(3, 2, { done: 20, notStarted: 0 }),
      assignment(4, 6),
    ]
    expect(upcomingDeadlines(list, NOW).map((a) => a.id)).toEqual([2, 4, 1, 3])
    expect(upcomingDeadlines(list, NOW, 2).map((a) => a.id)).toEqual([2, 4])
  })
})

describe('allHandedIn', () => {
  it('is true once every student it counts for handed it in, never for a class with no students', () => {
    expect(allHandedIn(assignment(1, 1, { done: 20 }))).toBe(true)
    expect(allHandedIn(assignment(2, 1, { done: 19 }))).toBe(false)
    expect(allHandedIn(assignment(3, 1, { enrolled: 0, done: 0 }))).toBe(false)
  })
})

describe('firstRunSteps', () => {
  it('ticks nothing for a brand-new teacher', () => {
    const steps = firstRunSteps({ classes: 0, students: 0, quizzes: 0, assignments: 0 })
    expect(steps.map((s) => s.label)).toEqual(['Creează o clasă', 'Invită elevii', 'Creează un test', 'Dă-l ca temă'])
    expect(steps.some((s) => s.done)).toBe(false)
  })

  it('ticks each step from the data, in any order', () => {
    const steps = firstRunSteps({ classes: 2, students: 0, quizzes: 1, assignments: 0 })
    expect(steps.map((s) => s.done)).toEqual([true, false, true, false])
  })
})

describe('weekSummary', () => {
  const now = Date.parse('2026-11-25T12:00:00Z')
  const hw = (attemptId: number | null, state: StudentAssignment['state'], late = false) =>
    ({ attemptId, state, late }) as StudentAssignment
  const tried = (attemptId: number, submittedAt: string | null) => ({ attemptId, submittedAt }) as MyAttemptDto

  it('counts homework handed in during the last seven days, and the late ones among it', () => {
    const summary = weekSummary(
      [hw(1, 'GRADED'), hw(2, 'SUBMITTED', true), hw(3, 'GRADED'), hw(4, 'IN_PROGRESS'), hw(null, 'NOT_STARTED')],
      [tried(1, '2026-11-24T08:00:00Z'), tried(2, '2026-11-19T08:00:00Z'), tried(3, '2026-11-10T08:00:00Z'), tried(4, null)],
      now,
    )
    expect(summary).toEqual({ handedIn: 2, late: 1 })
  })
})

describe('studentFirstRunSteps', () => {
  it('ticks nothing for a brand-new student, each step pointing to its page', () => {
    const steps = studentFirstRunSteps({ handedIn: false, reviewed: false, dailyGoalSet: false, enGoalSet: false })
    expect(steps.map((s) => s.key)).toEqual(['test', 'review', 'goal', 'en'])
    expect(steps.map((s) => s.to)).toEqual(['/quizzes', '/review', '/progress', '/plan'])
    expect(steps.every((s) => !s.done)).toBe(true)
  })

  it('ticks off each step from the data alone', () => {
    const steps = studentFirstRunSteps({ handedIn: true, reviewed: false, dailyGoalSet: true, enGoalSet: true })
    expect(steps.filter((s) => s.done).map((s) => s.key)).toEqual(['test', 'goal', 'en'])
  })
})

describe('parentFirstRunSteps', () => {
  it('without a linked child only the first step can be done, and the others stay on Acasă', () => {
    const steps = parentFirstRunSteps({ firstChildId: null, gradeSeen: false, digestReady: false })
    expect(steps.map((s) => s.key)).toEqual(['child', 'grade', 'digest'])
    expect(steps.every((s) => !s.done && s.to === '/')).toBe(true)
  })

  it('with a child the steps open the child pages', () => {
    const steps = parentFirstRunSteps({ firstChildId: 7, gradeSeen: true, digestReady: false })
    expect(steps.map((s) => s.done)).toEqual([true, true, false])
    expect(steps[1].to).toBe('/parent/children/7')
    expect(steps[2].to).toBe('/parent/children/7/saptamana')
  })
})
