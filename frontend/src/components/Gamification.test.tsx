import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BadgeGrid, DailyGoalCard, NewBadges } from '@/components/Gamification'
import type { Badge } from '@/lib/api'

const api = vi.hoisted(() => ({ setDailyGoal: vi.fn(), markBadgesSeen: vi.fn() }))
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
    expect(screen.getByText('Obiectiv atins! 🎉')).toBeInTheDocument()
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
})
