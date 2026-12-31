import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ParentSeen } from '@/components/ParentSeen'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

describe('ParentSeen', () => {
  it('confirms once', async () => {
    const confirm = vi.fn().mockResolvedValue(undefined)
    renderWithQuery(<ParentSeen seenAt={null} confirm={confirm} refreshes={['parent']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Am văzut' }))
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('says since when, with nothing left to press', () => {
    renderWithQuery(<ParentSeen seenAt="2026-12-31T10:00:00Z" confirm={vi.fn()} refreshes={['parent']} />)
    expect(screen.getByTestId('parent-seen')).toHaveTextContent('Ai confirmat că ai văzut, 31 dec. 2026')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says why when it did not reach the server, and can be pressed again', async () => {
    renderWithQuery(<ParentSeen seenAt={undefined} confirm={vi.fn().mockRejectedValue(new Error('Nu a mers.'))} refreshes={['parent']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Am văzut' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu a mers.')
    expect(screen.getByRole('button', { name: 'Am văzut' })).toBeEnabled()
  })
})
