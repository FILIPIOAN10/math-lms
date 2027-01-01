import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { InkEditorDialog } from '@/components/ink/InkEditorDialog'
import { addStroke, emptyPage, type InkDoc } from '@/lib/ink'

const drawnPage = () => addStroke(emptyPage(), { color: '#000', size: 3, points: [[0, 0, 0.5], [50, 50, 0.5]] })

describe('InkEditorDialog', () => {
  it('„Gata” hands over only the drawn pages, then closes', async () => {
    const doc: InkDoc = { pages: [drawnPage(), emptyPage(), drawnPage()], current: 0 }
    const onDone = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<InkEditorDialog open draftKey="ink:1:2" maxPages={5} initialDoc={doc} onDone={onDone} onClose={onClose} />)
    await userEvent.click(await screen.findByTestId('ink-done'))
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone.mock.calls[0][0]).toHaveLength(2)
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps the statement beside the sheet, and folds it away', async () => {
    render(<InkEditorDialog open draftKey="ink:1:2" maxPages={5} initialDoc={{ pages: [emptyPage()], current: 0 }}
      statement={<p>Calculează suma vârstelor.</p>} onDone={vi.fn()} onClose={vi.fn()} />)
    const statement = await screen.findByTestId('ink-statement')
    expect(statement).toHaveTextContent('Calculează suma vârstelor.')
    await userEvent.click(screen.getByText('Enunțul'))
    expect(statement.querySelector('details')).not.toHaveAttribute('open')
  })

  it('an empty sheet cannot be sent', async () => {
    render(<InkEditorDialog open draftKey="ink:1:2" maxPages={5} initialDoc={{ pages: [emptyPage()], current: 0 }}
      onDone={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByTestId('ink-done')).toBeDisabled()
  })

  it('undo, then a new page up to the limit', async () => {
    render(<InkEditorDialog open draftKey="ink:1:2" maxPages={2} initialDoc={{ pages: [drawnPage()], current: 0 }}
      onDone={vi.fn()} onClose={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Anulează ultima linie' }))
    expect(screen.getByTestId('ink-done')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Pagină/ }))
    expect(screen.getByRole('button', { name: 'Pagina 2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pagină/ })).not.toBeInTheDocument()
  })

  it('a failed send keeps the editor open with the reason', async () => {
    const onClose = vi.fn()
    render(<InkEditorDialog open draftKey="ink:1:2" maxPages={5} initialDoc={{ pages: [drawnPage()], current: 0 }}
      onDone={vi.fn().mockRejectedValue(new Error('Poza e prea mare'))} onClose={onClose} />)
    await userEvent.click(await screen.findByTestId('ink-done'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Poza e prea mare')
    expect(onClose).not.toHaveBeenCalled()
  })
})
