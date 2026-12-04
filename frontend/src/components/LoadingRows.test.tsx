import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LoadingPage, LoadingRows } from '@/components/LoadingCards'

describe('LoadingRows', () => {
  it('draws grey lines in a list and says what is loading only to a screen reader', () => {
    render(<LoadingRows rows={3} label="Se încarcă evenimentele…" />)

    const status = screen.getByRole('status')
    expect(within(status).getByText('Se încarcă evenimentele…')).toHaveClass('sr-only')
    expect(within(status).getAllByTestId('skeleton-row')).toHaveLength(3)
  })

  it('shows the page skeleton while the app learns who is signed in', () => {
    render(<LoadingPage />)

    expect(screen.getAllByTestId('skeleton-card')).toHaveLength(3)
  })
})
