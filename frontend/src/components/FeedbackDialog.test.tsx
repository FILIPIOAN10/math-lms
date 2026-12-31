import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackDialog } from '@/components/FeedbackDialog'
import { ApiError } from '@/lib/api'
import { clearToasts, readToasts } from '@/lib/toast'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ sendFeedback: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function Host() {
  const [open, setOpen] = useState(true)
  return (
    <main>
      <button onClick={() => setOpen(true)}>deschide</button>
      <FeedbackDialog open={open} onClose={() => setOpen(false)} page="/quizzes/7" />
    </main>
  )
}
const box = () => screen.getByLabelText('Ce s-a întâmplat?')

describe('FeedbackDialog', () => {
  beforeEach(() => {
    clearToasts()
    api.sendFeedback.mockReset().mockResolvedValue(undefined)
  })

  it('sends the words with the page, says thank you and starts empty the next time', async () => {
    render(<Host />)
    expect(screen.getByRole('button', { name: 'Trimite' })).toBeDisabled()
    await userEvent.type(box(), '  Nu merge poza. ')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite' }))

    expect(api.sendFeedback).toHaveBeenCalledWith('Nu merge poza.', '/quizzes/7')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(readToasts().map((t) => t.message)).toEqual(['Mulțumim! Mesajul a ajuns la administrator.'])

    await userEvent.click(screen.getByRole('button', { name: 'deschide' }))
    expect(box()).toHaveValue('')
  })

  it('keeps what was typed when it does not leave', async () => {
    api.sendFeedback.mockRejectedValue(new ApiError(429, 'Prea multe cereri.'))
    render(<Host />)
    await userEvent.type(box(), 'Nu merge poza.')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Prea multe cereri.')
    expect(box()).toHaveValue('Nu merge poza.')
    expect(readToasts()).toEqual([])
  })
})
