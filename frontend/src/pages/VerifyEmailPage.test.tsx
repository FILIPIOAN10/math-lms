import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VerifyEmailPage } from '@/pages/VerifyEmailPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ verifyEmail: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderPage(url = '/verify-email?token=abc') {
  render(<MemoryRouter initialEntries={[url]}><VerifyEmailPage /></MemoryRouter>)
}

describe('VerifyEmailPage', () => {
  beforeEach(() => {
    api.verifyEmail.mockReset()
  })

  it('confirms the email once and says the account is active', async () => {
    api.verifyEmail.mockResolvedValue({ status: 'ACTIVE' })
    renderPage()
    expect(screen.getByText('Se confirmă emailul…')).toBeInTheDocument()
    expect(await screen.findByText(/contul e activ/)).toBeInTheDocument()
    expect(api.verifyEmail).toHaveBeenCalledTimes(1)
    expect(api.verifyEmail).toHaveBeenCalledWith('abc')
  })

  it('says the account still waits for the teacher', async () => {
    api.verifyEmail.mockResolvedValue({ status: 'PENDING' })
    renderPage()
    expect(await screen.findByText(/așteaptă acum aprobarea profesorului/)).toBeInTheDocument()
  })

  it('says the link is invalid or expired when the server refuses it', async () => {
    api.verifyEmail.mockRejectedValue(new Error('gone'))
    renderPage()
    expect(await screen.findByText('Confirmare eșuată')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Înapoi la autentificare' })).toHaveAttribute('href', '/login')
  })

  it('without a token says the link is incomplete', () => {
    renderPage('/verify-email')
    expect(screen.getByText('Link invalid')).toBeInTheDocument()
    expect(api.verifyEmail).not.toHaveBeenCalled()
  })
})
