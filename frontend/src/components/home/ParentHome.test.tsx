import { screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressPointDto, WeeklyDigest } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { checklistHidden: true }, loading: false }) }))
// Cards with their own calls, tested on their own: kept out of the parent's home here.
vi.mock('@/components/calendar/UpcomingCalendarCard', () => ({ UpcomingCalendarCard: () => null }))
vi.mock('@/components/EnPredictionCard', () => ({ EnPredictionCard: () => null }))
vi.mock('@/components/Announcements', () => ({ AnnouncementsStrip: () => null }))
const monday = vi.hoisted(() => ({ value: true }))
vi.mock('@/lib/gamification', async (original) => ({
  ...(await original<typeof import('@/lib/gamification')>()),
  showDigestCard: () => monday.value,
}))

const api = vi.hoisted(() => ({
  listMyChildren: vi.fn(), getChildAttempts: vi.fn(), getChildProgress: vi.fn(), getChildAssignments: vi.fn(),
  getChildReview: vi.fn(), getChildWeakSpots: vi.fn(), getChildLatestDigest: vi.fn(), hideChecklist: vi.fn(),
  listChildConsents: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { ParentHome } from '@/components/home/ParentHome'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const digest = { weekStart: '2026-12-14', weekEnd: '2026-12-20', studentName: 'Ana', questions: 12 } as WeeklyDigest

describe('ParentHome', () => {
  beforeEach(() => {
    monday.value = true
    api.listMyChildren.mockResolvedValue([
      { id: 4, fullName: 'Ana Pop', email: 'a@x.ro' },
      { id: 5, fullName: 'Dan Pop', email: 'd@x.ro' },
    ])
    api.listChildConsents.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([])
    api.getChildProgress.mockImplementation((id: number) => Promise.resolve(id === 4
      ? [{ quizTitle: 'Fracții', score: 9, maxScore: 10, submittedAt: '2026-12-10T10:00:00Z' } as ProgressPointDto]
      : []))
    api.getChildAssignments.mockResolvedValue([])
    api.getChildReview.mockResolvedValue(null)
    api.getChildWeakSpots.mockResolvedValue([])
    api.getChildLatestDigest.mockImplementation((id: number) => Promise.resolve(id === 4 ? digest : null))
  })
  afterEach(() => vi.resetAllMocks())

  const renderHome = () => renderWithQuery(<MemoryRouter><ParentHome /></MemoryRouter>)

  it('on Monday a child with a summary gets a link to last week', async () => {
    renderHome()
    const cards = await screen.findAllByTestId('child-card')
    expect(within(cards[0]).getByTestId('child-digest')).toHaveAttribute('href', '/parent/children/4/saptamana')
    expect(within(cards[0]).getByTestId('child-digest')).toHaveTextContent('Rezumatul săptămânii 14 – 20 decembrie')
    expect(within(cards[1]).queryByTestId('child-digest')).toBeNull()
  })

  it('a child whose account waits for this parent comes before everything else', async () => {
    api.listChildConsents.mockResolvedValue([
      { studentId: 5, studentName: 'Dan Pop', state: 'NOT_ASKED', answeredBy: null, answeredAt: null, ai: false },
    ])
    renderHome()
    const ask = await screen.findByTestId('child-consent')
    expect(ask).toHaveTextContent('Dan Pop are nevoie de acordul tău')
    const first = (await screen.findAllByTestId('child-card'))[0]
    expect(ask.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('later in the week the summary link is not shown', async () => {
    monday.value = false
    renderHome()
    await screen.findAllByTestId('child-card')
    expect(screen.queryByTestId('child-digest')).toBeNull()
  })

  it('a child whose card cannot load is shown apart, and does not hide the others', async () => {
    api.getChildAttempts.mockImplementation((id: number) => (id === 5 ? Promise.reject(new Error('500')) : Promise.resolve([])))
    renderHome()
    const failed = await screen.findByTestId('child-card-failed')
    expect(failed).toHaveTextContent('Dan Pop')
    expect(screen.getAllByTestId('child-card')).toHaveLength(1)
    expect(screen.getByTestId('child-card')).toHaveTextContent('Ana Pop')
  })

  it('no list of children at all is an error', async () => {
    api.listMyChildren.mockRejectedValue(new Error('500'))
    renderHome()
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
    expect(screen.queryByTestId('child-card')).toBeNull()
  })
})
