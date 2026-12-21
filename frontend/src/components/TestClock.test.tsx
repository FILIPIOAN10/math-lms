import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ClockLine, ClockPill } from '@/components/TestClock'

describe('ClockPill', () => {
  it('is warm while there is time', () => {
    render(<ClockPill seconds={35 * 60} />)
    const pill = screen.getByTestId('clock-pill')
    expect(pill).toHaveTextContent('⏱ Mai ai 35 de minute')
    expect(pill).toHaveClass('bg-warm')
  })

  it('turns red in the last ten minutes', () => {
    render(<ClockPill seconds={9 * 60} />)
    expect(screen.getByTestId('clock-pill')).toHaveClass('bg-destructive')
  })

  it('says the time is up at zero', () => {
    render(<ClockPill seconds={0} />)
    expect(screen.getByTestId('clock-pill')).toHaveTextContent('⏱ Timpul a expirat')
  })
})

describe('ClockLine', () => {
  it('is plain text, red only in the last ten minutes', () => {
    const { rerender } = render(<ClockLine seconds={11 * 60} testId="line" />)
    expect(screen.getByTestId('line')).toHaveClass('text-foreground')
    rerender(<ClockLine seconds={10 * 60 - 1} testId="line" />)
    expect(screen.getByTestId('line')).toHaveClass('text-destructive')
    expect(screen.getByTestId('line')).toHaveTextContent('⏱ Mai ai 9 minute')
  })
})
