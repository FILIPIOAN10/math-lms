import { act, screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/AppShell'
import { isNewPage } from '@/lib/shell'
import { ErrorState } from '@/components/ErrorState'
import type { User } from '@/lib/api'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'

const usage = vi.hoisted(() => ({ track: vi.fn() }))
vi.mock('@/lib/usage', () => usage)

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false, logout: vi.fn() } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({
  listPendingUsers: vi.fn(),
  listFeedback: vi.fn(() => Promise.resolve([] as unknown[])),
  listAttemptsForGrading: vi.fn(),
  getMyAttempts: vi.fn(),
  getStudentTutor: vi.fn(() => Promise.resolve({ enabled: false, dailyLimit: 0, remainingToday: 0, openTest: null })),
  listQuizzes: vi.fn(() => Promise.resolve([])),
  listActiveUsers: vi.fn(() => Promise.resolve([])),
  listEnChapters: vi.fn(() => Promise.resolve([])),
  getUnreadNotificationCount: vi.fn(() => Promise.resolve(0)),
  listNotifications: vi.fn(() => Promise.resolve([])),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const user = (over: Partial<User>): User => ({
  email: 'x@scoala.ro', fullName: 'Ana Student', role: 'STUDENT', status: 'ACTIVE', ...over,
})

function renderShell(path = '/') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<p>pagina acasă</p>} />
          <Route path="/quizzes" element={<p>pagina teste</p>} />
          <Route path="/admin/students" element={<p>pagina elevi</p>} />
          <Route path="/admin/grading" element={<p>pagina corectură</p>} />
          <Route path="/admin/assignments" element={<p>pagina teme</p>} />
          <Route path="/admin/students/:id" element={<p>pagina elev</p>} />
          <Route path="/capitole" element={<p>pagina capitole</p>} />
          <Route path="/admin/en-chapters" element={<p>pagina capitole admin</p>} />
          <Route path="/admin/quizzes/ai-import" element={<p>pagina import</p>} />
          <Route path="/content" element={<p>pagina conținut</p>} />
          <Route path="/reincarca" element={<FailsOnce />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Navigare principală' })
const navLabels = () => within(nav()).getAllByRole('link').map((l) => l.textContent)
const tabBar = () => screen.getByRole('navigation', { name: 'Meniu principal' })
const tabLabels = () => within(tabBar()).getAllByRole('link').map((l) => l.textContent)

function FailsOnce() {
  const [failed] = useState(() => api.getMyAttempts.mock.calls.length < 2)
  return failed ? <ErrorState message="Nu am putut încărca pagina." /> : <p>pagina încărcată</p>
}

describe('AppShell', () => {
  beforeEach(() => {
    auth.value = { user: null, loading: false, logout: vi.fn() }
    api.listPendingUsers.mockResolvedValue([])
    api.listAttemptsForGrading.mockResolvedValue([])
    api.getMyAttempts.mockResolvedValue([])
  })

  it('loads a page again from "Reîncearcă", without leaving it', async () => {
    auth.value = { ...auth.value, user: user({}) }
    renderShell('/reincarca')
    await waitFor(() => expect(api.getMyAttempts).toHaveBeenCalled())

    api.getMyAttempts.mock.calls.push([], []) // from here on the page finds what it needs
    await userEvent.click(await screen.findByRole('button', { name: 'Reîncearcă' }))

    expect(await screen.findByText('pagina încărcată')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument() // the app stayed: only the page was loaded again
  })

  it('lets the keyboard skip the menu, and moves the focus to the new page after a link', async () => {
    auth.value.user = user({})
    renderShell('/')

    await userEvent.tab()
    const skip = screen.getByRole('link', { name: 'Sari la conținut' })
    expect(skip).toHaveFocus() // the first stop on every page
    await userEvent.click(skip)
    expect(screen.getByRole('main')).toHaveFocus()

    await userEvent.click(within(nav()).getByRole('link', { name: 'Testele mele' }))
    expect(await screen.findByText('pagina teste')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('counts every page opened, and none while nobody is signed in', async () => {
    usage.track.mockClear()
    renderShell().unmount()
    expect(usage.track).not.toHaveBeenCalled()

    auth.value.user = user({})
    renderShell('/')
    await userEvent.click(within(nav()).getByRole('link', { name: 'Testele mele' }))
    expect(usage.track.mock.calls).toEqual([['PAGE_VIEW', '/'], ['PAGE_VIEW', '/quizzes']])
  })

  it('renders only the page when nobody is signed in (the route guard decides where to go)', () => {
    renderShell()
    expect(screen.getByText('pagina acasă')).toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('shows no menu to a student whose account waits for the agreement: none of its pages would open', () => {
    auth.value.user = user({ consentNeeded: true })
    renderShell()
    expect(screen.getByText('pagina acasă')).toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('gives a student their own links and marks the page they are on', () => {
    auth.value.user = user({})
    renderShell('/quizzes')

    expect(navLabels()).toEqual(['Acasă', 'Testele mele', 'Exersez', 'Progresul meu', 'Mesaje'])
    expect(within(nav()).getByRole('link', { name: 'Testele mele' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav()).getByRole('link', { name: 'Acasă' })).not.toHaveAttribute('aria-current')
    expect(screen.getByText('pagina teste')).toBeInTheDocument()
  })

  it('keeps Exersez lit on the pages inside it', () => {
    auth.value.user = user({})
    renderShell('/capitole')
    expect(within(nav()).getByRole('link', { name: 'Exersez' })).toHaveAttribute('aria-current', 'page')
    expect(within(tabBar()).getByRole('link', { name: 'Exersez' })).toHaveAttribute('aria-current', 'page')
  })

  it('gives a parent links to Acasă, Mesaje and Calendar', () => {
    auth.value.user = user({ role: 'PARENT', fullName: 'Maria Parinte' })
    renderShell()
    expect(navLabels()).toEqual(['Acasă', 'Mesaje', 'Calendar'])
    expect(screen.getByRole('link', { name: 'Math LMS' })).toHaveAttribute('href', '/')
  })

  it('names the role in Romanian, never the enum', () => {
    auth.value.user = user({ role: 'ADMIN', fullName: 'Prof Admin' })
    renderShell()
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByText('Administrator').length).toBeGreaterThan(0)
    expect(within(banner).queryByText('ADMIN')).not.toBeInTheDocument()
  })

  it('gives a teacher the staff links but never asks for the accounts to approve', async () => {
    api.listAttemptsForGrading.mockResolvedValue([])
    auth.value.user = user({ role: 'TEACHER', fullName: 'Prof Ana' })
    renderShell()
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByText('Profesor').length).toBeGreaterThan(0)
    expect(within(banner).getByRole('link', { name: /Corectură/ })).toBeInTheDocument()
    await waitFor(() => expect(api.listAttemptsForGrading).toHaveBeenCalled())
    expect(api.listPendingUsers).not.toHaveBeenCalled()
  })

  it('shows the teacher how much work is waiting next to the links', async () => {
    auth.value.user = user({ role: 'ADMIN', fullName: 'Prof Admin' })
    api.listAttemptsForGrading.mockResolvedValue([{}, {}, {}])
    api.listPendingUsers.mockResolvedValue([{}])
    renderShell()

    expect(navLabels()[0]).toBe('Acasă')
    expect(await within(nav()).findByRole('link', { name: 'Corectură, 3 lucrări de corectat' })).toBeInTheDocument()
    expect(within(nav()).getByRole('link', { name: 'Elevi, 1 cont de aprobat' })).toBeInTheDocument()
    expect(api.listAttemptsForGrading).toHaveBeenCalledWith('SUBMITTED')
  })

  it('gives staff links to classes, work, messages and the calendar', () => {
    auth.value.user = user({ role: 'ADMIN' })
    renderShell()
    expect(navLabels()).toEqual(['Acasă', 'Teste', 'Corectură', 'Mesaje', 'Calendar', 'Clase', 'Elevi'])
    expect(within(within(nav()).getByRole('group', { name: 'Clasă' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Clase', 'Elevi'])
  })

  it("keeps the teacher's area lit on the pages it groups", () => {
    auth.value.user = user({ role: 'ADMIN' })
    renderShell('/admin/assignments')
    expect(within(nav()).getByRole('link', { name: 'Teste' })).toHaveAttribute('aria-current', 'page')
  })

  it("marks Elevi on a student's page", () => {
    auth.value.user = user({ role: 'ADMIN' })
    renderShell('/admin/students/4')
    expect(within(nav()).getByRole('link', { name: 'Elevi' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav()).getByRole('link', { name: 'Acasă' })).not.toHaveAttribute('aria-current')
  })

  it('shows no counts when there is nothing waiting', async () => {
    auth.value.user = user({ role: 'ADMIN' })
    renderShell()
    await waitFor(() => expect(api.listPendingUsers).toHaveBeenCalled())
    expect(within(nav()).getByRole('link', { name: 'Corectură' })).toBeInTheDocument()
  })

  it('a page change asks again only for a count that is old, not on every page', async () => {
    auth.value.user = user({ role: 'ADMIN' })
    api.listAttemptsForGrading.mockResolvedValue([{}, {}])
    const { client } = renderShell()
    expect(await within(nav()).findByRole('link', { name: 'Corectură, 2 lucrări de corectat' })).toBeInTheDocument()

    await userEvent.click(within(nav()).getByRole('link', { name: /^Corectură/ }))
    expect(await screen.findByText('pagina corectură')).toBeInTheDocument()
    expect(api.listAttemptsForGrading).toHaveBeenCalledTimes(1)

    // a save marks every answer old: the next page asks again, and the number follows
    api.listAttemptsForGrading.mockResolvedValue([{}])
    await act(() => client.invalidateQueries({ refetchType: 'none' }))
    await userEvent.click(within(nav()).getByRole('link', { name: 'Acasă' }))
    expect(await within(nav()).findByRole('link', { name: 'Corectură, 1 lucrare de corectat' })).toBeInTheDocument()
    expect(api.listAttemptsForGrading).toHaveBeenCalledTimes(2)
  })

  it('S3: shows the student how many new grades wait, and re-reads it when a result is opened', async () => {
    auth.value.user = user({})
    api.getMyAttempts.mockResolvedValue([{ newResult: true }, { newResult: true }, { newResult: false }])
    renderShell()

    expect(await within(nav()).findByRole('link', { name: 'Testele mele, 2 note noi' })).toBeInTheDocument()

    api.getMyAttempts.mockResolvedValue([{ newResult: true }])
    window.dispatchEvent(new Event(NAV_COUNTS_CHANGED))
    expect(await within(nav()).findByRole('link', { name: 'Testele mele, 1 notă nouă' })).toBeInTheDocument()
  })

  it('F8: does not ask for the staff counts before two-step sign-in is set up (they would all be 403)', async () => {
    auth.value.user = user({ role: 'ADMIN', twoFactorSetupRequired: true })
    renderShell()
    expect(within(nav()).getByRole('link', { name: 'Corectură' })).toBeInTheDocument()
    expect(api.listAttemptsForGrading).not.toHaveBeenCalled()
    expect(api.listPendingUsers).not.toHaveBeenCalled()
  })

  it('does not ask a student for the teacher counts', () => {
    auth.value.user = user({})
    renderShell()
    expect(api.listPendingUsers).not.toHaveBeenCalled()
    expect(api.listAttemptsForGrading).not.toHaveBeenCalled()
  })

  it('leads to "Contul meu" from the account corner', () => {
    auth.value.user = user({})
    renderShell()
    expect(within(screen.getByRole('banner')).getByRole('link', { name: /Contul meu/ })).toHaveAttribute('href', '/account')
  })

  it('logs out from any page', async () => {
    auth.value.user = user({})
    renderShell('/quizzes')
    await userEvent.click(screen.getByRole('button', { name: 'Ieșire' }))
    expect(auth.value.logout).toHaveBeenCalled()
  })

  it('on a computer, opens the account menu with Contul meu, the theme and Ieșire', async () => {
    auth.value.user = user({ fullName: 'Ana Maria Pop' })
    renderShell('/quizzes')
    await userEvent.click(screen.getByTestId('account-menu'))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Contul meu' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Temă/ })).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Ieșire' }))
    expect(auth.value.logout).toHaveBeenCalled()
  })

  it('„Ce e nou” has a dot until it is opened, and stays read', async () => {
    localStorage.clear()
    auth.value.user = user({ fullName: 'Ana Maria Pop' })
    const { unmount } = renderShell('/quizzes')
    expect(screen.getByTestId('news-dot')).toBeInTheDocument()
    expect(screen.getByTestId('account-menu')).toHaveAccessibleName('Contul meu: Ana Maria Pop, ai noutăți necitite')
    await userEvent.click(screen.getByTestId('account-menu'))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Ce e nou/ }))
    expect(await screen.findByRole('dialog', { name: 'Ce e nou' })).toBeInTheDocument()
    expect(screen.queryByTestId('news-dot')).toBeNull()
    unmount()

    renderShell('/quizzes')
    expect(screen.queryByTestId('news-dot')).toBeNull()
  })

  describe('on a phone: the tab bar at the bottom', () => {
    it("shows all of the student's links, with no \"Mai mult\"", () => {
      auth.value.user = user({})
      renderShell()
      expect(tabLabels()).toEqual(['Acasă', 'Teste', 'Exersez', 'Progres', 'Mesaje'])
      expect(within(tabBar()).queryByRole('button', { name: 'Mai mult' })).not.toBeInTheDocument()
    })

    it('closes "Mai mult" on Escape and after a page is picked from it', async () => {
      auth.value.user = user({ role: 'ADMIN' })
      renderShell()
      const more = within(tabBar()).getByRole('button', { name: 'Mai mult' })

      await userEvent.click(more)
      await userEvent.keyboard('{Escape}')
      expect(more).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('list', { name: 'Mai mult' })).not.toBeInTheDocument()

      await userEvent.click(more)
      await userEvent.click(within(screen.getByRole('list', { name: 'Mai mult' })).getByRole('link', { name: 'Elevi' }))
      expect(more).toHaveAttribute('aria-expanded', 'false')
      expect(more).toHaveAttribute('data-current', 'true') // the page picked is inside it
      await userEvent.click(more)
      expect(within(screen.getByRole('list', { name: 'Mai mult' })).getByRole('link', { name: 'Elevi' }))
        .toHaveAttribute('aria-current', 'page')
    })

    it('marks the tab of the page the student is on', () => {
      auth.value.user = user({})
      renderShell('/quizzes')
      expect(within(tabBar()).getByRole('link', { name: 'Teste' })).toHaveAttribute('aria-current', 'page')
    })

    it('puts staff links beyond the first four under "Mai mult"', async () => {
      auth.value.user = user({ role: 'ADMIN' })
      renderShell()
      expect(tabLabels()).toEqual(['Acasă', 'Clase', 'Teste', 'Corectură'])
      await userEvent.click(within(tabBar()).getByRole('button', { name: 'Mai mult' }))
      expect(within(screen.getByRole('list', { name: 'Mai mult' })).getAllByRole('link').map((l) => l.textContent))
        .toEqual(['Elevi', 'Mesaje', 'Calendar', 'Capitole EN', 'Banca de întrebări', 'Greșeli tipice', 'Jurnal', 'Școli'])
    })

    it('marks a rarer page under "Mai mult", not the tab that groups it, and shows what waits there', async () => {
      api.listFeedback.mockResolvedValue([{ id: 1 }, { id: 2 }])
      auth.value.user = user({ role: 'ADMIN' })
      renderShell('/admin/en-chapters')
      expect(within(tabBar()).getByRole('link', { name: 'Clase' })).not.toHaveAttribute('aria-current')
      const more = within(tabBar()).getByRole('button', { name: 'Mai mult' })
      expect(more).toHaveAttribute('data-current', 'true')

      await userEvent.click(more)
      const list = within(screen.getByRole('list', { name: 'Mai mult' }))
      expect(list.getByRole('link', { name: 'Capitole EN' })).toHaveAttribute('aria-current', 'page')
      expect(await list.findByRole('link', { name: 'Jurnal, 2 mesaje despre ce nu merge' })).toBeInTheDocument()
      api.listFeedback.mockResolvedValue([])
    })

    it('shows the parent links in the tab bar', () => {
      auth.value.user = user({ role: 'PARENT' })
      renderShell()
      expect(tabLabels()).toEqual(['Acasă', 'Mesaje', 'Calendar'])
    })

    it('carries the same counts as the desktop links', async () => {
      auth.value.user = user({})
      api.getMyAttempts.mockResolvedValue([{ newResult: true }, { newResult: true }])
      renderShell()
      expect(await within(tabBar()).findByRole('link', { name: 'Teste, 2 note noi' })).toBeInTheDocument()
    })
  })

  describe('side menu (computer)', () => {
    it("puts an admin's rarer pages under \"Mai mult\", and marks their own link, not the one that groups them", () => {
      auth.value = { ...auth.value, user: user({ role: 'ADMIN', fullName: 'Ion Profesor' }) }
      renderShell('/admin/en-chapters')
      const more = screen.getByRole('navigation', { name: 'Mai mult' })
      expect(within(more).getAllByRole('link').map((l) => l.textContent)).toEqual(['Capitole EN', 'Banca de întrebări', 'Greșeli tipice', 'Jurnal', 'Școli'])
      expect(within(more).getByRole('link', { name: 'Capitole EN' })).toHaveAttribute('aria-current', 'page')
      expect(within(nav()).getByRole('link', { name: 'Clase' })).not.toHaveAttribute('aria-current')
    })

    it("shows an admin how many messages about what does not work wait, on Jurnal; a teacher's are not asked for", async () => {
      api.listFeedback.mockClear()
      api.listFeedback.mockResolvedValue([{ id: 1 }, { id: 2 }])
      auth.value = { ...auth.value, user: user({ role: 'TEACHER', fullName: 'Ion Profesor' }) }
      renderShell().unmount()
      expect(api.listFeedback).not.toHaveBeenCalled()

      auth.value = { ...auth.value, user: user({ role: 'ADMIN', fullName: 'Ion Profesor' }) }
      renderShell()
      expect(await screen.findByRole('link', { name: 'Jurnal, 2 mesaje despre ce nu merge' })).toBeInTheDocument()
      expect(api.listFeedback).toHaveBeenCalledWith('NEW')
      api.listFeedback.mockResolvedValue([])
    })

    it('reaches the photo import from Teste → Test nou, not from the side menu, and marks Teste while in it', () => {
      auth.value = { ...auth.value, user: user({ role: 'TEACHER', fullName: 'Ion Profesor' }) }
      renderShell('/admin/quizzes/ai-import')
      expect(screen.queryByRole('link', { name: 'Import din poze' })).not.toBeInTheDocument()
      expect(within(nav()).getByRole('link', { name: 'Teste' })).toHaveAttribute('aria-current', 'page')
    })

    it('has no "Mai mult" for a student: all their pages are main links', () => {
      auth.value = { ...auth.value, user: user({}) }
      renderShell()
      expect(screen.queryByRole('navigation', { name: 'Mai mult' })).not.toBeInTheDocument()
    })

    it("shows the user's initials next to their name", () => {
      auth.value = { ...auth.value, user: user({ fullName: 'Ana Maria Pop' }) }
      renderShell()
      expect(within(screen.getByRole('banner')).getAllByText('AM').length).toBeGreaterThan(0)
    })

    it('switches between light and dark in one press and remembers it', async () => {
      document.documentElement.classList.remove('dark')
      auth.value = { ...auth.value, user: user({}) }
      renderShell()
      const toggle = screen.getByRole('button', { name: 'Temă întunecată' })
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await userEvent.click(toggle)
      expect(document.documentElement).toHaveClass('dark')
      expect(localStorage.getItem('mathlms-theme')).toBe('dark')
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await userEvent.click(toggle)
      expect(document.documentElement).not.toHaveClass('dark')
      localStorage.removeItem('mathlms-theme')
    })
  })

  describe('search (Ctrl+K)', () => {
    it('opens from the keyboard anywhere in the app', async () => {
      auth.value = { ...auth.value, user: user({ role: 'TEACHER', fullName: 'Ion Profesor' }) }
      renderShell()
      await userEvent.keyboard('{Control>}k{/Control}')
      expect(await screen.findByRole('combobox', { name: 'Caută o pagină, un test, un elev' })).toBeInTheDocument()
    })

    it('opens from the search button, and takes the user to the page picked', async () => {
      auth.value = { ...auth.value, user: user({}) }
      renderShell()
      await userEvent.click(screen.getByRole('button', { name: 'Caută' }))
      await userEvent.type(await screen.findByRole('combobox'), 'teste{Enter}')
      expect(await screen.findByText('pagina teste')).toBeInTheDocument()
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })
  })

  it('fades a page in only when the user goes to another page, not when one opens a dialog of its own', () => {
    expect(isNewPage('/', '/quizzes')).toBe(true)
    expect(isNewPage('/admin/quizzes', '/admin/quizzes/5')).toBe(false)
    expect(isNewPage('/admin/quizzes/5', '/admin/quizzes')).toBe(false)
    expect(isNewPage('/admin/quizzes', '/admin/quizzesX')).toBe(true)
    expect(isNewPage('/review', '/review')).toBe(false)
  })
})
