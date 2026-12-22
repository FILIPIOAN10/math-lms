import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminContentPage } from '@/pages/AdminContentPage'
import type { Book, Chapter, SchoolClass, User } from '@/lib/api'

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({
  listClasses: vi.fn(),
  listClassSummaries: vi.fn(),
  listActiveUsers: vi.fn(),
  listBooks: vi.fn(),
  listChapters: vi.fn(),
  moveChapter: vi.fn(),
  deleteClass: vi.fn(),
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
    expect(await screen.findByText('Clasa nu există sau nu e a ta.')).toBeInTheDocument()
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
})

describe('AdminContentPage — deleting a class that still has books and tests', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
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
