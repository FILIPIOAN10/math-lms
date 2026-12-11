import { act, screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from '@/components/NotificationBell'
import { relativeTime } from '@/lib/format'
import type { AppNotification } from '@/lib/api'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'

const api = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const note = (over: Partial<AppNotification>): AppNotification => ({
  id: 1,
  type: 'RESULT_READY',
  title: 'Nota e gata: Teză',
  body: 'Ai primit 8 p din 10.',
  link: '/quizzes/attempts/7/result',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  readAt: null,
  ...over,
})

function renderBell(path = '/') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <NotificationBell />
      <Routes>
        <Route path="/" element={<p>pagina acasă</p>} />
        <Route path="/quizzes" element={<p>pagina teste</p>} />
        <Route path="/quizzes/attempts/:id/result" element={<p>pagina rezultat</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('NotificationBell', () => {
  beforeEach(() => {
    api.listNotifications.mockReset()
    api.getUnreadNotificationCount.mockReset()
    api.markNotificationRead.mockReset()
    api.markAllNotificationsRead.mockReset()
    api.markNotificationRead.mockResolvedValue(undefined)
    api.markAllNotificationsRead.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the unread count on the bell and says it in words', async () => {
    api.getUnreadNotificationCount.mockResolvedValue(3)

    renderBell()

    const bell = await screen.findByRole('button', { name: 'Notificări, 3 necitite' })
    expect(within(bell).getByText('3')).toBeInTheDocument()
  })

  it('shows no number when nothing is unread', async () => {
    api.getUnreadNotificationCount.mockResolvedValue(0)

    renderBell()

    await waitFor(() => expect(api.getUnreadNotificationCount).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Notificări' })).toBeInTheDocument()
  })

  it('a click on a notification marks it read and opens its page', async () => {
    api.getUnreadNotificationCount.mockResolvedValueOnce(1).mockResolvedValue(0)
    api.listNotifications.mockResolvedValue([note({ id: 42 }), note({ id: 41, title: 'Temă nouă: Fracții', type: 'ASSIGNMENT_NEW', link: '/quizzes', readAt: new Date().toISOString() })])

    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Notificări, 1 necitită' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByText('acum 5 min')).toHaveLength(2)
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Nota e gata: Teză/ }))

    expect(api.markNotificationRead).toHaveBeenCalledWith(42)
    expect(await screen.findByText('pagina rezultat')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notificări' })).toBeInTheDocument())
  })

  it('a failed "Marchează toate ca citite" brings the number back', async () => {
    api.getUnreadNotificationCount.mockResolvedValue(2)
    api.listNotifications.mockResolvedValue([note({ id: 1 }), note({ id: 2 })])
    api.markAllNotificationsRead.mockRejectedValue(new Error('down'))

    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Notificări, 2 necitite' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Marchează toate ca citite' }))

    expect(await screen.findByRole('button', { name: 'Notificări, 2 necitite' })).toBeInTheDocument()
  })

  it('"Marchează toate ca citite" clears the number', async () => {
    api.getUnreadNotificationCount.mockResolvedValueOnce(2).mockResolvedValue(0)
    api.listNotifications.mockResolvedValue([note({ id: 1 }), note({ id: 2 })])

    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Notificări, 2 necitite' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Marchează toate ca citite' }))

    expect(api.markAllNotificationsRead).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notificări' })).toBeInTheDocument())
  })

  it('says so when there is nothing yet', async () => {
    api.getUnreadNotificationCount.mockResolvedValue(0)
    api.listNotifications.mockResolvedValue([])

    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Notificări' }))

    expect(await screen.findByText('Nu ai notificări.')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Marchează toate ca citite' })).not.toBeInTheDocument()
  })

  it('reads the count again when a page says a count changed', async () => {
    api.getUnreadNotificationCount.mockResolvedValueOnce(2).mockResolvedValue(1)

    renderBell()
    await screen.findByRole('button', { name: 'Notificări, 2 necitite' })
    act(() => {
      window.dispatchEvent(new Event(NAV_COUNTS_CHANGED))
    })

    expect(await screen.findByRole('button', { name: 'Notificări, 1 necitită' })).toBeInTheDocument()
  })

  it('asks again every minute only while the tab is visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.getUnreadNotificationCount.mockResolvedValue(0)
    renderBell()
    await waitFor(() => expect(api.getUnreadNotificationCount).toHaveBeenCalledTimes(1))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(api.getUnreadNotificationCount).toHaveBeenCalledTimes(2)

    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000)
    })
    expect(api.getUnreadNotificationCount).toHaveBeenCalledTimes(2)
    hidden.mockRestore()
  })
})

describe('relativeTime', () => {
  const now = new Date('2026-12-02T12:00:00Z').getTime()
  const ago = (ms: number) => new Date(now - ms).toISOString()

  it('says it in Romanian, from "acum" to a date', () => {
    expect(relativeTime(ago(20_000), now)).toBe('acum')
    expect(relativeTime(ago(5 * 60_000), now)).toBe('acum 5 min')
    expect(relativeTime(ago(60 * 60_000), now)).toBe('acum o oră')
    expect(relativeTime(ago(3 * 60 * 60_000), now)).toBe('acum 3 ore')
    expect(relativeTime(ago(26 * 60 * 60_000), now)).toBe('ieri')
    expect(relativeTime(ago(3 * 24 * 60 * 60_000), now)).toBe('acum 3 zile')
    expect(relativeTime(ago(30 * 24 * 60 * 60_000), now)).toMatch(/\d/)
  })
})
