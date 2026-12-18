import { describe, expect, it } from 'vitest'
import { foldDifferentiated, foldDifferentiatedQuizzes } from '@/lib/differentiation'
import type { AssignmentSummary, DifferentiatedHomework } from '@/lib/api'

const homework = (over: Partial<DifferentiatedHomework> = {}): DifferentiatedHomework => ({
  id: 7, title: 'Temă pe A3', classId: 1, className: '8B', dueAt: '2026-12-20T18:00:00Z', students: 3, handedIn: 1,
  assignmentIds: [11, 12, 13], quizIds: [21, 22, 23], ...over,
})

const assignment = (id: number, over: Partial<AssignmentSummary> = {}): AssignmentSummary => ({
  id, quizId: id + 10, quizTitle: `Q${id}`, schoolClassId: 1, schoolClassName: '8B', dueAt: '2026-12-20T18:00:00Z',
  overdue: false, enrolled: 1, done: 0, late: 0, inProgress: 0, notStarted: 1, excused: 0, forStudents: 1,
  availableFrom: null, ...over,
})

describe('foldDifferentiatedQuizzes', () => {
  it("folds the students' tests of a homework into one entry where the first stood, the others untouched", () => {
    const quizzes = [{ id: 5 }, { id: 22 }, { id: 6 }, { id: 21 }, { id: 23 }]
    const entries = foldDifferentiatedQuizzes(quizzes, [homework()])
    expect(entries).toEqual([
      { quiz: { id: 5 } },
      { homework: homework(), quizzes: [{ id: 22 }, { id: 21 }, { id: 23 }] },
      { quiz: { id: 6 } },
    ])
  })

  it('keeps every test as it is without differentiated homework (or a list from before quizIds)', () => {
    const quizzes = [{ id: 21 }, { id: 22 }]
    expect(foldDifferentiatedQuizzes(quizzes, [])).toEqual([{ quiz: { id: 21 } }, { quiz: { id: 22 } }])
    const old = { ...homework(), quizIds: undefined } as unknown as DifferentiatedHomework
    expect(foldDifferentiatedQuizzes(quizzes, [old])).toHaveLength(2)
  })
})

describe('foldDifferentiated', () => {
  it("adds the students' homeworks up into one row under the homework's title, with who still owes it", () => {
    const sentEarlier = '2026-12-18T08:00:00Z'
    const sentLater = '2026-12-18T10:00:00Z'
    const rows = foldDifferentiated([
      assignment(4, { quizTitle: 'Funcții', enrolled: 20, done: 5, forStudents: 0 }),
      assignment(11, { done: 1, notStarted: 0, manualReminderAt: sentEarlier }),
      assignment(12, { manualReminderAt: sentLater }),
      assignment(13, { inProgress: 1, notStarted: 0 }),
    ], [homework()])

    expect(rows.map((r) => r.quizTitle)).toEqual(['Funcții', 'Temă pe A3'])
    expect(rows[1]).toMatchObject({
      id: 11, differentiatedId: 7, enrolled: 3, done: 1, inProgress: 1, notStarted: 1, forStudents: 3,
      members: [12, 13], manualReminderAt: sentLater, overdue: false,
    })
    expect(rows[0].differentiatedId).toBeUndefined()
  })

  it('is overdue only when every per-student homework is', () => {
    const rows = foldDifferentiated([assignment(11, { overdue: true }), assignment(12)], [homework()])
    expect(rows[0].overdue).toBe(false)
  })
})
