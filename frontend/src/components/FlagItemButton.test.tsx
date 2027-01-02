import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FlagItemButton } from './FlagItemButton'

const api = vi.hoisted(() => ({ flagItem: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

describe('FlagItemButton', () => {
  beforeEach(() => {
    api.flagItem.mockReset().mockResolvedValue(undefined)
  })

  it('asks for a reason, sends it with the note, and then only says it was sent', async () => {
    render(<FlagItemButton itemId={7} label="I.2" flagged={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'Semnalează o problemă la întrebarea I.2' }))
    const send = screen.getByRole('button', { name: 'Trimite profesorului' })
    expect(send).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Răspunsul marcat corect e greșit'))
    await userEvent.type(screen.getByLabelText('Detalii (opțional)'), ' E 4. ')
    await userEvent.click(send)

    expect(api.flagItem).toHaveBeenCalledWith(7, 'WRONG_KEY', 'E 4.')
    expect(await screen.findByTestId('item-flagged')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps what was written when it could not be sent', async () => {
    api.flagItem.mockRejectedValue(new Error('x'))
    render(<FlagItemButton itemId={7} label="2" flagged={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'Semnalează o problemă la întrebarea 2' }))
    await userEvent.click(screen.getByLabelText('Enunțul nu e clar'))
    await userEvent.click(screen.getByRole('button', { name: 'Trimite profesorului' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Enunțul nu e clar')).toBeChecked()
  })
})
