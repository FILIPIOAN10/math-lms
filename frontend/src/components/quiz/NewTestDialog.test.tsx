import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { NewTestDialog } from '@/components/quiz/NewTestDialog'

function renderDialog(fromPhotos: boolean) {
  const props = { onOpenChange: vi.fn(), onBlank: vi.fn(), onTemplate: vi.fn(), onSchool: vi.fn() }
  render(<MemoryRouter><NewTestDialog open fromPhotos={fromPhotos} {...props} /></MemoryRouter>)
  return props
}

describe('NewTestDialog', () => {
  it('offers the photo import first when the server reads photos', () => {
    renderDialog(true)
    expect(screen.getByRole('link', { name: /Din poze \(AI\)/ })).toHaveAttribute('href', '/admin/quizzes/ai-import')
  })

  it('no photo import where the server does not read photos', () => {
    renderDialog(false)
    expect(screen.queryByRole('link', { name: /Din poze/ })).toBeNull()
  })

  it.each([
    ['Test gol', 'onBlank'],
    ['Din șablon', 'onTemplate'],
    ['Ale școlii', 'onSchool'],
  ] as const)('"%s" closes the dialog and starts that way', async (name, handler) => {
    const props = renderDialog(false)
    await userEvent.click(screen.getByRole('button', { name: new RegExp(name) }))
    expect(props.onOpenChange).toHaveBeenCalledWith(false)
    expect(props[handler]).toHaveBeenCalled()
  })

  it('"Anulează" only closes', async () => {
    const props = renderDialog(false)
    await userEvent.click(screen.getByRole('button', { name: 'Anulează' }))
    expect(props.onOpenChange).toHaveBeenCalledWith(false)
    expect(props.onBlank).not.toHaveBeenCalled()
  })
})
