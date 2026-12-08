import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FollowUpComparison } from '@/components/FollowUpComparison'
import type { FollowUpComparison as Comparison } from '@/lib/api'

const api = vi.hoisted(() => ({ deleteQuiz: vi.fn(), setQuizPublished: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderCard(data: Comparison) {
  const onOpenPaper = vi.fn()
  const load = vi.fn(() => Promise.resolve(data))
  render(<FollowUpComparison attemptId={60} load={load} onOpenPaper={onOpenPaper} />)
  return { onOpenPaper, load }
}

describe('FollowUpComparison', () => {
  it('puts each question of the similar test next to the one it stood in for', async () => {
    const user = userEvent.setup()
    const { onOpenPaper, load } = renderCard({
      followsUp: {
        attemptId: 50, quizTitle: 'Testul 1', understood: 1, total: 3,
        pairs: [
          { oldNumber: '1', oldStatement: 'Calculează 2 + 3 · 4.', oldAwarded: 0, oldPoints: 5, newNumber: '1', newAwarded: 5, newPoints: 5 },
          { oldNumber: '3', oldStatement: 'Aria.', oldAwarded: 4, oldPoints: 10, newNumber: '2', newAwarded: 2, newPoints: 10 },
          { oldNumber: '5', oldStatement: 'Volumul.', oldAwarded: 0, oldPoints: 5, newNumber: '3', newAwarded: null, newPoints: 5 },
        ],
      },
      followUps: [],
    })

    const card = await screen.findByTestId('follow-up-comparison')
    expect(load).toHaveBeenCalledWith(60)
    expect(card).toHaveTextContent('Comparat cu „Testul 1”')
    expect(card).toHaveTextContent('S-a prins la 1 din 3 întrebări (1 încă de corectat).')
    const rows = within(card).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('1 → 1')
    expect(rows[0]).toHaveTextContent('0 / 5 p')
    expect(rows[0]).toHaveTextContent('5 / 5 p ✓ s-a prins')
    expect(rows[1]).toHaveTextContent('2 / 10 p ✗ încă nu')
    expect(rows[2]).toHaveTextContent('de corectat')

    await user.click(within(card).getByRole('button', { name: 'Deschide lucrarea din „Testul 1”' }))
    expect(onOpenPaper).toHaveBeenCalledWith(50)
  })

  it('lists the similar tests made from this paper and how each went', async () => {
    const user = userEvent.setup()
    const { onOpenPaper } = renderCard({
      followsUp: null,
      followUps: [
        { quizId: 9, quizTitle: 'Testul 1 — test asemănător', attemptId: 61, status: 'GRADED', understood: 2, total: 3 },
        { quizId: 10, quizTitle: 'Testul 1 — încă unul', attemptId: null, status: null, understood: 0, total: 2 },
      ],
    })

    const card = await screen.findByTestId('follow-ups')
    expect(card).toHaveTextContent('„Testul 1 — test asemănător”: s-a prins la 2 din 3 întrebări')
    expect(card).toHaveTextContent('„Testul 1 — încă unul”: nu l-a rezolvat încă (2 întrebări)')
    await user.click(within(card).getByRole('button', { name: 'Deschide lucrarea din „Testul 1 — test asemănător”' }))
    expect(onOpenPaper).toHaveBeenCalledWith(61)
  })

  it('shows nothing for an ordinary paper', async () => {
    const { load } = renderCard({ followsUp: null, followUps: [] })

    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    expect(screen.queryByTestId('follow-up-comparison')).not.toBeInTheDocument()
    expect(screen.queryByTestId('follow-ups')).not.toBeInTheDocument()
  })

  it('deletes the similar tests ticked, after one question, and shows the list again', async () => {
    const user = userEvent.setup()
    api.deleteQuiz.mockResolvedValue(undefined)
    const { load } = renderCard({
      followsUp: null,
      followUps: [
        { quizId: 9, quizTitle: 'Testul 1 — test asemănător', attemptId: 61, status: 'GRADED', understood: 2, total: 3 },
        { quizId: 10, quizTitle: 'Testul 1 — încă unul', attemptId: null, status: null, understood: 0, total: 2 },
      ],
    })
    const card = await screen.findByTestId('follow-ups')
    expect(within(card).queryByRole('button', { name: 'Șterge selectate' })).not.toBeInTheDocument()

    await user.click(within(card).getByRole('checkbox', { name: 'Selectează Testul 1 — încă unul' }))
    await user.click(within(card).getByRole('checkbox', { name: 'Selectează toate' }))
    await user.click(within(card).getByRole('button', { name: 'Șterge selectate' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 teste?' })
    await user.click(within(ask).getByRole('button', { name: 'Șterge' }))

    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledWith(10))
    expect(api.deleteQuiz).toHaveBeenCalledWith(9)
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  })
})
