import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AssignmentSummary } from '@/lib/api'
import { AdminClassPage } from '@/pages/AdminClassPage'
import { renderWithQuery } from '@/test/query'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listClasses: vi.fn(), getClassReview: vi.fn(), listStudentRows: vi.fn(), listAssignments: vi.fn(),
  listArchivedClasses: vi.fn(), getClassGradebook: vi.fn(), restoreClass: vi.fn(), listClassSummaries: vi.fn(),
  listEnChapters: vi.fn(), startExitTicket: vi.fn(), deleteDemoClass: vi.fn(),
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
    api.listArchivedClasses.mockReset().mockResolvedValue([])
    api.listClassSummaries.mockReset().mockResolvedValue([])
  })

  it('on a demo class says so, invites nobody, and deletes it only after a yes', async () => {
    api.listClasses.mockResolvedValue([{ id: 8, name: 'Clasă de probă', description: null, demo: true }])
    api.deleteDemoClass.mockResolvedValue(undefined)
    renderPage()
    const banner = await screen.findByTestId('demo-class-banner')
    expect(screen.queryByRole('button', { name: 'Invită elevi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adaugă sau scoate elevi' })).not.toBeInTheDocument()

    await userEvent.click(within(banner).getByRole('button', { name: 'Șterge clasa de probă' }))
    const dialog = await screen.findByRole('dialog')
    expect(api.deleteDemoClass).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Șterge clasa de probă' }))
    await waitFor(() => expect(api.deleteDemoClass).toHaveBeenCalledTimes(1))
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

  it('starts an exit ticket on the chapter chosen, and says why when it cannot', async () => {
    api.listEnChapters.mockResolvedValue([
      { id: 3, code: 'A3', title: 'Procente', area: 'ALGEBRA', position: 1, parentId: null, bookPage: null, photoCount: 0, exampleCount: 0 },
      { id: 31, code: 'A3S1', title: 'Scumpiri', area: 'ALGEBRA', position: 2, parentId: 3, bookPage: null, photoCount: 0, exampleCount: 0 },
    ])
    api.startExitTicket.mockRejectedValueOnce(new ApiError(409, 'În testele tale nu e niciuna.')).mockResolvedValue({ sessionId: 12, code: '123456' })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Bilet de ieșire' }))
    await screen.findByRole('option', { name: 'A3 Procente' })
    expect(screen.queryByRole('option', { name: /Scumpiri/ })).toBeNull()
    await userEvent.selectOptions(screen.getByLabelText('Ce ați lucrat azi'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('nu e niciuna')
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    await waitFor(() => expect(api.startExitTicket).toHaveBeenLastCalledWith({ classId: 8, enChapterId: 3, timerSeconds: 60 }))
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

  describe('a class in the archive', () => {
    const old = { id: 5, name: '8A (2025–2026)', description: null, teacherId: 1, archivedAt: '2026-06-20T09:00:00Z' }

    beforeEach(() => {
      api.listArchivedClasses.mockResolvedValue([old])
      api.getClassGradebook.mockReset().mockResolvedValue({
        className: old.name,
        tests: [{ quizId: 31, title: 'Teză' }, { quizId: 32, title: 'Radicali' }],
        students: [
          { studentId: 4, fullName: 'Ana Pop', grades: [7.75, 10], average: 8.88 },
          { studentId: 6, fullName: 'Dan Ene', grades: [null, 4], average: 4 },
        ],
      })
      api.restoreClass.mockReset().mockResolvedValue({ ...old, name: '8A', archivedAt: null })
    })

    it('is its gradebook, to read: no tabs, no homework, no links to students who may have left', async () => {
      renderPage(5)
      const table = await screen.findByRole('table', { name: 'Catalogul clasei' })
      expect(screen.getByRole('heading', { name: '8A (2025–2026)' })).toBeInTheDocument()
      expect(screen.getByText(/^2 elevi · în arhivă din 20 iun. 2026: se poate doar citi/)).toBeInTheDocument()
      const [head, ana, dan] = within(table).getAllByRole('row')
      expect(head).toHaveTextContent('ElevMediaTezăRadicali')
      expect(ana).toHaveTextContent('Ana Pop8,887,7510')
      expect(dan).toHaveTextContent('Dan Ene4—4')
      expect(within(table).getByRole('link', { name: 'Teză' })).toHaveAttribute('href', '/admin/quizzes/31/stats')
      expect(within(ana).queryByRole('link')).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Clasa' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Invită elevi' })).not.toBeInTheDocument()
    })

    it('downloads the grades of the whole class, or of a semester of its own year', async () => {
      renderPage(5)
      await userEvent.click(await screen.findByRole('button', { name: 'Descarcă notele' }))
      const dialog = await screen.findByRole('dialog', { name: 'Descarcă notele' })
      expect(within(dialog).getByRole('radio', { name: 'Toate notele' })).toBeChecked()
      expect(within(dialog).getByRole('radio', { name: 'Semestrul I (1 sept. 2025 – 31 ian. 2026)' })).toBeInTheDocument()
    })

    it('comes back as it was, on its own page', async () => {
      renderPage(5)
      await screen.findByRole('table', { name: 'Catalogul clasei' })
      api.listClasses.mockResolvedValue([{ id: 5, name: '8A', description: null }])
      api.listArchivedClasses.mockResolvedValue([])
      await userEvent.click(screen.getByRole('button', { name: 'Scoate din arhivă' }))

      expect(await screen.findByRole('button', { name: 'Invită elevi' })).toBeInTheDocument()
      expect(api.restoreClass).toHaveBeenCalledWith(5)
      expect(screen.getByRole('heading', { name: '8A' })).toBeInTheDocument()
      expect(screen.queryByText('Clasa nu există sau nu e a ta.')).not.toBeInTheDocument()
    })

    it('a co-teacher who only grades there reads it, and leaves it where it is', async () => {
      api.listClassSummaries.mockResolvedValue([{ classId: 5, students: 2, quizzes: 2, average: 6.44, managed: false }])
      renderPage(5)
      await screen.findByRole('table', { name: 'Catalogul clasei' })
      expect(screen.getByRole('button', { name: 'Descarcă notele' })).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Scoate din arhivă' })).not.toBeInTheDocument())
    })

    it('says what it was when it has no grades or no students', async () => {
      api.getClassGradebook.mockResolvedValue({ className: old.name, tests: [], students: [
        { studentId: 4, fullName: 'Ana Pop', grades: [], average: null }] })
      const { unmount } = renderPage(5)
      expect(await screen.findByText('Clasa nu are nicio notă.')).toBeInTheDocument()
      expect(screen.getByRole('rowheader', { name: 'Ana Pop' })).toBeInTheDocument()
      unmount()

      api.getClassGradebook.mockResolvedValue({ className: old.name, tests: [], students: [] })
      renderPage(5)
      expect(await screen.findByText('Clasa nu avea niciun elev.')).toBeInTheDocument()
    })
  })
})
