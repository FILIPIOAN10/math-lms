import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { LoadFailed } from '@/components/LoadFailed'

describe('LoadFailed', () => {
  it('says the section did not load and tries again on click', async () => {
    const retry = vi.fn()
    render(<LoadFailed onRetry={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Nu am putut încărca.')
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    expect(retry).toHaveBeenCalled()
  })
})
