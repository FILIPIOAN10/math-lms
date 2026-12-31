import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminContentPage } from '@/pages/AdminContentPage'
import { ApiError, type Book, type Chapter, type ClassSummary, type SchoolClass, type User } from '@/lib/api'
import { clearToasts, readToasts } from '@/lib/toast'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({
  listClasses: vi.fn(),
  listClassSummaries: vi.fn(),
  listActiveUsers: vi.fn(),
  listBooks: vi.fn(),
  listChapters: vi.fn(),
  moveChapter: vi.fn(),
  updateBook: vi.fn(),
  updateChapter: vi.fn(),
  deleteClass: vi.fn(),
  listArchivedClasses: vi.fn(),
  archiveClass: vi.fn(),
  restoreClass: vi.fn(),
  startSchoolYear: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const cls: SchoolClass = { id: 1, name: 'Clasa a 8-a B', description: null } as SchoolClass
const book: Book = { id: 2, schoolClassId: 1, title: 'Matematică, clasa a VIII-a', description: null } as Book
const chapter = (id: number, title: string): Chapter => ({ id, bookId: 2, title, description: null }) as Chapter

function renderAt(path: string) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/content" element={<AdminContentPage />} />
        <Route path="/admin/classes/:classId" element={<p>pagina clasei</p>} />
        <Route path="/admin/classes/:classId/carti" element={<AdminContentPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** The class's "Cărți" tab → its book: the book's chapters, in the order the server keeps them. */
async function openTheBook() {
  renderAt('/admin/classes/1/carti')
  await userEvent.click(await screen.findByRole('button', { name: 'Deschide' }))
  await screen.findByText('Numere reale')
}

describe('AdminContentPage — the chapters of a book', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listArchivedClasses.mockResolvedValue([])
    auth.value = { user: { email: 'a@x.ro', fullName: 'Prof', role: 'ADMIN', status: 'ACTIVE' }, loading: false }
    api.listClasses.mockResolvedValue([cls])
    api.listClassSummaries.mockResolvedValue([])
    api.listActiveUsers.mockResolvedValue([])
    api.listBooks.mockResolvedValue([book])
    api.listChapters.mockResolvedValue([chapter(10, 'Numere reale'), chapter(11, 'Calcul algebric')])
    api.moveChapter.mockResolvedValue(undefined)
  })

  it('a class on the list opens its own page; its menu keeps only what changes the class itself', async () => {
    renderAt('/admin/content')
    const card = await screen.findByTestId('class-card')
    await userEvent.click(within(card).getByRole('button', { name: 'Mai multe acțiuni pentru Clasa a 8-a B' }))
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toContain('Editează')
    expect(items).not.toContain('Pe capitole')
    expect(items).not.toContain('Elevii clasei')
    await userEvent.keyboard('{Escape}')

    await userEvent.click(within(card).getByRole('button', { name: 'Deschide' }))
    expect(await screen.findByText('pagina clasei')).toBeInTheDocument()
  })

  it('the books of a class sit under its tabs, and a class that is not there says so', async () => {
    const { unmount } = renderAt('/admin/classes/1/carti')
    expect(await screen.findByRole('link', { name: 'Cărți' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('class-card')).not.toBeInTheDocument()
    unmount()

    renderAt('/admin/classes/99/carti')
    expect(await screen.findByText('Clasa nu există, nu e a ta sau e în arhivă.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adaugă carte' })).not.toBeInTheDocument()
  })

  it('moves a chapter in the book with "Mută mai jos" / "Mută mai sus", offered only where it can go', async () => {
    await openTheBook()

    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Numere reale' }))
    const firstItems = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(firstItems).toContain('Mută mai jos')
    expect(firstItems).not.toContain('Mută mai sus')

    api.listChapters.mockResolvedValue([chapter(11, 'Calcul algebric'), chapter(10, 'Numere reale')])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mută mai jos' }))

    expect(api.moveChapter).toHaveBeenCalledWith(10, false)
    await waitFor(() => expect(screen.getAllByTestId('content-row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Calcul algebric'), expect.stringContaining('Numere reale'),
    ]))
  })

  it('offers no "Mută mai jos" on the last chapter', async () => {
    await openTheBook()

    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Calcul algebric' }))
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toContain('Mută mai sus')
    expect(items).not.toContain('Mută mai jos')
  })

  async function edit(name: string) {
    await userEvent.click(await screen.findByRole('button', { name: `Mai multe acțiuni pentru ${name}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Editează' }))
  }

  it('renames a book: the dialog starts from what it has, the list shows the new name', async () => {
    api.updateBook.mockResolvedValue(undefined)
    renderAt('/admin/classes/1/carti')
    await edit(book.title)
    const dialog = await screen.findByRole('dialog', { name: 'Editează cartea' })
    const title = within(dialog).getByLabelText('Titlu')
    expect(title).toHaveValue('Matematică, clasa a VIII-a')

    await userEvent.clear(title)
    expect(within(dialog).getByRole('button', { name: 'Salvează' })).toBeDisabled() // no book without a name
    await userEvent.type(title, '  Culegere  ')
    await userEvent.type(within(dialog).getByLabelText('Descriere (opțional)'), 'Ediția 2026')
    api.listBooks.mockResolvedValue([{ ...book, title: 'Culegere' }])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    expect(api.updateBook).toHaveBeenCalledWith(2, 'Culegere', 'Ediția 2026')
    expect(await screen.findByText('Culegere')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Matematică, clasa a VIII-a')).not.toBeInTheDocument()
  })

  it('renames a chapter; a name already in the book is refused and the dialog stays open', async () => {
    await openTheBook()
    await edit('Numere reale')
    const dialog = await screen.findByRole('dialog', { name: 'Editează capitolul' })
    const title = within(dialog).getByLabelText('Titlu')
    expect(title).toHaveValue('Numere reale')

    api.updateChapter.mockRejectedValueOnce(new ApiError(409, 'Există deja un capitol cu acest titlu.'))
    await userEvent.clear(title)
    await userEvent.type(title, 'Calcul algebric')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))
    expect(await within(dialog).findByText('Există deja un capitol cu acest titlu.')).toBeInTheDocument()

    api.updateChapter.mockResolvedValue(undefined)
    api.listChapters.mockResolvedValue([chapter(10, 'Mulțimea numerelor reale'), chapter(11, 'Calcul algebric')])
    await userEvent.clear(title)
    await userEvent.type(title, 'Mulțimea numerelor reale')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    expect(api.updateChapter).toHaveBeenLastCalledWith(10, 'Mulțimea numerelor reale', null)
    expect(await screen.findByText('Mulțimea numerelor reale')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('AdminContentPage — the archive and the new school year', () => {
  const of = (id: number, name: string, archivedAt: string | null = null) => ({ ...cls, id, name, archivedAt })
  const numbers = (classId: number, students: number, managed = true): ClassSummary =>
    ({ classId, students, quizzes: 3, average: 7.5, managed })
  const menuOf = async (name: string) => {
    await userEvent.click(await screen.findByRole('button', { name: `Mai multe acțiuni pentru ${name}` }))
    return (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
  }

  beforeEach(() => {
    clearToasts()
    Object.values(api).forEach((fn) => fn.mockReset())
    auth.value = { user: { email: 'p@x.ro', fullName: 'Prof', role: 'TEACHER', status: 'ACTIVE' }, loading: false }
    api.listClasses.mockResolvedValue([of(1, '5A'), of(2, '8A'), of(3, 'Olimpici')])
    api.listArchivedClasses.mockResolvedValue([of(9, '8A (2025–2026)', '2026-06-20T09:00:00Z')])
    api.listClassSummaries.mockResolvedValue([numbers(1, 24), numbers(2, 1), numbers(9, 26)])
  })

  it('leaves a demo class out: no invitation, no archive, no new school year', async () => {
    api.listClasses.mockResolvedValue([{ ...of(4, 'Clasă de probă'), demo: true }])
    api.listClassSummaries.mockResolvedValue([numbers(4, 6)])
    renderAt('/admin/content')
    expect(await menuOf('Clasă de probă')).toEqual(['Deschide'])
    expect(screen.queryByRole('button', { name: 'Invită elevi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /An școlar nou/ })).not.toBeInTheDocument()
  })

  it('puts a class in the archive after one question, with a way back', async () => {
    api.archiveClass.mockResolvedValue(of(2, '8A (2026–2027)', '2027-06-20T09:00:00Z'))
    api.restoreClass.mockResolvedValue(of(2, '8A'))
    renderAt('/admin/content')
    expect(await menuOf('8A')).toContain('Arhivează')
    await userEvent.click(screen.getByRole('menuitem', { name: 'Arhivează' }))
    const ask = await screen.findByRole('dialog', { name: 'Muți clasa „8A” în arhivă?' })
    expect(ask).toHaveTextContent('Notele rămân')
    expect(ask).toHaveTextContent('Folosește „An școlar nou”')
    expect(api.archiveClass).not.toHaveBeenCalled()

    await userEvent.click(within(ask).getByRole('button', { name: 'Arhivează' }))
    await waitFor(() => expect(api.archiveClass).toHaveBeenCalledWith(2))
    await waitFor(() => expect(api.listArchivedClasses).toHaveBeenCalledTimes(2)) // both lists are asked again
    expect(api.listClasses).toHaveBeenCalledTimes(2)

    const done = readToasts().find((t) => t.message === 'Clasa „8A” e în arhivă.')
    done?.action?.onClick() // „Anulează”
    await waitFor(() => expect(api.restoreClass).toHaveBeenCalledWith(2))
    await waitFor(() => expect(readToasts().map((t) => t.message)).toContain('„8A” e din nou între clasele tale, iar elevii ei o văd.'))
  })

  it('keeps the past years folded under the classes, each opening its own page', async () => {
    api.restoreClass.mockResolvedValue(of(9, '8A (2025–2026)'))
    renderAt('/admin/content')
    const archive = await screen.findByTestId('class-archive')
    expect(archive).not.toHaveAttribute('open')
    expect(within(archive).getByText('Arhivă')).toHaveTextContent('Arhivă · 1 clasă')
    expect(screen.getAllByTestId('class-card')).toHaveLength(3)
    const row = within(archive).getByTestId('archived-class')
    expect(row).toHaveTextContent('8A (2025–2026)')
    expect(row).toHaveTextContent('26 de elevi3 testemedia 7,50arhivată pe 20 iun. 2026')

    expect(await menuOf('8A (2025–2026)')).toEqual(['Scoate din arhivă', 'Editează', 'Șterge'])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Scoate din arhivă' }))
    await waitFor(() => expect(api.restoreClass).toHaveBeenCalledWith(9))

    await userEvent.click(within(screen.getByTestId('archived-class')).getByRole('button', { name: 'Deschide' }))
    expect(await screen.findByText('pagina clasei')).toBeInTheDocument()
  })

  it('says when the archive did not load, and shows none when it is empty', async () => {
    api.listArchivedClasses.mockRejectedValue(new Error('jos'))
    const { unmount } = renderAt('/admin/content')
    expect(await screen.findByText('Clasele din arhivă nu s-au încărcat.')).toBeInTheDocument()
    unmount()

    api.listArchivedClasses.mockResolvedValue([])
    renderAt('/admin/content')
    expect(await screen.findAllByTestId('class-card')).toHaveLength(3)
    expect(screen.queryByTestId('class-archive')).not.toBeInTheDocument()
  })

  async function openNewYear() {
    renderAt('/admin/content')
    await userEvent.click(await screen.findByRole('button', { name: 'An școlar nou' }))
    return screen.findByRole('dialog', { name: 'An școlar nou' })
  }

  it('proposes what every class does and sends it all at once', async () => {
    api.startSchoolYear.mockResolvedValue([of(11, '6A')])
    const dialog = await openNewYear()
    const [fifth, eighth, club] = within(dialog).getAllByTestId('school-year-row')
    expect(fifth).toHaveTextContent('5A · 24 de elevi')
    expect(within(fifth).getByRole('combobox')).toHaveDisplayValue('trec în clasa…')
    expect(within(fifth).getByRole('textbox', { name: 'Clasa în care trec elevii din 5A' })).toHaveValue('6A')
    expect(within(eighth).getByRole('combobox')).toHaveDisplayValue('au terminat')
    expect(within(club).getByRole('combobox')).toHaveDisplayValue('rămân în ea')
    expect(within(dialog).getByRole('status')).toHaveTextContent('2 clase intră în arhivă, 1 clasă nouă se deschide.')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Începe anul nou' }))
    await waitFor(() => expect(api.startSchoolYear).toHaveBeenCalledWith([{ classId: 1, nextName: '6A' }, { classId: 2, nextName: null }]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(readToasts().map((t) => t.message)).toEqual(['Anul școlar nou a început: 1 clasă nouă, 2 clase în arhivă.'])
    expect(api.listClasses).toHaveBeenCalledTimes(2)
  })

  it('follows what the teacher changes, and waits for a name', async () => {
    api.startSchoolYear.mockResolvedValue([])
    const dialog = await openNewYear()
    const start = within(dialog).getByRole('button', { name: 'Începe anul nou' })
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Elevii din 8A' }), 'next')
    const ninth = within(dialog).getByRole('textbox', { name: 'Clasa în care trec elevii din 8A' })
    expect(ninth).toHaveValue('9A')
    await userEvent.clear(ninth)
    expect(start).toBeDisabled()
    await userEvent.type(ninth, ' 9 Real ')
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Elevii din 5A' }), 'stay')
    expect(within(dialog).getByRole('status')).toHaveTextContent('1 clasă intră în arhivă, 1 clasă nouă se deschide.')
    await userEvent.click(start)
    await waitFor(() => expect(api.startSchoolYear).toHaveBeenCalledWith([{ classId: 2, nextName: '9 Real' }]))
  })

  it('offers a co-teacher who only grades neither the archive nor the new year of that class', async () => {
    api.listClassSummaries.mockResolvedValue([numbers(1, 24), numbers(2, 1, false), numbers(9, 26, false)])
    const dialog = await openNewYear()
    expect(within(dialog).getAllByTestId('school-year-row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('5A'), expect.stringContaining('Olimpici')])
    expect(dialog).toHaveTextContent('Clasele în care doar corectezi le mută profesorul lor.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Renunță' }))

    expect(await menuOf('8A')).not.toContain('Arhivează')
    await userEvent.keyboard('{Escape}')
    const row = within(screen.getByTestId('archived-class'))
    expect(row.getByRole('button', { name: 'Deschide' })).toBeInTheDocument()
    expect(row.queryByRole('button', { name: /Mai multe acțiuni/ })).not.toBeInTheDocument()
  })

  it('has nothing to start while every class stays as it is', async () => {
    api.listClasses.mockResolvedValue([of(3, 'Olimpici')])
    const dialog = await openNewYear()
    expect(within(dialog).getByRole('status')).toHaveTextContent('Nicio clasă nu se schimbă.')
    expect(within(dialog).getByRole('button', { name: 'Începe anul nou' })).toBeDisabled()
  })

  it('a refused name keeps the dialog open and says nothing changed', async () => {
    const { ApiError } = await import('@/lib/api')
    api.startSchoolYear.mockRejectedValue(new ApiError(409, 'Există deja o clasă cu numele „6A”.'))
    const dialog = await openNewYear()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Începe anul nou' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Există deja o clasă cu numele „6A”. Nu s-a schimbat nimic.')
    expect(within(dialog).getByRole('button', { name: 'Începe anul nou' })).toBeEnabled()
  })
})

describe('AdminContentPage — deleting a class that still has books and tests', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listArchivedClasses.mockResolvedValue([])
    auth.value = { user: { email: 'a@x.ro', fullName: 'Prof', role: 'ADMIN', status: 'ACTIVE' }, loading: false }
    api.listClasses.mockResolvedValue([cls])
    api.listClassSummaries.mockResolvedValue([])
    api.listActiveUsers.mockResolvedValue([])
  })

  it('deletes it with everything in it only after a second, explicit yes', async () => {
    const { ApiError } = await import('@/lib/api')
    api.deleteClass.mockImplementation(async (_id: number, withContents?: boolean) => {
      if (!withContents) {
        throw new ApiError(409, 'Clasa nu poate fi ștearsă.', new Headers({ 'X-Class-Books': '2', 'X-Class-Quizzes': '1' }))
      }
    })
    renderWithQuery(
      <MemoryRouter>
        <AdminContentPage />
      </MemoryRouter>,
    )
    const askTwice = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Mai multe acțiuni pentru Clasa a 8-a B' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge' }))
      return screen.findByRole('dialog', { name: 'Ștergi clasa „Clasa a 8-a B” cu tot conținutul?' })
    }

    const second = await askTwice()
    expect(second).toHaveTextContent('2 cărți')
    expect(second).toHaveTextContent('1 test')
    await userEvent.click(within(second).getByRole('button', { name: 'Anulează' }))
    expect(api.deleteClass).not.toHaveBeenCalledWith(1, true)

    await userEvent.click(within(await askTwice()).getByRole('button', { name: 'Șterge tot' }))
    await waitFor(() => expect(api.deleteClass).toHaveBeenCalledWith(1, true))
    expect(screen.queryByText('Clasa nu poate fi ștearsă.')).not.toBeInTheDocument()
  })

  it('asks once more when students are writing one of its tests, and then deletes it anyway', async () => {
    const { ApiError } = await import('@/lib/api')
    api.deleteClass.mockImplementation(async (_id: number, withContents?: boolean, stopOpenAttempts?: boolean) => {
      if (!withContents) throw new ApiError(409, 'Clasa nu poate fi ștearsă.', new Headers({ 'X-Class-Books': '0', 'X-Class-Quizzes': '1' }))
      if (!stopOpenAttempts) throw new ApiError(409, 'Testul nu poate fi șters acum.', new Headers({ 'X-Attempts-In-Progress': '1' }))
    })
    renderWithQuery(
      <MemoryRouter>
        <AdminContentPage />
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe acțiuni pentru Clasa a 8-a B' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: /cu tot conținutul/ })).getByRole('button', { name: 'Șterge tot' }))

    const writing = await screen.findByRole('dialog', { name: 'Elevii lucrează chiar acum la un test al clasei. Ștergi oricum?' })
    expect(writing).toHaveTextContent('Clasa a 8-a B')
    await userEvent.click(within(writing).getByRole('button', { name: 'Șterge oricum' }))
    await waitFor(() => expect(api.deleteClass).toHaveBeenCalledWith(1, true, true))
    expect(screen.queryByText('Testul nu poate fi șters acum.')).not.toBeInTheDocument()
  })

  it('deletes several classes at once: tick them, one question, then every one goes', async () => {
    api.listClasses.mockResolvedValue([cls, { ...cls, id: 3, name: 'Clasa a 7-a' }])
    api.deleteClass.mockResolvedValue(undefined)
    renderWithQuery(
      <MemoryRouter>
        <AdminContentPage />
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Selectează Clasa a 8-a B' }))
    expect(screen.getByText('1 clasă selectată')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 clase?' })
    expect(ask).toHaveTextContent('Clasa a 7-a')
    await userEvent.click(within(ask).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteClass).toHaveBeenCalledWith(3))
    expect(api.deleteClass).toHaveBeenCalledWith(1)
  })
})
