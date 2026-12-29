import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminStudentsPage } from '@/pages/AdminStudentsPage'
import { ApiError, type AdminUserSummary, type InviteLink, type StudentConsent, type User } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false, logout: vi.fn() } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({
  listActiveUsers: vi.fn(),
  listStudentRows: vi.fn(),
  linkParent: vi.fn(),
  createParentInvite: vi.fn(),
  listPendingUsers: vi.fn(),
  approveUser: vi.fn(),
  rejectUser: vi.fn(),
  removeStudent: vi.fn(),
  listStudentConsents: vi.fn(),
  recordPaperConsents: vi.fn(),
  askParentOf: vi.fn(),
  withdrawConsentOf: vi.fn(),
  askStudentAgain: vi.fn(),
  confirmConsents: vi.fn(),
  getPrivacyInfo: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const student = (id: number, fullName: string, parentName: string | null = null): AdminUserSummary => ({
  id, email: `${id}@scoala.ro`, fullName, role: 'STUDENT', parentId: parentName ? 99 : null, parentName,
})

const parentLink: InviteLink = {
  id: 5, kind: 'PARENT', url: 'http://localhost:5173/register?token=codParinte', uses: 0, maxUses: 1,
  expiresAt: '2026-10-18T10:00:00Z', createdAt: '2026-10-11T10:00:00Z', className: null, studentName: 'Ana Pop',
}

function renderPage() {
  return renderWithQuery(
    <MemoryRouter>
      <AdminStudentsPage />
    </MemoryRouter>,
  )
}

describe('AdminStudentsPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    auth.value.user = { email: 'prof@scoala.ro', fullName: 'Prof', role: 'ADMIN', status: 'ACTIVE' }
    api.listActiveUsers.mockImplementation((role: string) =>
      Promise.resolve(role === 'STUDENT' ? [student(1, 'Ana Pop'), student(2, 'Radu Nou', 'Maria Parinte')] : []))
    api.listPendingUsers.mockResolvedValue([])
    api.listStudentRows.mockResolvedValue([])
    api.listStudentConsents.mockResolvedValue([])
    api.getPrivacyInfo.mockResolvedValue({ operator: 'Școala 1', contact: '', version: '2026-12-23', aiQuestions: false, aiPhotos: false })
  })

  it('shows a teacher their students and the parent invite, but nothing only admins do', async () => {
    auth.value.user = { email: 'ana@scoala.ro', fullName: 'Prof Ana', role: 'TEACHER', status: 'ACTIVE' }
    renderPage()

    expect(await screen.findByRole('link', { name: 'Ana Pop' })).toBeInTheDocument()
    expect(screen.getByTestId('parent-invite-1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Leagă' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('pending-accounts')).not.toBeInTheDocument()
    expect(api.listPendingUsers).not.toHaveBeenCalled()
    expect(api.listActiveUsers).not.toHaveBeenCalledWith('PARENT')
    expect(screen.queryByRole('button', { name: /Mai multe acțiuni/ })).not.toBeInTheDocument()
  })

  it('lets an admin remove a student after a clear yes, and drops the row', async () => {
    api.removeStudent.mockResolvedValue(undefined)
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe acțiuni pentru Ana Pop' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge elevul' }))
    const ask = await screen.findByRole('dialog')
    expect(ask).toHaveTextContent('Ștergi elevul Ana Pop?')
    expect(ask).toHaveTextContent('Notele rămân fără nume')
    await userEvent.click(within(ask).getByRole('button', { name: 'Șterge elevul' }))

    expect(api.removeStudent).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Ana Pop' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Radu Nou' })).toBeInTheDocument()
  })

  it('lets an admin delete several students at once: tick them, one question, every one goes', async () => {
    api.removeStudent.mockResolvedValue(undefined)
    renderPage()
    await screen.findByRole('link', { name: 'Ana Pop' })
    expect(screen.queryByRole('button', { name: 'Șterge selectați' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează Ana Pop' }))
    expect(screen.getByText('1 elev selectat')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toți' }))
    expect(screen.getByText('2 elevi selectați')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectați' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 elevi?' })
    expect(ask).toHaveTextContent('Radu Nou')
    expect(ask).toHaveTextContent('Notele rămân fără nume')
    await userEvent.click(within(ask).getByRole('button', { name: 'Șterge elevii' }))

    await waitFor(() => expect(api.removeStudent).toHaveBeenCalledWith(2))
    expect(api.removeStudent).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Ana Pop' })).not.toBeInTheDocument())
    expect(screen.queryByRole('link', { name: 'Radu Nou' })).not.toBeInTheDocument()
  })

  it('gives a teacher no checkboxes: only an admin deletes students', async () => {
    auth.value.user = { email: 'ana@scoala.ro', fullName: 'Prof Ana', role: 'TEACHER', status: 'ACTIVE' }
    renderPage()
    await screen.findByRole('link', { name: 'Ana Pop' })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('removes nobody when the admin says no', async () => {
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe acțiuni pentru Ana Pop' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge elevul' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Anulează' }))

    expect(api.removeStudent).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Ana Pop' })).toBeInTheDocument()
  })

  it('shows each student with their class and latest grade, a dash before the first one', async () => {
    api.listStudentRows.mockResolvedValue([
      { studentId: 1, classes: ['7A', '8B'], lastScore: 8, lastMaxScore: 11 },
      { studentId: 2, classes: [], lastScore: null, lastMaxScore: null },
    ])
    renderPage()

    await screen.findByRole('link', { name: 'Ana Pop' })
    expect(await screen.findByText('7A')).toBeInTheDocument()
    expect(screen.getByTestId('student-classes-1')).toHaveTextContent('8B')
    expect(screen.getByTestId('student-grade-1')).toHaveTextContent('7,55')
    expect(screen.getByTestId('student-classes-2')).toHaveTextContent('—')
    expect(screen.getByTestId('student-grade-2')).toHaveTextContent('—')
  })

  describe('the agreement for the accounts', () => {
    const consent = (studentId: number, over: Partial<StudentConsent> = {}): StudentConsent => ({
      studentId, state: 'NOT_ASKED', parentEmail: null, sentAt: null, answeredBy: null, answeredAt: null, parentName: null,
      ai: false, erasureRequested: false, ...over,
    })
    const given = (studentId: number, over: Partial<StudentConsent> = {}) =>
      consent(studentId, { state: 'GIVEN', answeredBy: 'PAPER', answeredAt: '2026-12-22T10:00:00Z', ...over })
    const openMenu = async (name: string) => {
      await userEvent.click(await screen.findByRole('button', { name: `Mai multe acțiuni pentru ${name}` }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Acordul pentru cont' }))
      return screen.findByRole('dialog')
    }

    it('says nothing about it where the app does not ask, or once everybody has it', async () => {
      const { unmount } = renderPage()
      await screen.findByRole('link', { name: 'Ana Pop' })
      expect(screen.queryByTestId('missing-consents')).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Ana Pop' }))
      expect(screen.queryByRole('menuitem', { name: 'Acordul pentru cont' })).toBeNull()
      unmount()

      api.listStudentConsents.mockResolvedValue([given(1), given(2)])
      renderPage()
      await screen.findByRole('link', { name: 'Ana Pop' })
      await waitFor(() => expect(api.listStudentConsents).toHaveBeenCalledTimes(2))
      expect(screen.queryByTestId('missing-consents')).toBeNull()
    })

    describe('the answers only the teacher can check', () => {
      const sixteen = consent(1, { state: 'TO_CONFIRM', answeredBy: 'STUDENT', answeredAt: '2026-12-22T10:00:00Z' })
      const byEmail = consent(2, {
        state: 'TO_CONFIRM', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-23T10:00:00Z', parentName: 'Ion Pop', parentEmail: 'x@mail.ro',
      })

      it('shows who answered and from where, and opens the account on "Confirm"', async () => {
        api.listStudentConsents.mockResolvedValue([sixteen, byEmail])
        renderPage()
        const card = await screen.findByTestId('consents-to-confirm')
        expect(card).toHaveTextContent('De confirmat (2)')
        expect(card).toHaveTextContent(/Spune că are 16 ani împliniți, pe 22 dec/)
        expect(card).toHaveTextContent(/Ion Pop a răspuns de la x@mail\.ro, pe 23 dec/)
        expect(screen.queryByTestId('missing-consents')).toBeNull() // they are not asked for on paper as well

        api.listStudentConsents.mockResolvedValue([given(1), byEmail])
        await userEvent.click(within(card).getByRole('button', { name: 'Confirm: Ana Pop' }))
        expect(api.confirmConsents).toHaveBeenCalledWith([{ studentId: 1, answeredAt: '2026-12-22T10:00:00Z' }])
        await waitFor(() => expect(screen.getByTestId('consents-to-confirm')).toHaveTextContent('De confirmat (1)'))
      })

      it('confirms several ticked ones together, and offers no way to tick all', async () => {
        api.listStudentConsents.mockResolvedValue([sixteen, byEmail])
        renderPage()
        const card = await screen.findByTestId('consents-to-confirm')
        const ticks = within(card).getAllByRole('checkbox')
        expect(ticks).toHaveLength(2)
        for (const tick of ticks) await userEvent.click(tick)
        await userEvent.click(within(card).getByRole('button', { name: 'Confirm cei bifați (2)' }))
        expect(api.confirmConsents).toHaveBeenCalledWith([
          { studentId: 1, answeredAt: '2026-12-22T10:00:00Z' }, { studentId: 2, answeredAt: '2026-12-23T10:00:00Z' },
        ])
      })

      it('"Nu e părintele" asks for the right address and does not offer the wrong one again', async () => {
        api.listStudentConsents.mockResolvedValue([{ ...byEmail, studentId: 1 }, given(2)])
        renderPage()
        const card = await screen.findByTestId('consents-to-confirm')
        await userEvent.click(within(card).getByRole('button', { name: /^Nu e părintele/ }))
        const dialog = await screen.findByRole('dialog')
        expect(within(dialog).getByRole('button', { name: 'Confirm: e părintele' })).toBeInTheDocument()
        const address = within(dialog).getByLabelText('Emailul părintelui')
        expect(address).toHaveValue('')
        await userEvent.type(address, 'mama@mail.ro')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
        expect(api.askParentOf).toHaveBeenCalledWith(1, 'mama@mail.ro')
        expect(api.confirmConsents).not.toHaveBeenCalled()
      })

      it('an answer that changed meanwhile stays unconfirmed, and the list is loaded again', async () => {
        api.listStudentConsents.mockResolvedValue([sixteen])
        api.confirmConsents.mockRejectedValue(new ApiError(409, 'Răspunsul s-a schimbat între timp.'))
        renderPage()
        const button = await screen.findByRole('button', { name: 'Confirm: Ana Pop' })
        const calls = api.listStudentConsents.mock.calls.length
        await userEvent.click(button)
        await waitFor(() => expect(api.listStudentConsents.mock.calls.length).toBeGreaterThan(calls))
        expect(screen.getByTestId('consents-to-confirm')).toBeInTheDocument()
      })
    })

    it('a teacher ticks the agreements brought on paper, for a class at once', async () => {
      auth.value.user = { email: 'ana@scoala.ro', fullName: 'Prof Ana', role: 'TEACHER', status: 'ACTIVE' }
      api.listStudentConsents.mockResolvedValue([consent(1), consent(2)])
      api.listStudentRows.mockResolvedValue([
        { studentId: 1, classes: ['7A'], lastScore: null, lastMaxScore: null },
        { studentId: 2, classes: ['8B'], lastScore: null, lastMaxScore: null },
      ])
      api.recordPaperConsents.mockResolvedValue(undefined)
      renderPage()
      const card = await screen.findByTestId('missing-consents')
      expect(card).toHaveTextContent('Acordul părinților (2)')
      expect(within(card).getByRole('link', { name: 'Formular de tipărit' })).toHaveAttribute('href', '/admin/acord/tipar')
      expect(within(card).queryByRole('button', { name: /pe hârtie/ })).toBeNull() // nobody is ticked yet

      await userEvent.selectOptions(await within(card).findByLabelText('Clasa elevilor fără acord'), '8B')
      await userEvent.click(within(card).getByRole('checkbox', { name: 'Bifează toți' }))
      api.listStudentConsents.mockResolvedValue([consent(1), given(2)])
      await userEvent.click(within(card).getByRole('button', { name: 'Am acordul pe hârtie (1)' }))

      expect(api.recordPaperConsents).toHaveBeenCalledWith([2], false)
      await waitFor(() => expect(screen.getByTestId('missing-consents')).toHaveTextContent('Acordul părinților (1)'))
      expect(screen.getByTestId('missing-consents')).toHaveTextContent('Ana Pop')
    })

    it('shows the first rows of a long list, and everybody it ticks', async () => {
      const many = Array.from({ length: 12 }, (_, i) => student(i + 1, `Elev ${i + 1}`))
      api.listActiveUsers.mockImplementation((role: string) => Promise.resolve(role === 'STUDENT' ? many : []))
      api.listStudentConsents.mockResolvedValue(many.map((s) => consent(s.id)))
      renderPage()
      const card = await screen.findByTestId('missing-consents')
      expect(within(card).getAllByRole('button', { name: /^Trimite cererea/ })).toHaveLength(8)
      expect(within(card).getByRole('button', { name: 'Arată toți cei 12' })).toBeInTheDocument()
      await userEvent.click(within(card).getByRole('checkbox', { name: 'Bifează toți' }))
      expect(within(card).getAllByRole('button', { name: /^Trimite cererea/ })).toHaveLength(12)
      expect(within(card).getByRole('button', { name: 'Am acordul pe hârtie (12)' })).toBeInTheDocument()
    })

    it('sends the request to an address, or to the linked parent without one', async () => {
      api.listStudentConsents.mockResolvedValue([consent(1), consent(2)])
      api.askParentOf.mockResolvedValue(undefined)
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Trimite cererea: Ana Pop' }))
      let dialog = await screen.findByRole('dialog')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Adresa de email nu e corectă')
      await userEvent.type(within(dialog).getByLabelText('Emailul părintelui'), 'mama@x.ro')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
      expect(api.askParentOf).toHaveBeenCalledWith(1, 'mama@x.ro')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

      await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea: Radu Nou' }))
      dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveTextContent('Cererea merge la Maria Parinte')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
      expect(api.askParentOf).toHaveBeenLastCalledWith(2, null)
    })

    it('from the row of a student with the agreement: who gave it, and that it was taken back', async () => {
      api.listStudentConsents.mockResolvedValue([given(1), given(2)])
      api.withdrawConsentOf.mockResolvedValue(undefined)
      renderPage()
      const dialog = await openMenu('Ana Pop')
      expect(within(dialog).getByTestId('consent-status')).toHaveTextContent('Acord dat pe hârtie')
      expect(within(dialog).queryByRole('button', { name: 'Trimite cererea' })).toBeNull()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Părintele a retras acordul' }))
      expect(api.withdrawConsentOf).toHaveBeenCalledWith(1)
    })

    it('a student who said they are 16: a parent can still be asked, or the student again', async () => {
      api.listStudentConsents.mockResolvedValue([given(1, { answeredBy: 'STUDENT' }), given(2)])
      api.askStudentAgain.mockResolvedValue(undefined)
      renderPage()
      const dialog = await openMenu('Ana Pop')
      expect(dialog).toHaveTextContent('Nu are 16 ani?')
      expect(within(dialog).getByRole('button', { name: 'Trimite cererea' })).toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: 'Părintele a retras acordul' })).toBeNull()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Întreabă din nou elevul' }))
      expect(api.askStudentAgain).toHaveBeenCalledWith(1)
    })

    it('a parent who refused and wants the data deleted is impossible to miss', async () => {
      api.listStudentConsents.mockResolvedValue([
        consent(1, { state: 'REFUSED', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-22T10:00:00Z', erasureRequested: true }), given(2),
      ])
      renderPage()
      const card = await screen.findByTestId('missing-consents')
      expect(card).toHaveTextContent('cere ștergerea datelor')
      await userEvent.click(within(card).getByRole('button', { name: 'Detalii: Ana Pop' }))
      expect(await screen.findByRole('dialog')).toHaveTextContent('un administrator o face cu „Șterge elevul”')
    })

    it('keeps the dialog and the server’s reason when something is refused', async () => {
      api.listStudentConsents.mockResolvedValue([consent(1), given(2)])
      api.recordPaperConsents.mockRejectedValue(new ApiError(409, 'Un elev de pe listă nu mai e în clasele tale.'))
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Trimite cererea: Ana Pop' }))
      const dialog = await screen.findByRole('dialog')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Am acordul pe hârtie' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('nu mai e în clasele tale')
    })

    it('says it when the agreements cannot be loaded, and still lists the students', async () => {
      api.listStudentConsents.mockRejectedValue(new ApiError(500, ''))
      renderPage()
      expect(await screen.findByText('Acordul părinților nu s-a încărcat.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ana Pop' })).toBeInTheDocument()
    })
  })

  it('keeps the long explanation behind a "?"', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByRole('link', { name: 'Ana Pop' })
    expect(screen.queryByText(/valabil 7 zile: părintele/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Despre lista de elevi' }))
    expect(await screen.findByText(/valabil 7 zile: părintele/)).toBeInTheDocument()
  })

  describe('search and filters', () => {
    const five = (role: string) => Promise.resolve(role === 'STUDENT'
      ? [student(1, 'Ana Pop'), student(2, 'Radu Nou'), student(3, 'Ștefan Ene'), student(4, 'Maria Ionescu'), student(5, 'Dan Vasile')]
      : [])
    const inClass = (studentId: number, ...classes: string[]) => ({ studentId, classes, lastScore: null, lastMaxScore: null })

    it('offers none for a short list', async () => {
      renderPage()

      await screen.findByRole('link', { name: 'Ana Pop' })
      expect(screen.queryByTestId('filter-bar')).not.toBeInTheDocument()
    })

    it('finds a student by name, ignoring diacritics, and says how many are left', async () => {
      const user = userEvent.setup()
      api.listActiveUsers.mockImplementation(five)
      renderPage()

      await screen.findByRole('link', { name: 'Ana Pop' })
      await user.type(screen.getByRole('searchbox', { name: /Caută elev/ }), 'stefan')

      expect(screen.getByRole('link', { name: 'Ștefan Ene' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Ana Pop' })).not.toBeInTheDocument()
      expect(within(screen.getByTestId('filter-bar')).getByRole('status')).toHaveTextContent('1 din 5')
    })

    it('filters by class, and says so when nothing matches, with a way back', async () => {
      const user = userEvent.setup()
      api.listActiveUsers.mockImplementation(five)
      api.listStudentRows.mockResolvedValue([inClass(1, '7A'), inClass(2, '8B'), inClass(3, '7A')])
      renderPage()

      await user.selectOptions(await screen.findByRole('combobox', { name: 'Clasa' }), '7A')
      expect(screen.getByRole('link', { name: 'Ana Pop' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ștefan Ene' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Radu Nou' })).not.toBeInTheDocument()

      await user.type(screen.getByRole('searchbox', { name: /Caută elev/ }), 'zzz')
      expect(screen.getByTestId('no-matches')).toBeInTheDocument()

      await user.click(screen.getAllByRole('button', { name: 'Șterge filtrele' })[0])
      expect(screen.getByRole('link', { name: 'Radu Nou' })).toBeInTheDocument()
    })
  })

  it("links each student's name to their page", async () => {
    renderPage()

    expect(await screen.findByRole('link', { name: 'Ana Pop' })).toHaveAttribute('href', '/admin/students/1')
    expect(screen.getByRole('heading', { name: 'Elevi și părinți' })).toBeInTheDocument()
  })

  it('shows waiting accounts only while someone waits, and lists an approved student right away', async () => {
    const user = userEvent.setup()
    api.listPendingUsers.mockResolvedValue([
      { id: 9, email: 'nou@scoala.ro', fullName: 'Elev Nou', requestedRole: 'STUDENT', emailVerified: true },
    ])
    api.approveUser.mockResolvedValue({})
    renderPage()

    const card = await screen.findByTestId('pending-accounts')
    expect(card).toHaveTextContent('Conturi de aprobat (1)')
    expect(card).toHaveTextContent('Elev') // the requested role in Romanian, not STUDENT
    // once approved, the server lists them as a student and no longer as waiting
    api.listActiveUsers.mockImplementation((role: string) =>
      Promise.resolve(role === 'STUDENT' ? [student(1, 'Ana Pop'), student(9, 'Elev Nou')] : []))
    api.listPendingUsers.mockResolvedValue([])
    await user.click(screen.getByRole('button', { name: 'Aprobă' }))

    expect(api.approveUser).toHaveBeenCalledWith(9, 'STUDENT')
    expect(await screen.findByRole('link', { name: 'Elev Nou' })).toBeInTheDocument()
    expect(screen.queryByTestId('pending-accounts')).not.toBeInTheDocument()
  })

  it('shows no approval card when nobody waits', async () => {
    renderPage()

    await screen.findByRole('link', { name: 'Ana Pop' })
    expect(screen.queryByTestId('pending-accounts')).not.toBeInTheDocument()
  })

  it('offers "Invită părintele" only on students who have no parent', async () => {
    renderPage()

    expect(await screen.findByTestId('parent-invite-1')).toBeInTheDocument()
    expect(screen.queryByTestId('parent-invite-2')).not.toBeInTheDocument()
  })

  describe('parent column', () => {
    const parent = (id: number, fullName: string): AdminUserSummary => ({
      id, email: `p${id}@scoala.ro`, fullName, role: 'PARENT', parentId: null, parentName: null,
    })
    const rowOf = async (name: string) => (await screen.findByRole('link', { name })).closest('tr') as HTMLElement

    beforeEach(() => {
      api.listActiveUsers.mockImplementation((role: string) =>
        Promise.resolve(role === 'STUDENT'
          ? [student(1, 'Ana Pop'), student(2, 'Radu Nou', 'Maria Parinte')]
          : [parent(99, 'Maria Parinte'), parent(98, 'Ion Parinte')]))
      api.linkParent.mockResolvedValue({})
    })

    it("shows a linked student's parent with Schimbă, not a list to pick from", async () => {
      renderPage()

      const radu = await rowOf('Radu Nou')
      expect(radu).toHaveTextContent('Maria Parinte')
      expect(within(radu).getByRole('button', { name: 'Schimbă părintele lui Radu Nou' })).toBeInTheDocument()
      expect(within(radu).queryByRole('combobox')).not.toBeInTheDocument()
      expect(within(radu).queryByRole('button', { name: 'Leagă' })).not.toBeInTheDocument()
    })

    it('gives a student with no parent one button, and the list and the invite only once it is pressed', async () => {
      const user = userEvent.setup()
      renderPage()

      const ana = await rowOf('Ana Pop')
      const parentCell = ana.querySelectorAll('td')[3]
      expect(within(parentCell).getAllByRole('button')).toHaveLength(1)
      expect(within(ana).queryByRole('combobox')).not.toBeInTheDocument()
      expect(within(ana).queryByTestId('parent-invite-1')).not.toBeInTheDocument()

      await user.click(within(ana).getByRole('button', { name: 'Adaugă un părinte pentru Ana Pop' }))
      expect(within(ana).getByRole('combobox')).toBeInTheDocument()
      expect(within(ana).getByRole('button', { name: 'Leagă' })).toBeInTheDocument()
      expect(within(ana).getByTestId('parent-invite-1')).toHaveTextContent('Invită părintele')

      await user.click(within(ana).getByRole('button', { name: 'Anulează' }))
      expect(within(ana).queryByRole('combobox')).not.toBeInTheDocument()
    })

    it('links a parent, says so, and puts the list away', async () => {
      const user = userEvent.setup()
      renderPage()

      const ana = await rowOf('Ana Pop')
      await user.click(within(ana).getByRole('button', { name: 'Adaugă un părinte pentru Ana Pop' }))
      await user.selectOptions(within(ana).getByRole('combobox'), '99')
      await user.click(within(ana).getByRole('button', { name: 'Leagă' }))

      expect(api.linkParent).toHaveBeenCalledWith(1, 99)
      expect(await within(ana).findByRole('status')).toHaveTextContent('✓ Legat de Maria Parinte')
      expect(within(ana).queryByRole('combobox')).not.toBeInTheDocument()
      expect(within(ana).getByRole('button', { name: 'Schimbă părintele lui Ana Pop' })).toBeInTheDocument()
    })

    it('opens the list on Schimbă, where the same parent again cannot be linked', async () => {
      const user = userEvent.setup()
      renderPage()

      const radu = await rowOf('Radu Nou')
      await user.click(within(radu).getByRole('button', { name: 'Schimbă părintele lui Radu Nou' }))
      const list = within(radu).getByRole('combobox')
      const link = within(radu).getByRole('button', { name: 'Leagă' })

      await user.selectOptions(list, '99') // Maria, already his parent
      expect(link).toBeDisabled()
      await user.selectOptions(list, '98')
      expect(link).toBeEnabled()

      await user.click(within(radu).getByRole('button', { name: 'Anulează' }))
      expect(within(radu).queryByRole('combobox')).not.toBeInTheDocument()
      expect(api.linkParent).not.toHaveBeenCalled()
    })
  })

  it("shows the student's single-use link to copy", async () => {
    const user = userEvent.setup()
    api.createParentInvite.mockResolvedValue(parentLink)
    renderPage()

    await user.click(await screen.findByTestId('parent-invite-1'))

    expect(api.createParentInvite).toHaveBeenCalledWith(1)
    expect(screen.getByLabelText('Link pentru părintele lui Ana Pop')).toHaveValue(parentLink.url)
    expect(screen.getByText(/O singură folosință/)).toBeInTheDocument()
  })

  it("shows the server's reason when the link is refused", async () => {
    const user = userEvent.setup()
    api.createParentInvite.mockRejectedValue(new ApiError(409, 'Ana Pop are deja un părinte legat (Maria).'))
    renderPage()

    await user.click(await screen.findByTestId('parent-invite-1'))

    expect(await screen.findByText(/are deja un părinte legat/)).toBeInTheDocument()
  })
})
