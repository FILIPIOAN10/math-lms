import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ItemDialog } from '@/components/quiz/ItemDialog'
import { ApiError, type QuizItemDto } from '@/lib/api'

// The editor's main behaviour is in pages/ItemDialog.test.tsx; here: what it refuses before saving, and a failed save.

const grila: QuizItemDto = {
  id: 3, position: 0, type: 'SINGLE_CHOICE', statement: 'Cât face 2 + 2?', points: 5, solution: null, hints: [],
  chapterId: null,
  options: [
    { id: 1, position: 0, text: '3', correct: false },
    { id: 2, position: 1, text: '4', correct: true },
  ],
} as QuizItemDto
const open: QuizItemDto = { ...grila, id: 4, type: 'OPEN', statement: 'Un teren', options: [] }

function renderDialog(initial: QuizItemDto | null, onSubmit = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn()
  render(<ItemDialog open onClose={onClose} initial={initial} onSubmit={onSubmit} />)
  return { onSubmit, onClose }
}
const save = () => userEvent.click(screen.getByRole('button', { name: 'Salvează' }))

describe('ItemDialog: what it refuses before saving', () => {
  it('a variant left empty', async () => {
    const { onSubmit } = renderDialog(null)
    await userEvent.type(screen.getByLabelText('Enunț'), 'Cât face 1 + 1?')
    await userEvent.type(screen.getByPlaceholderText('Varianta a)'), '2')
    await save()
    expect(screen.getByText('Completează textul fiecărei variante.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('two variants marked right (only possible from stored data)', async () => {
    const { onSubmit } = renderDialog({ ...grila, options: grila.options.map((o) => ({ ...o, correct: true })) })
    await save()
    expect(screen.getByText('Bifează o singură variantă corectă.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('no variant marked right is allowed: the barem can give it later', async () => {
    const { onSubmit } = renderDialog({ ...grila, options: grila.options.map((o) => ({ ...o, correct: false })) })
    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].options.every((o: { correct: boolean }) => !o.correct)).toBe(true)
  })

  it('a requirement with no statement', async () => {
    const { onSubmit } = renderDialog(open)
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă cerința a)' }))
    await save()
    expect(screen.getByText('Completează enunțul fiecărei cerințe.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('a requirement left without points', async () => {
    const { onSubmit } = renderDialog(open)
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă cerința a)' }))
    await userEvent.type(screen.getByLabelText('Cerința a)'), 'Aria')
    const points = screen.getByLabelText('Puncte cerința a)')
    await userEvent.clear(points)
    await save()
    expect(screen.getByText('Fiecare cerință are nevoie de un punctaj (număr întreg).')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('a wrong-option explanation is sent only for a wrong option, trimmed', async () => {
    const { onSubmit } = renderDialog({ ...grila, options: [
      { id: 1, position: 0, text: '3', correct: false, mistake: '  A numărat greșit.  ' },
      { id: 2, position: 1, text: '4', correct: true, mistake: 'ignorat' },
    ] } as QuizItemDto)
    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].options.map((o: { mistake: string | null }) => o.mistake)).toEqual(['A numărat greșit.', null])
  })
})

describe('ItemDialog: a failed save', () => {
  it('shows the error and keeps the dialog open with what was written', async () => {
    const { onClose } = renderDialog(grila, vi.fn().mockRejectedValue(new ApiError(409, '')))
    await save()
    await waitFor(() => expect(document.querySelector('.text-sm.text-destructive')).not.toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeEnabled()
  })

  it('the clip is kept as a link, and emptied when the teacher deletes it', async () => {
    const { onSubmit } = renderDialog({ ...grila, videoId: 'dQw4w9WgXcQ' })
    expect(screen.getByTestId('item-more-summary')).toHaveTextContent('clip video')
    await userEvent.click(screen.getByText('Mai multe opțiuni'))
    const link = screen.getByLabelText('Explicație video (opțional)')
    expect(link).toHaveValue('https://youtu.be/dQw4w9WgXcQ')
    await userEvent.clear(link)
    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].videoUrl).toBeNull()
  })

  it('a saved edit closes the dialog', async () => {
    const { onSubmit, onClose } = renderDialog(grila)
    await save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][1]).toBe('keep') // the picture was not touched
  })
})
