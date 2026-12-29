import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ forgotPassword: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderPage() {
  render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    api.forgotPassword.mockReset()
  })

  it('sends the email and says to check the inbox', async () => {
    api.forgotPassword.mockResolvedValue(undefined)
    renderPage()
    await userEvent.type(screen.getByLabelText('Email'), 'ana@x.ro')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite linkul' }))

    expect(api.forgotPassword).toHaveBeenCalledWith('ana@x.ro')
    expect(await screen.findByText('Verifică-ți emailul')).toBeInTheDocument()
  })

  it('shows the same screen when the server fails, so nobody can tell which emails have an account', async () => {
    api.forgotPassword.mockRejectedValue(new Error('down'))
    renderPage()
    await userEvent.type(screen.getByLabelText('Email'), 'nimeni@x.ro')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite linkul' }))

    expect(await screen.findByText('Verifică-ți emailul')).toBeInTheDocument()
  })
})
