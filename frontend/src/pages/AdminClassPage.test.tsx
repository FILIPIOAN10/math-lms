import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type AssignmentSummary } from '@/lib/api'
import { AdminClassPage } from '@/pages/AdminClassPage'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({
  listClasses: vi.fn(), getClassReview: vi.fn(), listStudentRows: vi.fn(), listAssignments: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
// The pieces have their own tests; here they only say they are there.
vi.mock('@/components/Announcements', () => ({ ClassAnnouncements: () => <p>anunțuri</p> }))
vi.mock('@/components/Gamification', () => ({ LeaderboardSwitch: () => <p>clasament</p> }))
vi.mock('@/components/ClassInviteDialog', () => ({ ClassInviteDialog: () => <p>dialog invitație</p> }))
vi.mock('@/components/content/ContentDialogs', () => ({ EnrollDialog: () => <p>dialog elevi</p> }))

const review = (studentId: number, fullName: string, doneToday: number, remainingToday: number, streak: number) =>
  ({ studentId, fullName, doneToday, remainingToday, streak, totalCards: 9, mastered: 2, lastReviewOn: null })

const homework = (over: Partial<AssignmentSummary>): AssignmentSummary => ({
  id: 1, quizId: 1, quizTitle: 'Fracții', schoolClassId: 8, schoolClassName: 'Clasa a 8-a',
  dueAt: new Date(Date.now() + 86_400_000).toISOString(), overdue: false, enrolled: 2, done: 1, late: 0, inProgress: 0,
  notStarted: 1, excused: 0, forStudents: 0, availableFrom: null, ...over,
})

function renderPage(id = 8) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[`/admin/classes/${id}`]}>
      <Routes><Route path="/admin/classes/:classId" element={<AdminClassPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('AdminClassPage', () => {
  beforeEach(() => {
    api.listClasses.mockReset().mockResolvedValue([{ id: 8, name: 'Clasa a 8-a', description: null }])
    api.getClassReview.mockReset().mockResolvedValue([review(5, 'Radu Nou', 0, 0, 0), review(4, 'Ana Student', 5, 1, 4)])
    api.listStudentRows.mockReset().mockResolvedValue([
      { studentId: 4, classes: ['Clasa a 8-a'], lastScore: 10, lastMaxScore: 10 },
      { studentId: 5, classes: ['Clasa a 8-a'], lastScore: null, lastMaxScore: null },
    ])
    api.listAssignments.mockReset().mockResolvedValue([])
  })

  it('lists the students by name with the latest grade and the daily review, each leading to their page', async () => {
    renderPage()
    const table = await screen.findByRole('table', { name: 'Elevii clasei' })
    await within(table).findByText('10')
    const [, ana, radu] = within(table).getAllByRole('row')
    expect(ana).toHaveTextContent('Ana Student105 / 64 zile')
    expect(within(ana).getByRole('link', { name: 'Ana Student' })).toHaveAttribute('href', '/admin/students/4')
    expect(radu).toHaveTextContent('Radu Nou———')
    expect(screen.getByText('2 elevi')).toBeInTheDocument()
  })

  it('leads to the other pages of the class', async () => {
    renderPage()
    const tabs = await screen.findByRole('navigation', { name: 'Clasa' })
    expect(within(tabs).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Elevi', '/admin/classes/8'], ['Rezultate', '/admin/classes/8/mastery'],
      ['Cărți', '/admin/classes/8/carti'], ['Rapoarte', '/admin/classes/8/rapoarte'],
    ])
    expect(within(tabs).getByRole('link', { name: 'Elevi' })).toHaveAttribute('aria-current', 'page')
  })

  it("shows only this class's homework, not another class's nor a few students' own", async () => {
    api.listAssignments.mockResolvedValue([
      homework({}),
      homework({ id: 2, quizTitle: 'Altă clasă', schoolClassId: 9 }),
      homework({ id: 3, quizTitle: 'Recuperare', forStudents: 1 }),
    ])
    renderPage()
    const row = await screen.findByTestId('class-homework')
    expect(row).toHaveTextContent('Fracții')
    expect(row).toHaveTextContent('1 / 2 predate')
    expect(screen.queryByText('Altă clasă')).not.toBeInTheDocument()
    expect(screen.queryByText('Recuperare')).not.toBeInTheDocument()
  })

  it('still lists the students when the grades cannot load, and says so', async () => {
    api.listStudentRows.mockRejectedValue(new Error('jos'))
    renderPage()
    expect(await screen.findByText('Temele sau ultimele note nu s-au încărcat.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ana Student' })).toBeInTheDocument()
  })

  it('invites and enrols students from the page itself', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Invită elevi' }))
    expect(screen.getByText('dialog invitație')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă sau scoate elevi' }))
    expect(screen.getByText('dialog elevi')).toBeInTheDocument()
  })

  it("a class that is not there, or not the teacher's, says so", async () => {
    renderPage(99)
    expect(await screen.findByText('Clasa nu există sau nu e a ta.')).toBeInTheDocument()
  })
})
