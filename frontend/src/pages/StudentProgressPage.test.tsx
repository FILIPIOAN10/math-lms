import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCached, queryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { StudentProgressPage } from '@/pages/StudentProgressPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getMyProgress: vi.fn(),
  getGamification: vi.fn(),
  getLeaderboard: vi.fn(),
  getMyMastery: vi.fn(),
  getMyEnMastery: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
// The pieces have their own tests; here they only say they were given data.
vi.mock('@/components/EnPredictionCard', () => ({ EnPredictionCard: () => null }))
vi.mock('@/components/WeakSpotsSection', () => ({ WeakSpotsSection: () => null }))
vi.mock('@/components/ProgressChart', () => ({ ProgressChart: ({ points }: { points: unknown[] }) => <p>grafic {points.length}</p> }))
vi.mock('@/components/MasteryList', () => ({ MasteryList: ({ rows }: { rows: unknown[] }) => <p>capitole {rows.length}</p> }))
vi.mock('@/components/EnMasteryList', () => ({ EnMasteryList: ({ rows }: { rows: unknown[] }) => <p>capitole EN {rows.length}</p> }))
vi.mock('@/components/Gamification', () => ({
  DailyGoalCard: () => <p>obiectiv</p>,
  BadgeGrid: ({ badges }: { badges: unknown[] }) => <p>insigne {badges.length}</p>,
  LeaderboardCard: () => <p>clasament</p>,
}))

const point = { attemptId: 1, quizId: 1, quizTitle: 'Fracții', submittedAt: '2026-11-01T10:00:00Z', score: 8, maxScore: 10 }

function renderPage() {
  return render(<MemoryRouter><StudentProgressPage /></MemoryRouter>)
}

describe('StudentProgressPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearCached()
    api.getMyProgress.mockResolvedValue([point])
    api.getGamification.mockResolvedValue({ badges: [{}, {}], dailyGoal: null })
    api.getLeaderboard.mockResolvedValue({ className: '8A', rows: [] })
    api.getMyMastery.mockResolvedValue([{}])
    api.getMyEnMastery.mockResolvedValue([{ questions: 3 }])
  })

  it('shows the graded tests, the chapters, the EN chapters and the extras', async () => {
    renderPage()
    expect(await screen.findByText('grafic 1')).toBeInTheDocument()
    expect(await screen.findByText('capitole 1')).toBeInTheDocument()
    expect(screen.getByText('capitole EN 1')).toBeInTheDocument()
    expect(screen.getByText('insigne 2')).toBeInTheDocument()
    expect(screen.getByText('Clasamentul săptămânii · 8A')).toBeInTheDocument()
  })

  it('folds the chapters and the prizes away, and opens them on a click', async () => {
    renderPage()
    const chapters = await screen.findByTestId('progress-chapters')
    const prizes = screen.getByTestId('progress-badges')
    expect(chapters).not.toHaveAttribute('open')
    expect(prizes).not.toHaveAttribute('open')
    expect(prizes).toHaveTextContent('Insigne și clasament')

    await userEvent.click(within(prizes).getByText(/Insigne și clasament/))
    expect(prizes).toHaveAttribute('open')
    expect(chapters).not.toHaveAttribute('open')
  })

  it('hides the EN chapters while none has a question, and the leaderboard when the class has it off', async () => {
    api.getMyEnMastery.mockResolvedValue([{ questions: 0 }])
    api.getLeaderboard.mockResolvedValue(null)
    renderPage()
    expect(await screen.findByText('grafic 1')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('capitole 1')).toBeInTheDocument())
    expect(screen.queryByText(/capitole EN/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Clasamentul săptămânii/)).not.toBeInTheDocument()
  })

  it('a failed chapter view says so and can be retried, while the grades still show', async () => {
    api.getMyMastery.mockRejectedValueOnce(new Error('jos'))
    renderPage()
    expect(await screen.findByText('Statisticile pe capitole nu s-au încărcat.')).toBeInTheDocument()
    expect(screen.getByText('grafic 1')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Reîncearcă/ }))
    expect(await screen.findByText('capitole 1')).toBeInTheDocument()
    expect(screen.queryByText('Statisticile pe capitole nu s-au încărcat.')).not.toBeInTheDocument()
  })

  it('says why when the grades cannot be read', async () => {
    api.getMyProgress.mockRejectedValue(new Error('Serverul nu răspunde.'))
    renderPage()
    expect(await screen.findByText('Serverul nu răspunde.')).toBeInTheDocument()
    expect(screen.queryByText(/grafic/)).not.toBeInTheDocument()
  })

  it('shows the badges the home already loaded at once, from the same entry', async () => {
    queryClient.setQueryData(queryKeys.student.gamification(), { badges: [{}, {}, {}], dailyGoal: null })
    api.getGamification.mockReturnValue(new Promise(() => undefined))
    renderPage()
    expect(screen.getByText('insigne 3')).toBeInTheDocument()
    expect(await screen.findByText('grafic 1')).toBeInTheDocument()
  })
})
