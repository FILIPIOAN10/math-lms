import { describe, expect, it } from 'vitest'
import type { MyAttemptDto, OfferedQuiz, StudentAssignment } from '@/lib/api'
import { buildQuizCards } from '@/lib/quizCards'

const quiz = (id: number, over: Partial<OfferedQuiz> = {}) => ({
  id, title: `Test ${id}`, description: null, timeLimitMinutes: null, practiceAllowed: true, maxAttempts: null,
  attemptsUsed: 0, blockedBy: null, ...over,
}) as OfferedQuiz
const attempt = (attemptId: number, quizId: number, over: Partial<MyAttemptDto> = {}): MyAttemptDto => ({
  attemptId, quizId, quizTitle: `Test ${quizId}`, status: 'GRADED', startedAt: '2026-12-01T10:00:00Z',
  submittedAt: '2026-12-01T10:30:00Z', score: 7, mode: 'TEST', maxScore: 10, newResult: false, ...over,
} as MyAttemptDto)
const homework = (quizId: number, over: Partial<StudentAssignment> = {}) => ({
  assignmentId: quizId * 10, quizId, quizTitle: `Tema ${quizId}`, schoolClassName: '7A', dueAt: '2026-12-30T20:00:00Z',
  state: 'NOT_STARTED', late: false, overdue: false, attemptId: null, timeLimitMinutes: 30, excused: false, ...over,
}) as StudentAssignment

describe('buildQuizCards', () => {
  it('a test being written comes first, then homework, then the free tests', () => {
    const { todo } = buildQuizCards(
      [quiz(1), quiz(2, { timeLimitMinutes: 20 }), quiz(3)],
      [homework(2)],
      [attempt(30, 3, { status: 'IN_PROGRESS', submittedAt: null, score: null })],
    )
    expect(todo.map((c) => [c.quizId, c.state])).toEqual([[3, 'in-progress'], [2, 'todo'], [1, 'todo']])
    expect(todo[1].timeLimitMinutes).toBe(20) // the offered quiz's limit wins over the homework copy
  })

  it('the highest grade counts, the earlier attempt on a tie', () => {
    const { done } = buildQuizCards([quiz(1)], [], [
      attempt(12, 1, { score: 8, submittedAt: '2026-12-03T10:00:00Z' }),
      attempt(11, 1, { score: 8, submittedAt: '2026-12-02T10:00:00Z' }),
      attempt(10, 1, { score: 5, submittedAt: '2026-12-01T10:00:00Z' }),
    ])
    expect(done[0].counted?.attemptId).toBe(11)
    expect(done[0].gradedCount).toBe(3)
    expect(done[0].state).toBe('graded')
  })

  it('a paper still to be graded waits; a grade not opened yet is the one shown and goes first', () => {
    const { done } = buildQuizCards([quiz(1), quiz(2)], [], [
      attempt(20, 2, { status: 'SUBMITTED', score: null, submittedAt: '2026-12-10T10:00:00Z' }),
      attempt(11, 1, { submittedAt: '2026-12-02T10:00:00Z' }),
      attempt(10, 1, { newResult: true, submittedAt: '2026-12-01T10:00:00Z' }),
    ])
    expect(done.map((c) => [c.quizId, c.state])).toEqual([[1, 'graded'], [2, 'waiting']])
    expect(done[0].shown?.attemptId).toBe(10)
    expect(done[0].newResult).toBe(true)
  })

  it('a test withdrawn by the teacher keeps its history; only practised, it says so', () => {
    const { todo, done } = buildQuizCards([], [], [
      attempt(40, 4, { mode: 'PRACTICE', status: 'SUBMITTED', score: null }),
      attempt(50, 5, { quizTitle: 'Test vechi' }),
    ])
    expect(todo).toHaveLength(0)
    expect(done.find((c) => c.quizId === 4)?.state).toBe('practised')
    const old = done.find((c) => c.quizId === 5)!
    expect(old.available).toBe(false)
    expect(old.title).toBe('Test vechi')
  })

  it('an open practice is flagged, without making the test "in progress"', () => {
    const { todo } = buildQuizCards([quiz(1)], [], [attempt(10, 1, { mode: 'PRACTICE', status: 'IN_PROGRESS', score: null, submittedAt: null })])
    expect(todo[0].state).toBe('todo')
    expect(todo[0].practiceOpen).toBe(true)
  })

  it('homework already handed in is no longer to do', () => {
    const { todo, done } = buildQuizCards([], [homework(6, { state: 'SUBMITTED' as StudentAssignment['state'] })],
      [attempt(60, 6, { status: 'SUBMITTED', score: null })])
    expect(todo).toHaveLength(0)
    expect(done[0].state).toBe('waiting')
    expect(done[0].assignment?.assignmentId).toBe(60)
    expect(done[0].timeLimitMinutes).toBe(30) // no longer offered: the homework still knows its limit
  })
})
