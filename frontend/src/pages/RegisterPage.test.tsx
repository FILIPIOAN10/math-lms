import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RegisterPage } from '@/pages/RegisterPage'
import { ApiError } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ previewInvite: vi.fn(), register: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <RegisterPage />
    </MemoryRouter>,
  )
}

async function fillAndSubmit(name = 'Ana Pop', email = 'ana@scoala.ro', password = 'parola123') {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Nume complet'), name)
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Parolă'), password)
  await user.type(screen.getByLabelText('Confirmă parola'), password)
  await user.click(screen.getByRole('button', { name: 'Creează contul' }))
}

describe('RegisterPage', () => {
  beforeEach(() => {
    api.previewInvite.mockReset()
    api.register.mockReset().mockResolvedValue(undefined)
  })

  it('needs an invite', () => {
    renderAt('/register')

    expect(screen.getByText('Invitație necesară')).toBeInTheDocument()
    expect(api.previewInvite).not.toHaveBeenCalled()
  })

  it('names the class of a class link and promises no waiting', async () => {
    api.previewInvite.mockResolvedValue({ role: 'STUDENT', className: 'Clasa a 8-a', direct: true })
    renderAt('/register?token=codClasa')

    expect(await screen.findByTestId('invite-headline')).toHaveTextContent('Te alături clasei Clasa a 8-a')
    expect(screen.getByTestId('register-privacy')).toHaveTextContent('Ai sub 16 ani?')
    expect(screen.getByRole('link', { name: 'Ce date păstrăm' })).toHaveAttribute('href', '/confidentialitate')
    await fillAndSubmit()

    expect(api.register).toHaveBeenCalledWith({
      email: 'ana@scoala.ro', fullName: 'Ana Pop', password: 'parola123', inviteToken: 'codClasa',
    })
    expect(await screen.findByText(/contul tău e gata/)).toBeInTheDocument()
  })

  it('tells a newcomer through a role link that the teacher still approves', async () => {
    api.previewInvite.mockResolvedValue({ role: 'PARENT', className: null, direct: false })
    renderAt('/register?token=a.b.c')

    expect(await screen.findByTestId('invite-headline')).toHaveTextContent('Cont de părinte')
    expect(screen.getByTestId('register-privacy')).not.toHaveTextContent('Ai sub 16 ani?')
    await fillAndSubmit()

    expect(await screen.findByText(/așteaptă aprobarea profesorului/)).toBeInTheDocument()
  })

  it('refuses a dead link before the form is filled in, with the reason', async () => {
    api.previewInvite.mockRejectedValue(new ApiError(410, 'Linkul de invitație a fost oprit de profesor. Cere-i unul nou.'))
    renderAt('/register?token=codOprit')

    expect(await screen.findByRole('alert')).toHaveTextContent('oprit de profesor')
    expect(screen.queryByRole('button', { name: 'Creează contul' })).not.toBeInTheDocument()
  })

  it('still offers the form when the preview cannot be loaded', async () => {
    api.previewInvite.mockRejectedValue(new TypeError('Failed to fetch'))
    renderAt('/register?token=cod')

    expect(await screen.findByRole('button', { name: 'Creează contul' })).toBeInTheDocument()
    expect(screen.queryByTestId('invite-headline')).not.toBeInTheDocument()
  })

  it('shows why the link stopped working if it fills up while the form is open', async () => {
    api.previewInvite.mockResolvedValue({ role: 'STUDENT', className: 'Clasa a 8-a', direct: true })
    api.register.mockRejectedValue(new ApiError(410, 'Linkul de invitație a fost folosit deja de numărul maxim de persoane.'))
    renderAt('/register?token=codPlin')
    await screen.findByTestId('invite-headline')

    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('numărul maxim')
  })

  it.each([
    ['a mistyped email', 'Ana Pop', 'ana.scoala.ro', undefined, 'Adresa de email nu e corectă'],
    ['a name of spaces', '  ', 'ana@scoala.ro', undefined, 'Scrie-ți numele complet'],
    ['a password over 72 bytes', 'Ana Pop', 'ana@scoala.ro', 'ș'.repeat(40), 'Parola aleasă e prea lungă'],
  ])('says what is wrong with %s, without sending it', async (_, name, email, password, message) => {
    api.previewInvite.mockResolvedValue({ role: 'STUDENT', className: 'Clasa a 8-a', direct: true })
    renderAt('/register?token=codClasa')
    await screen.findByTestId('invite-headline')

    await fillAndSubmit(name, email, password)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(api.register).not.toHaveBeenCalled()
  })

  it.each([
    ['Invalid or expired token', 'Linkul de invitație este invalid'],
    ['{"status":400,"error":"Bad Request"}', 'Verifică numele și adresa de email.'],
  ])('blames the link only when the server does (%s)', async (body, message) => {
    api.previewInvite.mockResolvedValue({ role: 'STUDENT', className: 'Clasa a 8-a', direct: true })
    api.register.mockRejectedValue(new ApiError(400, body))
    renderAt('/register?token=codClasa')
    await screen.findByTestId('invite-headline')

    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})
