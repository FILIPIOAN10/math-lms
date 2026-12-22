import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UpcomingCalendarCard } from './UpcomingCalendarCard'

const api = vi.hoisted(() => ({ getCalendarEvents: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const at = new Date(Date.now() + 86_400_000).toISOString()
const base = { description: 'Clasa 8A', startsAt: at, allDayDate: null, url: '/quizzes', className: '8A' }

beforeEach(() => api.getCalendarEvents.mockReset())

describe('UpcomingCalendarCard', () => {
  it('leaves out homework the student already handed in', async () => {
    api.getCalendarEvents.mockResolvedValue([
      { ...base, id: 'a-1-due', title: 'Predat: Fracții', type: 'ASSIGNMENT_DONE' },
      { ...base, id: 'a-2-due', title: 'Predare: Ecuații', type: 'ASSIGNMENT_DUE' },
    ])
    render(<MemoryRouter><UpcomingCalendarCard studentId={991} /></MemoryRouter>)
    expect(await screen.findByText('Predare: Ecuații')).toBeInTheDocument()
    expect(screen.queryByText('Predat: Fracții')).not.toBeInTheDocument()
  })

  it('shows nothing when only handed-in homework is left this week', async () => {
    api.getCalendarEvents.mockResolvedValue([{ ...base, id: 'a-1-due', title: 'Predat: Fracții', type: 'ASSIGNMENT_DONE' }])
    const { container } = render(<MemoryRouter><UpcomingCalendarCard studentId={992} /></MemoryRouter>)
    await vi.waitFor(() => expect(api.getCalendarEvents).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the way to the calendar on the student\'s home when the week is empty', async () => {
    api.getCalendarEvents.mockResolvedValue([])
    render(<MemoryRouter><UpcomingCalendarCard always studentId={993} /></MemoryRouter>)
    expect(await screen.findByText('Nimic în calendar săptămâna asta.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Deschide calendarul' })).toHaveAttribute('href', '/calendar')
  })
})
