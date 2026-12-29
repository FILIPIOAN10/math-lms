import { screen, waitFor, within } from '@testing-library/react'
import type { QueryClient } from '@tanstack/react-query'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminAssignmentsPage } from '@/pages/AdminAssignmentsPage'
import type { AssignmentStudentStatus, AssignmentSummary } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listAssignments: vi.fn(),
  listQuizzes: vi.fn(),
  listClasses: vi.fn(),
  getAssignmentStatus: vi.fn(),
  createAssignments: vi.fn(),
  publishAndAssign: vi.fn(),
  getEarlierQuestions: vi.fn(),
  setAssignmentOverride: vi.fn(),
  grantExtraAttempt: vi.fn(),
  setAssignmentRelease: vi.fn(),
  listDifferentiated: vi.fn(),
  deleteAssignment: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const summary = (id: number, quizTitle: string): AssignmentSummary => ({
  id, quizId: id, quizTitle, schoolClassId: 1, schoolClassName: 'Clasa a 8-a A', dueAt: new Date(Date.now() + 86_400_000).toISOString(),
  overdue: false, enrolled: 2, done: 1, late: 0, inProgress: 0, notStarted: 1, excused: 0, forStudents: 0, availableFrom: null,
})
const status = (studentId: number, fullName: string, state: AssignmentStudentStatus['state']): AssignmentStudentStatus => ({
  studentId, fullName, state, submittedAt: null, late: false, score: null, attemptId: null, ownDueAt: null, excused: false,
})

function renderPage(path: string, client?: QueryClient) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/assignments" element={<AdminAssignmentsPage />} />
      </Routes>
    </MemoryRouter>,
    { client },
  )
}

