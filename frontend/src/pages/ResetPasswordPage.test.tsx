import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'
import { ApiError } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ resetPassword: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderPage(url = '/reset-password?token=abc') {
  render(<MemoryRouter initialEntries={[url]}><ResetPasswordPage /></MemoryRouter>)
}

async function fill(password: string, confirm = password) {
  await userEvent.type(screen.getByLabelText('Parolă nouă'), password)
  await userEvent.type(screen.getByLabelText('Confirmă parola'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'Schimbă parola' }))
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    api.resetPassword.mockReset()
  })

  it('changes the password with the token from the link', async () => {
    api.resetPassword.mockResolvedValue(undefined)
    renderPage()
    await fill('parola-noua-1')

    expect(api.resetPassword).toHaveBeenCalledWith('abc', 'parola-noua-1')
    expect(await screen.findByText('Parolă schimbată')).toBeInTheDocument()
  })

  it('checks the length and the repeat before asking the server', async () => {
    renderPage()
    await fill('scurt')
    expect(screen.getByRole('alert')).toHaveTextContent('cel puțin 8 caractere')

    await userEvent.clear(screen.getByLabelText('Parolă nouă'))
    await userEvent.clear(screen.getByLabelText('Confirmă parola'))
    await fill('parola-noua-1', 'parola-noua-2')
    expect(screen.getByRole('alert')).toHaveTextContent('Parolele nu coincid.')
    expect(api.resetPassword).not.toHaveBeenCalled()
  })

  it('says when the password is too long, not that the link is bad', async () => {
    renderPage()
    await fill('ș'.repeat(40))

    expect(screen.getByRole('alert')).toHaveTextContent('Parola aleasă e prea lungă')
    expect(api.resetPassword).not.toHaveBeenCalled()
  })

  it('says the link expired on a 400, and lets the student try again', async () => {
    api.resetPassword.mockRejectedValueOnce(new ApiError(400, 'bad token'))
    renderPage()
    await fill('parola-noua-1')

    expect(await screen.findByRole('alert')).toHaveTextContent('invalid sau a expirat')
    expect(screen.getByRole('button', { name: 'Schimbă parola' })).toBeEnabled()
  })

  it('without a token in the link offers to ask for another one', () => {
    renderPage('/reset-password')
    expect(screen.getByText('Link invalid')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cere alt link' })).toHaveAttribute('href', '/forgot-password')
  })
})
