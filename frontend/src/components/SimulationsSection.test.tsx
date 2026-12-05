import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { SimulationsSection } from '@/components/SimulationsSection'
import type { SimulationSummary } from '@/lib/api'

const sim = (over: Partial<SimulationSummary> = {}): SimulationSummary => ({
  attemptId: 7, quizId: 3, status: 'GRADED', startedAt: '2026-12-01T10:00:00Z', score: 62, maxScore: 90, grade: 7.2,
  selfGraded: true, minutes: 95, ...over,
})

describe('SimulationsSection', () => {
  it('lists each simulation with its EN grade, points and time', async () => {
    const load = vi.fn().mockResolvedValue([sim(), sim({ attemptId: 8, status: 'SUBMITTED', score: null, grade: null, selfGraded: false })])
    render(<MemoryRouter><SimulationsSection load={load} /></MemoryRouter>)
    const list = await screen.findByTestId('simulation-list')
    expect(list).toHaveTextContent('Nota 7,20')
    expect(list).toHaveTextContent('62 / 90 p')
    expect(list).toHaveTextContent('95 min')
    expect(list).toHaveTextContent('autoevaluată')
    expect(list).toHaveTextContent('De corectat')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('gives the teacher a way to the paper', async () => {
    render(
      <MemoryRouter>
        <SimulationsSection load={() => Promise.resolve([sim({ status: 'SUBMITTED', grade: null, score: null })])}
          action={(s) => ({ to: `/admin/grading?attempt=${s.attemptId}`, label: 'Corectează' })} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: 'Corectează' })).toHaveAttribute('href', '/admin/grading?attempt=7')
  })

  it('shows nothing when there is no simulation yet', async () => {
    const load = vi.fn().mockResolvedValue([])
    const { container } = render(<MemoryRouter><SimulationsSection load={load} /></MemoryRouter>)
    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })
})
