import { describe, expect, it } from 'vitest'
import type { AdminAttemptSummary } from '@/lib/api'
import { groupByQuiz } from '@/lib/grading'

const paper = (attemptId: number, quizId: number, quizTitle: string) =>
  ({ attemptId, quizId, quizTitle }) as AdminAttemptSummary

describe('groupByQuiz', () => {
  it('gathers the waiting papers of each test in queue order, for "Corectează pe întrebare"', () => {
    const groups = groupByQuiz([paper(7, 2, 'Fracții'), paper(3, 1, 'Ecuații'), paper(9, 2, 'Fracții'), paper(4, 1, 'Ecuații')])

    expect(groups).toEqual([
      { quizId: 2, quizTitle: 'Fracții', attemptIds: [7, 9] },
      { quizId: 1, quizTitle: 'Ecuații', attemptIds: [3, 4] },
    ])
  })

  it('leaves out a test with a single paper: question by question is then the same as opening it', () => {
    expect(groupByQuiz([paper(7, 2, 'Fracții'), paper(3, 1, 'Ecuații'), paper(9, 2, 'Fracții')]))
      .toEqual([{ quizId: 2, quizTitle: 'Fracții', attemptIds: [7, 9] }])
  })
})