describe('AdminAssignmentsPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listAssignments.mockResolvedValue([summary(1, 'Fracții'), summary(2, 'Ecuații')])
    api.listQuizzes.mockResolvedValue([])
    api.listClasses.mockResolvedValue([])
    api.listDifferentiated.mockResolvedValue([])
    api.getEarlierQuestions.mockResolvedValue({ timed: false, questions: [] })
    api.getAssignmentStatus.mockResolvedValue([status(7, 'Radu Marin', 'NOT_STARTED'), status(8, 'Ana', 'GRADED')])
  })

  it('searches and filters the homework once there are five', async () => {
    const user = userEvent.setup()
    api.listAssignments.mockResolvedValue([
      summary(1, 'Fracții'),
      summary(2, 'Ecuații'),
      { ...summary(3, 'Procente'), overdue: true },
      { ...summary(4, 'Geometrie'), schoolClassName: 'Clasa a 9-a B', overdue: true },
      summary(5, 'Simulare EN'),
    ])
    renderPage('/admin/assignments')
    await screen.findByText('Procente')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Termen' }), 'overdue')
    expect(screen.getAllByTestId('assignment-row')).toHaveLength(2)

    await user.selectOptions(screen.getByRole('combobox', { name: 'Clasa' }), 'Clasa a 9-a B')
    expect(screen.getAllByTestId('assignment-row')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Șterge filtrele' }))
    await user.type(screen.getByRole('searchbox', { name: /Caută temă/ }), 'fractii')
    expect(screen.getAllByTestId('assignment-row')).toHaveLength(1)
  })

  it('leaves out the tests and the homework of a class in the archive', async () => {
    const test = { description: null, status: 'PUBLISHED', schoolClassId: null, schoolClassName: null }
    api.listQuizzes.mockResolvedValue([{ ...test, id: 1, title: 'Fracții' },
      { ...test, id: 9, title: 'Teză veche', schoolClassId: 5, schoolClassName: '8A (2025–2026)', classArchived: true }])
    api.listClasses.mockResolvedValue([{ id: 1, name: 'Clasa a 8-a A', description: null }])
    api.listDifferentiated.mockResolvedValue([{ id: 3, title: 'Recapitulare veche', classId: 5, className: '8A (2025–2026)',
      dueAt: '2026-05-20T18:00:00Z', students: 3, handedIn: 0, assignmentIds: [31], quizIds: [21], classArchived: true }])
    renderPage('/admin/assignments')
    await screen.findByText('Ecuații')
    expect(screen.queryByText('Recapitulare veche')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Dă o temă' }))
    const tests = within(await screen.findByRole('dialog', { name: 'Dă o temă' })).getByRole('combobox', { name: 'Test' })
    expect(within(tests).getAllByRole('option').map((o) => o.textContent)).toEqual(['Alege un test publicat…', 'Fracții'])
  })

  it('keeps changing and deleting a homework behind the ⋯ menu, deleting last', async () => {
    renderPage('/admin/assignments')
    const row = (await screen.findAllByTestId('assignment-row'))[0]

    expect(within(row).queryByRole('button', { name: 'Șterge' })).not.toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: 'Termen' })).not.toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: /^Mai multe acțiuni pentru / }))

    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toEqual(['Schimbă termenul', 'Șterge tema'])
  })

  it('deletes several homeworks at once: tick them on the left, one question, then every one goes', async () => {
    api.deleteAssignment.mockResolvedValue(undefined)
    renderPage('/admin/assignments')
    await screen.findByText('Fracții')
    expect(screen.queryByRole('button', { name: 'Șterge selectate' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează Fracții · Clasa a 8-a A' }))
    expect(screen.getByText('1 temă selectată')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    expect(screen.getByText('2 teme selectate')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 teme?' })
    expect(ask).toHaveTextContent('Ecuații')
    await userEvent.click(within(ask).getByRole('button', { name: 'Anulează' }))
    expect(api.deleteAssignment).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ștergi 2 teme?' })).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteAssignment).toHaveBeenCalledWith(2))
    expect(api.deleteAssignment).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.queryByText(/selectat/)).not.toBeInTheDocument())
  })

  it('opens who handed in for the homework named in ?open= (the link from Acasă)', async () => {
    renderPage('/admin/assignments?open=2')

    const table = await screen.findByTestId('assignment-status')
    expect(api.getAssignmentStatus).toHaveBeenCalledWith(2)
    expect(within(table).getByText('Radu Marin')).toBeInTheDocument()
    const rows = screen.getAllByTestId('assignment-row')
    expect(within(rows[1]).getByTestId('assignment-status')).toBe(table)
    expect(within(rows[1]).getByRole('button', { name: 'Ascunde' })).toBeInTheDocument()
    expect(within(rows[0]).getByRole('button', { name: 'Cine a predat' })).toBeInTheDocument()
  })

  it('marks catch-up homework with how many students it is for', async () => {
    api.listAssignments.mockResolvedValue([summary(1, 'Fracții'), { ...summary(2, 'Ecuații'), forStudents: 3 }])
    renderPage('/admin/assignments')

    expect(await screen.findByText('Recuperare · doar 3 elevi')).toBeInTheDocument()
    expect(screen.getAllByText(/Recuperare · doar/)).toHaveLength(1)
  })

  it('opens nothing without ?open=', async () => {
    renderPage('/admin/assignments')
    await screen.findAllByTestId('assignment-row')
    expect(api.getAssignmentStatus).not.toHaveBeenCalled()
    expect(screen.queryByTestId('assignment-status')).not.toBeInTheDocument()
  })

  async function openRadusMenu(user: ReturnType<typeof userEvent.setup>) {
    renderPage('/admin/assignments?open=1')
    const table = await screen.findByTestId('assignment-status')
    await user.click(within(table).getByRole('button', { name: 'Excepții pentru Radu Marin' }))
    return (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
  }

  it('excuses one student from their row and shows it in the list', async () => {
    const user = userEvent.setup()
    api.setAssignmentOverride.mockResolvedValue([{ ...status(7, 'Radu Marin', 'NOT_STARTED'), excused: true }])

    expect(await openRadusMenu(user)).toEqual(['Termen doar pentru el/ea', 'Scutește de temă'])
    await user.click(screen.getByRole('menuitem', { name: 'Scutește de temă' }))

    expect(api.setAssignmentOverride).toHaveBeenCalledWith(1, 7, { dueAt: null, excused: true })
    expect(await within(screen.getByTestId('assignment-status')).findByText('Scutit')).toBeInTheDocument()
  })

  it('shows a student\'s own deadline and can put them back on the class one', async () => {
    const user = userEvent.setup()
    const own = new Date(Date.now() + 5 * 86_400_000).toISOString()
    api.getAssignmentStatus.mockResolvedValue([{ ...status(7, 'Radu Marin', 'NOT_STARTED'), ownDueAt: own }])
    api.setAssignmentOverride.mockResolvedValue([status(7, 'Radu Marin', 'NOT_STARTED')])

    const items = await openRadusMenu(user)
    expect(screen.getByTestId('own-due')).toHaveTextContent('termen propriu')
    expect(items).toContain('Înapoi la termenul clasei')
    await user.click(screen.getByRole('menuitem', { name: 'Înapoi la termenul clasei' }))

    expect(api.setAssignmentOverride).toHaveBeenCalledWith(1, 7, { dueAt: null, excused: false })
  })

  it('gives one student a deadline of their own through the deadline dialog', async () => {
    const user = userEvent.setup()
    api.setAssignmentOverride.mockResolvedValue([status(7, 'Radu Marin', 'NOT_STARTED')])

    await openRadusMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Termen doar pentru el/ea' }))
    const dialog = await screen.findByRole('dialog', { name: 'Termen pentru Radu Marin' })
    const input = within(dialog).getByLabelText('Termen')
    await user.clear(input)
    await user.type(input, '2099-01-15T20:00')
    await user.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    expect(api.setAssignmentOverride).toHaveBeenCalledWith(1, 7, {
      dueAt: new Date('2099-01-15T20:00').toISOString(), excused: false,
    })
  })

  it('counts the excused students apart', async () => {
    api.listAssignments.mockResolvedValue([{ ...summary(1, 'Fracții'), excused: 2 }])
    renderPage('/admin/assignments')

    expect(await screen.findByTestId('assignment-counts')).toHaveTextContent('scutiți 2')
  })

  it('gives a student who handed in one more attempt when the test has a limit', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockResolvedValue([{
      id: 1, title: 'Fracții', description: null, status: 'PUBLISHED', schoolClassId: null, schoolClassName: null,
      timeLimitMinutes: null, practiceAllowed: false, chapterId: null, maxAttempts: 1,
    }])
    api.getAssignmentStatus.mockResolvedValue([{ ...status(7, 'Radu Marin', 'GRADED'), attemptId: 300 }])
    api.grantExtraAttempt.mockResolvedValue({ attemptsAllowed: 2 })

    const items = await openRadusMenu(user)
    expect(items).toContain('+1 încercare')
    await user.click(screen.getByRole('menuitem', { name: '+1 încercare' }))

    expect(api.grantExtraAttempt).toHaveBeenCalledWith(300)
    expect(await screen.findByText(/Radu Marin poate da testul de 2 ori/)).toBeInTheDocument()
  })

  it('offers no extra attempt when the test has no limit or the student never handed in', async () => {
    const user = userEvent.setup()
    expect(await openRadusMenu(user)).not.toContain('+1 încercare')
  })

  it('names every class the homework went to', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockResolvedValue([{
      id: 3, title: 'Procente', description: null, status: 'PUBLISHED', schoolClassId: null, schoolClassName: null,
      timeLimitMinutes: null, practiceAllowed: false, chapterId: null, maxAttempts: null,
    }])
    api.listClasses.mockResolvedValue([
      { id: 1, name: 'Clasa a 8-a A', description: null, teacherId: 1 },
      { id: 2, name: 'Clasa a 8-a B', description: null, teacherId: 1 },
    ])
    api.createAssignments.mockResolvedValue([
      { ...summary(3, 'Procente'), schoolClassName: 'Clasa a 8-a A' },
      { ...summary(4, 'Procente'), schoolClassName: 'Clasa a 8-a B' },
    ])
    renderPage('/admin/assignments')
    await screen.findAllByTestId('assignment-row')

    await user.click(screen.getByTestId('assignment-new'))
    await user.selectOptions(screen.getByLabelText('Test'), '3')
    await user.click(screen.getByRole('checkbox', { name: 'Clasa a 8-a A' }))
    await user.click(screen.getByRole('checkbox', { name: 'Clasa a 8-a B' }))
    await user.type(screen.getByLabelText('Termen'), '2099-01-15T20:00')
    await user.click(screen.getByRole('button', { name: 'Dă tema (2 clase)' }))

    expect(api.createAssignments).toHaveBeenCalledWith({
      quizId: 3, schoolClassIds: [1, 2], dueAt: new Date('2099-01-15T20:00').toISOString(), availableFrom: null,
    })
    expect(await screen.findByText(/a fost dată claselor Clasa a 8-a A, Clasa a 8-a B/)).toBeInTheDocument()
  })

  it('a homework that asks older questions again is given together with them, and says so', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockResolvedValue([{
      id: 3, title: 'Procente', description: null, status: 'PUBLISHED', schoolClassId: null, schoolClassName: null,
      timeLimitMinutes: null, practiceAllowed: false, chapterId: null, maxAttempts: null,
    }])
    api.listClasses.mockResolvedValue([{ id: 1, name: 'Clasa a 8-a A', description: null, teacherId: 1 }])
    api.getEarlierQuestions.mockResolvedValue({ timed: false, questions: [31, 32].map((itemId) => ({
      itemId, statement: 'Cât face $2+3$?', image: null, chapter: 'A1 · Fracții', metAt: '2026-11-12T10:00:00Z', knew: 1, students: 4,
    })) })
    api.publishAndAssign.mockResolvedValue(summary(3, 'Procente'))
    renderPage('/admin/assignments')
    await screen.findAllByTestId('assignment-row')

    await user.click(screen.getByTestId('assignment-new'))
    await user.selectOptions(screen.getByLabelText('Test'), '3')
    await screen.findByRole('checkbox', { name: 'Adaugă la final 2 întrebări din capitole mai vechi' })
    await user.type(screen.getByLabelText('Termen'), '2099-01-15T20:00')
    await user.click(screen.getByRole('button', { name: 'Dă tema' }))

    expect(await screen.findByText(/a fost dată clasei Clasa a 8-a A.* La final are și 2 întrebări din capitole mai vechi\./)).toBeInTheDocument()
    expect(api.publishAndAssign).toHaveBeenCalledWith(3, {
      schoolClassId: 1, dueAt: new Date('2099-01-15T20:00').toISOString(), availableFrom: null, earlierItemIds: [31, 32],
    })
    expect(api.createAssignments).not.toHaveBeenCalled()
  })

  it('marks a scheduled homework and gives it to the students now from its menu', async () => {
    const appears = new Date(Date.now() + 2 * 86_400_000).toISOString()
    api.listAssignments.mockResolvedValue([{ ...summary(1, 'Fracții'), availableFrom: appears }, summary(2, 'Ecuații')])
    api.setAssignmentRelease.mockResolvedValue(summary(1, 'Fracții'))
    renderPage('/admin/assignments')

    expect(await screen.findByTestId('assignment-scheduled')).toHaveTextContent(/^Programată · apare /)
    expect(screen.getAllByTestId('assignment-scheduled')).toHaveLength(1)
    const row = screen.getAllByTestId('assignment-row')[0]
    await userEvent.click(within(row).getByRole('button', { name: /^Mai multe acțiuni pentru / }))
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toEqual(['Dă-o acum', 'Mută data apariției', 'Schimbă termenul', 'Șterge tema'])

    await userEvent.click(screen.getByRole('menuitem', { name: 'Dă-o acum' }))

    expect(api.setAssignmentRelease).toHaveBeenCalledWith(1, null)
    expect(await screen.findByText(/Tema „Fracții” e acum vizibilă pentru/)).toBeInTheDocument()
  })

  it('a failed request for the differentiated homework still shows the list, with a retry', async () => {
    api.listDifferentiated.mockRejectedValueOnce(new Error('down')).mockResolvedValue([])
    renderPage('/admin/assignments')
    expect(await screen.findByText('Fracții')).toBeInTheDocument()
    expect(await screen.findByTestId('load-failed')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    await waitFor(() => expect(screen.queryByTestId('load-failed')).not.toBeInTheDocument())
  })

  it('shows the last homework list at once when coming back while the refresh is still in flight', async () => {
    const first = renderPage('/admin/assignments')
    expect(await screen.findByText('Fracții')).toBeInTheDocument()
    first.unmount()

    api.listAssignments.mockImplementationOnce(() => new Promise(() => undefined))
    renderPage('/admin/assignments', first.client) // the same tab, so the same cache
    expect(screen.getByText('Fracții')).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton-card')).not.toBeInTheDocument()
  })
})
