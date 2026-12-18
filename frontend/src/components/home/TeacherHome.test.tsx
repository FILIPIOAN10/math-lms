import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TeacherHome } from '@/components/home/TeacherHome'
import type { AdminAttemptSummary } from '@/lib/api'

const api = vi.hoisted(() => ({
  listAttemptsForGrading: vi.fn(),
  listPendingUsers: vi.fn(),
  listAssignments: vi.fn(),
  listDifferentiated: vi.fn(),
  getAssignmentStatus: vi.fn(),
  listClasses: vi.fn(),
  listActiveUsers: vi.fn(),
  listQuizzes: vi.fn(),
  listQuizSummaries: vi.fn(),
  listExplanationRequests: vi.fn(),
  sendAssignmentReminder: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const paper = (id: number, studentName: string): AdminAttemptSummary => ({
  attemptId: id, quizId: 1, quizTitle: 'Fracții', studentId: id, studentName, status: 'SUBMITTED',
  submittedAt: new Date().toISOString(), score: null, maxScore: 11, schoolClassName: null,
})

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  api.listAttemptsForGrading.mockResolvedValue([paper(1, 'Ana'), paper(2, 'Radu')])
  api.listPendingUsers.mockResolvedValue([])
  api.listAssignments.mockResolvedValue([])
  api.listDifferentiated.mockResolvedValue([])
  api.listClasses.mockResolvedValue([{ id: 1, name: 'Clasa a 8-a', description: null }])
  api.listActiveUsers.mockResolvedValue([{ id: 4 }])
  api.listQuizzes.mockResolvedValue([{ id: 1, title: 'Fracții' }])
  api.listQuizSummaries.mockResolvedValue([{ quizId: 1, questions: 3, papers: 6, average: 5, dueAt: null, toCheck: 2 }])
  api.listExplanationRequests.mockResolvedValue([])
})

describe('TeacherHome — an answer key that looks wrong', () => {
  it('comes before the papers to grade: it would mark every one of them wrong', async () => {
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    const toCheck = await screen.findByRole('region', { name: 'De verificat' })
    const toGrade = screen.getByRole('region', { name: 'De corectat' })
    expect(toCheck.compareDocumentPosition(toGrade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('names the test, says it is only a suspicion, and leads straight to checking it', async () => {
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    const toCheck = await screen.findByRole('region', { name: 'De verificat' })
    const link = within(toCheck).getByRole('link')
    expect(link).toHaveTextContent('Fracții')
    expect(link).toHaveTextContent('2 întrebări cu răspunsul marcat de verificat')
    expect(link).toHaveTextContent('Poate fi o greșeală în barem')
    expect(link).toHaveTextContent('Verifică răspunsurile')
    expect(link).toHaveAttribute('href', '/admin/quizzes/1/stats')
  })
})
