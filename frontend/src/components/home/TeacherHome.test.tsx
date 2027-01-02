import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TeacherHome } from '@/components/home/TeacherHome'
import type { AdminAttemptSummary } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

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
  listItemFlags: vi.fn(),
  listRunningLive: vi.fn(),
  sendAssignmentReminder: vi.fn(),
  createDemoClass: vi.fn(),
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
  api.listItemFlags.mockResolvedValue([])
  api.listRunningLive.mockResolvedValue([])
})

describe('TeacherHome — the demo class', () => {
  it('is offered while there is no class, and opens once made', async () => {
    api.listClasses.mockResolvedValue([])
    api.createDemoClass.mockResolvedValue({ id: 31, name: 'Clasă de probă', description: null, teacherId: 1, demo: true })
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<TeacherHome canApprove={false} />} />
          <Route path="/admin/classes/31" element={<p>pagina clasei</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Încearcă cu o clasă de probă' }))
    expect(await screen.findByText('pagina clasei')).toBeInTheDocument()
  })

  it('is not offered to a teacher who has one, and does not count as their first class', async () => {
    api.listClasses.mockResolvedValue([{ id: 31, name: 'Clasă de probă', description: null, demo: true }])
    api.listActiveUsers.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([{ id: 1, title: 'Test de probă', schoolClassId: 31 }])
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    expect(await screen.findByText('Creează o clasă')).toBeInTheDocument()
    expect(screen.getByText(/0 din 4/)).toBeInTheDocument()
    expect(screen.queryByTestId('try-demo-class')).not.toBeInTheDocument()
  })
})

describe('TeacherHome — a live test nobody ended', () => {
  const live = { sessionId: 7, quizTitle: 'Ecuații', classId: 1, className: 'Clasa a 8-a', startedAt: new Date(Date.now() - 12 * 60_000).toISOString() }

  it('is the first thing on the page, and leads back to the projector', async () => {
    api.listRunningLive.mockResolvedValue([live])
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    const running = await screen.findByRole('region', { name: 'Test live pornit' })
    const link = within(running).getByRole('link')
    expect(link).toHaveAttribute('href', '/admin/live/7')
    expect(link).toHaveTextContent('Ecuații')
    expect(link).toHaveTextContent('Clasa a 8-a · pornit acum 12 min')
    expect(link).toHaveTextContent('Continuă')
    const toCheck = await screen.findByRole('region', { name: 'De verificat' })
    expect(running.compareDocumentPosition(toCheck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('leaves the page as it is when there is none or the list cannot be read', async () => {
    api.listRunningLive.mockRejectedValue(new Error('500'))
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    expect(await screen.findByRole('region', { name: 'De corectat' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Test live pornit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('TeacherHome — between two school years', () => {
  it('a teacher whose classes are in the archive is not taken for a new one, nor asked about last year\'s tests', async () => {
    api.listClasses.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([{ id: 1, title: 'Fracții', classArchived: true }])
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)

    expect(await screen.findByRole('region', { name: 'De corectat' })).toBeInTheDocument()
    expect(screen.queryByText('Creează o clasă')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'De verificat' })).not.toBeInTheDocument()
  })

  it('a new teacher still gets the first steps', async () => {
    api.listClasses.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([])
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)
    expect(await screen.findByText('Creează o clasă')).toBeInTheDocument()
  })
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

describe('the questions „De ce am greșit?”', () => {
  it('are not listed, nor asked for, while the students\' button is off', async () => {
    api.listExplanationRequests.mockClear().mockResolvedValue([{ quizId: 7, quizTitle: 'Test vechi', students: 2, options: 1 }])
    render(<MemoryRouter><TeacherHome canApprove={false} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Termene' })).toBeInTheDocument()
    expect(screen.queryByText(/Elevii întreabă/)).not.toBeInTheDocument()
    expect(api.listExplanationRequests).not.toHaveBeenCalled()
  })
})
