import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProblemStats } from '@/components/stats/ProblemStats'
import type { PartStat } from '@/lib/api'

const parts: PartStat[] = [
  { partId: 11, label: 'a', statement: 'Arată că x = 25.', points: 2, averagePoints: 1.8, full: 9, none: 1 },
  { partId: 12, label: 'b', statement: 'Calculează aria.', points: 3, averagePoints: 0.9, full: 2, none: 0 },
]

describe('ProblemStats', () => {
  it('says how each requirement went and marks the hardest one', () => {
    render(<ProblemStats parts={parts} graded={12} hardestPartId={12} />)

    const [a, b] = screen.getAllByTestId('stats-part')
    expect(a).toHaveTextContent('a)Arată că x = 25.')
    expect(a).toHaveTextContent('în medie 1,8 / 2 p · 9 din 12 cu punctaj maxim · 1 cu 0 puncte')
    expect(within(a).queryByText('cel mai greu')).not.toBeInTheDocument()
    expect(b).toHaveTextContent('în medie 0,9 / 3 p · 2 din 12 cu punctaj maxim')
    expect(b).not.toHaveTextContent('cu 0 puncte')
    expect(within(b).getByText('cel mai greu')).toBeInTheDocument()
  })

  it('has one row for a problem without requirements, without repeating its average', () => {
    render(<ProblemStats graded={3} hardestPartId={null}
      parts={[{ partId: null, label: null, statement: null, points: 10, averagePoints: 4.7, full: 1, none: 1 }]} />)

    expect(screen.getByTestId('stats-part')).toHaveTextContent(/^1 din 3 cu punctaj maxim · 1 cu 0 puncte$/)
    expect(screen.queryByText('cel mai greu')).not.toBeInTheDocument()
  })

  it('shows only the text of a requirement worth nothing', () => {
    render(<ProblemStats parts={[{ ...parts[0], points: 0, averagePoints: 0 }]} graded={12} hardestPartId={null} />)

    expect(screen.getByTestId('stats-part')).toHaveTextContent('Arată că x = 25.')
    expect(screen.getByTestId('stats-part')).not.toHaveTextContent('punctaj maxim')
  })
})
