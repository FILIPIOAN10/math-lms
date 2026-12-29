import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CalendarPage } from './CalendarPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const state = vi.hoisted(() => ({
  user: { email: 'ana@example.test', fullName: 'Ana', role: 'STUDENT' as 'STUDENT' | 'PARENT' | 'TEACHER' | 'ADMIN', status: 'ACTIVE' as const },
  api: {
    getCalendarEvents: vi.fn(), getCalendarSubscription: vi.fn(), createCalendarSubscription: vi.fn(),
    revokeCalendarSubscription: vi.fn(), listMyChildren: vi.fn(), listClasses: vi.fn(),
  },
}))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...state.api }))

const event = {
  id: 'notice-1', title: 'Test de fracții', description: 'Clasa 8A', type: 'ANNOUNCEMENT',
  startsAt: null, allDayDate: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })(),
  url: '/anunturi', className: '8A',
}

function renderPage() {
  return renderWithQuery(<MemoryRouter><CalendarPage /></MemoryRouter>)
}

beforeEach(() => {
  Object.values(state.api).forEach((fn) => fn.mockReset())
  state.user.role = 'STUDENT'
  state.api.getCalendarEvents.mockResolvedValue([event])
  state.api.getCalendarSubscription.mockResolvedValue({ active: false })
  state.api.createCalendarSubscription.mockResolvedValue({ feedUrl: 'https://math.example/api/calendar/feed/secret.ics' })
  state.api.revokeCalendarSubscription.mockResolvedValue(undefined)
  state.api.listMyChildren.mockResolvedValue([])
  state.api.listClasses.mockResolvedValue([])
})

describe('CalendarPage', () => {
  afterEach(() => vi.useRealTimers())

  it("puts a deadline on the school's day, whatever the device's time zone", async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T10:00:00Z'))
    state.api.getCalendarEvents.mockResolvedValue([{
      ...event, id: 'due-1', title: 'Termen temă', type: 'ASSIGNMENT_DUE', allDayDate: null,
      startsAt: '2026-12-09T22:30:00Z', // 00:30 on 10 December in Romania
    }])
    renderPage()
    expect(await screen.findByRole('button', { name: /10 decembrie, 1 evenimente/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^miercuri, 9 decembrie$/ })).toBeInTheDocument()
  })

  it('shows dated events and switches between month and week views', async () => {
    renderPage()
    expect(await screen.findAllByText('Test de fracții')).not.toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Săptămână' }))
    expect(screen.getByRole('group', { name: 'Mod de afișare' })).toBeInTheDocument()
    expect(await screen.findByText('Clasa 8A')).toBeInTheDocument()
  })

  it('issues and revokes a private calendar link', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Generează linkul privat' }))
    expect(await screen.findByRole('textbox', { name: 'Adresa calendarului' })).toHaveValue('https://math.example/api/calendar/feed/secret.ics')
    expect(screen.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', expect.stringContaining('calendar.google.com/calendar/render?cid=webcal'))
    await userEvent.click(screen.getByRole('button', { name: 'Revocă linkul' }))
    expect(state.api.revokeCalendarSubscription).not.toHaveBeenCalled()
    await userEvent.click(await screen.findByRole('button', { name: 'Revocă' }))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Adresa calendarului' })).not.toBeInTheDocument())
    expect(state.api.revokeCalendarSubscription).toHaveBeenCalledOnce()
  })

  it('lets a parent pick which child calendar to view', async () => {
    state.user.role = 'PARENT'
    state.api.listMyChildren.mockResolvedValue([
      { id: 8, fullName: 'Mara', email: 'mara@example.test' },
      { id: 9, fullName: 'Radu', email: 'radu@example.test' },
    ])
    renderPage()
    const select = await screen.findByRole('combobox', { name: 'Alege copilul' })
    expect(select).toHaveValue('8')
    await userEvent.selectOptions(select, '9')
    await waitFor(() => expect(state.api.getCalendarEvents).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), 9))
  })
})
