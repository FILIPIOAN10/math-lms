import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { describe, expect, it, vi } from 'vitest'
import { BankImportDialog } from '@/components/BankImportDialog'

// The bank itself has its own tests: here it is two tick boxes.
vi.mock('@/components/QuestionBankBrowser', () => ({
  QuestionBankBrowser: ({ selected, onSelectedChange }: { selected: number[]; onSelectedChange: (ids: number[]) => void }) => (
    <div>
      {[11, 12].map((id) => (
        <label key={id}>
          <input type="checkbox" checked={selected.includes(id)}
            onChange={() => onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])} />
          întrebarea {id}
        </label>
      ))}
    </div>
  ),
}))

function setup(importBankItems = vi.fn().mockResolvedValue({ added: 2 })) {
  const onClose = vi.fn()
  const onAdded = vi.fn()
  renderWithQuery(<BankImportDialog open onClose={onClose} quizId={7} onAdded={onAdded} importBankItems={importBankItems} />)
  return { onClose, onAdded, importBankItems }
}

describe('BankImportDialog', () => {
  it('cannot add before a question is ticked, and counts the ticked ones on the button', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Adaugă întrebarea' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('întrebarea 11'))
    expect(screen.getByRole('button', { name: 'Adaugă întrebarea' })).toBeEnabled()
    fireEvent.click(screen.getByLabelText('întrebarea 12'))
    expect(screen.getByRole('button', { name: 'Adaugă 2 întrebări' })).toBeEnabled()
  })

  it('copies the ticked questions into this test, reports how many, then closes', async () => {
    const { onClose, onAdded, importBankItems } = setup()
    fireEvent.click(screen.getByLabelText('întrebarea 11'))
    fireEvent.click(screen.getByLabelText('întrebarea 12'))
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă 2 întrebări' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(importBankItems).toHaveBeenCalledWith(7, [11, 12])
    expect(onAdded).toHaveBeenCalledWith(2)
  })

  it('keeps the dialog open with the reason when the copy fails', async () => {
    const { onClose, onAdded } = setup(vi.fn().mockRejectedValue(new Error('Testul nu mai există.')))
    fireEvent.click(screen.getByLabelText('întrebarea 11'))
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă întrebarea' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Testul nu mai există.')
    expect(onAdded).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Adaugă întrebarea' })).toBeEnabled()
  })

  it('closes on Renunță without copying anything', () => {
    const { onClose, importBankItems } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Renunță' }))
    expect(onClose).toHaveBeenCalled()
    expect(importBankItems).not.toHaveBeenCalled()
  })
})
