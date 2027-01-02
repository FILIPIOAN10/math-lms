import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QuestionImage } from '@/components/QuestionImage'

describe('QuestionImage', () => {
  it('is centred under the question and opens large on the same page, not in a new tab', async () => {
    render(<QuestionImage itemId={9} image="fig.png" />)

    const picture = screen.getByTestId('question-image')
    const opener = picture.closest('button')!
    expect(opener).toHaveClass('mx-auto')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()

    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Figura întrebării')
    expect(screen.getByTestId('photo-viewer-image')).toHaveAttribute('src', '/api/quiz/items/9/image?v=fig.png')
    // one picture: no page arrows; a new tab stays possible for whoever wants it
    expect(screen.queryByRole('button', { name: 'Pagina următoare' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tab nou' })).toHaveAttribute('target', '_blank')
  })

  it('says when the picture did not load, and asks for it again; the second time, what it may be', () => {
    render(<QuestionImage itemId={9} image="fig.png" />)
    fireEvent.error(screen.getByTestId('question-image'))
    expect(screen.getByRole('alert')).toHaveTextContent('Figura întrebării nu s-a încărcat.')
    expect(screen.queryByTestId('question-image')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Încarcă din nou' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.error(screen.getByTestId('question-image'))
    expect(screen.getByRole('alert')).toHaveTextContent('Dacă internetul merge, imaginea lipsește de pe server.')
  })

  it('a failed picture does not hide the next question\'s', () => {
    const { rerender } = render(<QuestionImage itemId={9} image="fig.png" />)
    fireEvent.error(screen.getByTestId('question-image'))
    rerender(<QuestionImage itemId={10} image="alta.png" />)
    expect(screen.getByTestId('question-image')).toHaveAttribute('src', '/api/quiz/items/10/image?v=alta.png')
  })

  it('shows nothing for a question without a picture', () => {
    const { container } = render(<QuestionImage itemId={9} image={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
