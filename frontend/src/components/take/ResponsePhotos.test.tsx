import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ResponsePhotos } from '@/components/take/ResponsePhotos'
import { MAX_PHOTOS, type AnswerFeedback } from '@/lib/api'

type Props = Parameters<typeof ResponsePhotos>[0]

function renderPhotos(over: Partial<Props> = {}) {
  const props: Props = {
    attemptId: 9, itemId: 30, label: '3', pages: [], busy: false, timeUp: false, feedback: undefined,
    onUpload: vi.fn(), onRemove: vi.fn(), onView: vi.fn(), onInk: vi.fn(), ...over,
  }
  render(<MemoryRouter><ResponsePhotos {...props} /></MemoryRouter>)
  return props
}

describe('ResponsePhotos', () => {
  it('with no page yet offers the camera (first), the gallery and writing on the screen', async () => {
    const props = renderPhotos()
    expect(screen.getByTestId('item-camera')).toHaveAttribute('capture', 'environment')
    expect(screen.getByText('Alege o poză din galerie')).toBeInTheDocument()
    expect(screen.queryByTestId('item-photo-page')).toBeNull()
    await userEvent.click(screen.getByTestId('item-ink'))
    expect(props.onInk).toHaveBeenCalled()
  })

  it('a picked file is uploaded and the input cleared, so the same file can be picked again', () => {
    const props = renderPhotos()
    const input = screen.getByTestId('item-photo') as HTMLInputElement
    const file = new File(['x'], 'p.jpg', { type: 'image/jpeg' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(props.onUpload).toHaveBeenCalledWith(file)
    expect(input.value).toBe('')
  })

  it('shows the pages in order; one opens large, one is removed', async () => {
    const props = renderPhotos({ pages: [41, 42] })
    const images = screen.getAllByRole('img')
    expect(images[0]).toHaveAttribute('alt', 'Pagina 1 a rezolvării, întrebarea 3')
    expect(images[1]).toHaveAttribute('src', '/api/quiz/attempts/9/responses/30/photos/42')
    expect(screen.getByRole('status')).toHaveTextContent('2 pagini trimise')
    expect(screen.getByText('Adaugă încă o pagină')).toBeInTheDocument()

    await userEvent.click(images[1])
    expect(props.onView).toHaveBeenCalledWith(1)
    await userEvent.click(screen.getByRole('button', { name: 'Șterge pagina 1' }))
    expect(props.onRemove).toHaveBeenCalledWith(41)
  })

  it('at the limit there is nothing more to add', () => {
    renderPhotos({ pages: Array.from({ length: MAX_PHOTOS }, (_, i) => i + 1) })
    expect(screen.queryByTestId('item-camera')).toBeNull()
    expect(screen.getByText(new RegExp(`Ai ${MAX_PHOTOS} pagini, cât se poate trimite`))).toBeInTheDocument()
  })

  it('while busy or after the time is up nothing can be added or removed', () => {
    renderPhotos({ pages: [41], timeUp: true })
    expect(screen.getByTestId('item-camera')).toBeDisabled()
    expect(screen.getByTestId('item-photo')).toBeDisabled()
    expect(screen.getByTestId('item-ink')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Șterge pagina 1' })).toBeDisabled()
  })

  it('a practice shows the barem to compare with', () => {
    const feedback = { correct: null, correctOptionId: null, solution: 'Aria = 12' } as AnswerFeedback
    renderPhotos({ pages: [41], feedback })
    expect(screen.getByTestId('item-feedback')).toHaveTextContent('Barem — compară-l cu rezolvarea ta')
    expect(screen.getByTestId('item-feedback')).toHaveTextContent('Aria = 12')
  })
})
