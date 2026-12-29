import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UnsubscribeDigestPage } from '@/pages/UnsubscribeDigestPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ unsubscribeDigest: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><UnsubscribeDigestPage /></MemoryRouter>)
}

describe('UnsubscribeDigestPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('opening the link changes nothing: it asks first', () => {
    renderAt('/dezabonare?token=abc')
    expect(screen.getByRole('heading', { name: 'Oprești emailul de luni?' })).toBeInTheDocument()
    expect(api.unsubscribeDigest).not.toHaveBeenCalled()
  })

  it('the button stops the email with the signed token, then says so', async () => {
    api.unsubscribeDigest.mockResolvedValue(undefined)
    renderAt('/dezabonare?token=abc')
    await userEvent.click(screen.getByRole('button', { name: 'Oprește emailul' }))

    expect(await screen.findByRole('heading', { name: 'Gata, nu mai primești emailul' })).toBeInTheDocument()
    expect(api.unsubscribeDigest).toHaveBeenCalledWith('abc')
    expect(screen.queryByRole('button', { name: 'Oprește emailul' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mergi în aplicație' })).toHaveAttribute('href', '/')
  })

  it('a refused token shows why and lets the visitor try again', async () => {
    api.unsubscribeDigest.mockRejectedValue(new Error('Linkul a expirat.'))
    renderAt('/dezabonare?token=vechi')
    await userEvent.click(screen.getByRole('button', { name: 'Oprește emailul' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Linkul a expirat.')
    expect(screen.getByRole('button', { name: 'Oprește emailul' })).toBeEnabled()
  })

  it('a link without a token is invalid and offers no button', () => {
    renderAt('/dezabonare')
    expect(screen.getByRole('heading', { name: 'Link invalid' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
