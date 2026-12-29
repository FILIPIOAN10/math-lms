import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { StudentMistakesSection } from '@/components/mistakes/MistakeSummaries'
import type { MistakeEntry } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const entry = (id: number): MistakeEntry => ({
  id, itemId: id, source: 'TEST', quizTitle: 'Simulare', type: 'OPEN', statement: `Greșeala ${id}`, image: null, points: 5,
  options: [], selectedOptionId: null, numericAnswer: null, attemptId: 7, photoIds: [], awardedPoints: 0, keyHidden: false,
  solution: null, correctNumeric: null, parts: [], teacherComment: null, mistakeNote: null, studentNote: null,
  chapter: { id: 3, code: 'A3', title: 'Fracții', ready: true, revisionTopic: null },
  learned: false, correctStreak: 0, firstWrongAt: '2026-12-01T10:00:00Z', lastWrongAt: '2026-12-01T10:00:00Z',
})

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getStudentMistakes: () => Promise.resolve({
    open: 12, learned: 0,
    chapters: [{ chapterId: 3, code: 'A3', title: 'Fracții', open: 12, learned: 0, entries: Array.from({ length: 12 }, (_, i) => entry(i + 1)) }],
  }),
}))

it("the student's notebook is drawn only once the teacher opens it, the first mistakes and then the rest", async () => {
  renderWithQuery(<MemoryRouter><StudentMistakesSection studentId={5} /></MemoryRouter>)
  const folded = await screen.findByTestId<HTMLDetailsElement>('student-mistakes')
  expect(screen.getByText('Caiet de greșeli (12 de lucrat · 0 învățate)')).toBeInTheDocument()
  expect(screen.queryAllByTestId('mistake-card')).toHaveLength(0)

  folded.open = true
  fireEvent(folded, new Event('toggle'))
  expect(screen.getAllByTestId('mistake-card')).toHaveLength(5)
  fireEvent.click(screen.getByRole('button', { name: 'Arată încă (mai sunt 7)' }))
  expect(screen.getAllByTestId('mistake-card')).toHaveLength(12)
})
