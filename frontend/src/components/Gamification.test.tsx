import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BadgeGrid, DailyGoalCard, LeaderboardCard, LeaderboardSwitch, NewBadges } from '@/components/Gamification'
import { renderWithQuery } from '@/test/query'
import type { Badge } from '@/lib/api'

const api = vi.hoisted(() => ({
  setDailyGoal: vi.fn(), markBadgesSeen: vi.fn(), getClassLeaderboard: vi.fn(), setClassLeaderboard: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const badge = (code: Badge['code'], seen: boolean, detail: string | null = null): Badge => ({
  code, title: code === 'PERFECT_TEST' ? 'Test perfect' : 'Prima simulare', detail, earnedAt: '2026-12-01T10:00:00Z', seen,
})

beforeEach(() => {
  api.setDailyGoal.mockReset()
  api.markBadgesSeen.mockReset()
  api.markBadgesSeen.mockResolvedValue(undefined)
  localStorage.clear()
})

describe('DailyGoalCard', () => {
  it('before a goal is picked offers the choices and saves the one tapped', async () => {
    const onChange = vi.fn()
    api.setDailyGoal.mockResolvedValue({ kind: 'QUESTIONS', target: 10, done: 0, reached: false })
    render(<DailyGoalCard goal={null} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: '10 întrebări' }))
    expect(api.setDailyGoal).toHaveBeenCalledWith('QUESTIONS', 10)
    expect(onChange).toHaveBeenCalledWith({ kind: 'QUESTIONS', target: 10, done: 0, reached: false })
  })

  it('shows today\'s count, and "Obiectiv atins!" once reached', () => {
    const { unmount } = render(<DailyGoalCard goal={{ kind: 'QUESTIONS', target: 10, done: 3, reached: false }} onChange={vi.fn()} />)
    expect(screen.getByText('3 din 10 întrebări azi')).toBeInTheDocument()
    unmount()
    render(<DailyGoalCard goal={{ kind: 'MINUTES', target: 20, done: 25, reached: true }} onChange={vi.fn()} />)
    expect(screen.getByText('Obiectiv atins!')).toBeInTheDocument()
  })
})

describe('NewBadges', () => {
  it('shows the unseen badges once and tells the server they were seen', () => {
    render(<NewBadges badges={[badge('PERFECT_TEST', false, 'Fracții'), badge('FIRST_MOCK', true)]} />)
    expect(screen.getByText('Insignă nouă: Test perfect')).toBeInTheDocument()
    expect(screen.getByText('Fracții')).toBeInTheDocument()
    expect(api.markBadgesSeen).toHaveBeenCalledTimes(1)
  })

  it('with nothing new shows nothing and tells nothing', () => {
    const { container } = render(<NewBadges badges={[badge('PERFECT_TEST', true)]} />)
    expect(container).toBeEmptyDOMElement()
    expect(api.markBadgesSeen).not.toHaveBeenCalled()
  })
})

describe('BadgeGrid', () => {
  it('the student sees every badge, the parent only the earned ones', () => {
    const { unmount } = render(<BadgeGrid badges={[badge('PERFECT_TEST', true)]} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(7)
    unmount()
    render(<BadgeGrid badges={[badge('PERFECT_TEST', true)]} earnedOnly />)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('counts what the student has earned, but not for the parent, who sees only the earned ones', () => {
    const { unmount } = render(<BadgeGrid badges={[badge('PERFECT_TEST', true), badge('FIRST_MOCK', true)]} />)
    expect(screen.getByTestId('badge-count')).toHaveTextContent('2 din 7 insigne câștigate')
    expect(screen.getByRole('progressbar', { name: 'Insigne câștigate' })).toBeInTheDocument()
    unmount()
    render(<BadgeGrid badges={[badge('PERFECT_TEST', true)]} earnedOnly />)
    expect(screen.queryByTestId('badge-count')).not.toBeInTheDocument()
  })
})

describe('LeaderboardSwitch', () => {
  it('is still as the teacher set it on the way back to the class, before the server answers again', async () => {
    api.getClassLeaderboard.mockResolvedValue(false) // the server's answer from before the change
    api.setClassLeaderboard.mockResolvedValue(true)
    const { client, unmount } = renderWithQuery(<LeaderboardSwitch classId={4} />)
    await userEvent.click(await screen.findByTestId('leaderboard-switch'))
    expect(api.setClassLeaderboard).toHaveBeenCalledWith(4, true)
    await vi.waitFor(() => expect(screen.getByTestId('leaderboard-switch')).not.toBeDisabled())
    unmount()

    renderWithQuery(<LeaderboardSwitch classId={4} />, { client })
    expect(screen.getByTestId('leaderboard-switch')).toBeChecked()
    expect(api.getClassLeaderboard).toHaveBeenCalledTimes(1)
  })

  it('goes back when the server refuses the change, and says why', async () => {
    api.getClassLeaderboard.mockResolvedValue(false)
    api.setClassLeaderboard.mockRejectedValue(new Error('Nu e clasa ta.'))
    renderWithQuery(<LeaderboardSwitch classId={4} />)
    await userEvent.click(await screen.findByTestId('leaderboard-switch'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Nu e clasa ta.')
    expect(screen.getByTestId('leaderboard-switch')).not.toBeChecked()
  })
})

describe('LeaderboardCard', () => {
  it("marks the student's own row and keeps the others nameless", () => {
    render(<LeaderboardCard board={{ className: 'a 8-a', rows: [
      { rank: 1, name: 'Elev 1', questions: 40, me: false },
      { rank: 2, name: 'Ana', questions: 31, me: true },
    ] }} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows[1]).toHaveAttribute('aria-current', 'true')
    expect(rows[1]).toHaveTextContent('Ana(tu)31 întrebări')
    expect(rows[0]).not.toHaveAttribute('aria-current')
  })
})
