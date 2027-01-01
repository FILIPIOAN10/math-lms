import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuestionNav } from '@/components/take/QuestionNav'

type Props = Parameters<typeof QuestionNav>[0]

function renderNav(over: Partial<Props> = {}) {
  const props: Props = {
    questions: [
      { id: 1, label: '1', answered: true },
      { id: 2, label: '2', answered: false },
      { id: 3, label: '3', answered: false },
    ],
    currentId: 2,
    flagged: new Set([3]),
    statusOf: (id) => (id === 1 ? 'queued' : undefined),
    buttons: new Map(),
    onGo: vi.fn(),
    practice: false,
    leaving: false,
    submitting: false,
    leaveDisabled: false,
    uploading: false,
    onLeave: vi.fn(),
    onSubmit: vi.fn(),
    ...over,
  }
  render(<QuestionNav {...props} />)
  return props
}

describe('QuestionNav', () => {
  it('names each question by its state and marks where the student is', () => {
    const props = renderNav()
    expect(screen.getByRole('button', { name: 'Întrebarea 1, cu răspuns, netrimis încă' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Întrebarea 2, fără răspuns' })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: 'Întrebarea 3, fără răspuns, marcată să revii' })).not.toHaveAttribute('aria-current')
    expect(screen.getAllByTestId('nav-flag')).toHaveLength(1)
    expect(props.buttons.size).toBe(3) // the page can keep the current button in view
  })

  it('a click on a question goes to it; the two buttons call their handlers', async () => {
    const props = renderNav()
    await userEvent.click(screen.getByRole('button', { name: /Întrebarea 3/ }))
    expect(props.onGo).toHaveBeenCalledWith(3)
    await userEvent.click(screen.getByTestId('quiz-leave'))
    expect(props.onLeave).toHaveBeenCalled()
    await userEvent.click(screen.getByTestId('quiz-submit'))
    expect(props.onSubmit).toHaveBeenCalled()
  })

  it('says "Termină exersarea" in a practice', () => {
    renderNav({ practice: true })
    expect(screen.getByTestId('quiz-submit')).toHaveTextContent('Termină exersarea')
  })

  it('cannot hand in while a photo uploads, and says why', () => {
    renderNav({ uploading: true })
    expect(screen.getByTestId('quiz-submit')).toBeDisabled()
    expect(screen.getByTestId('quiz-submit')).toHaveAttribute('title', 'Așteaptă să se încarce poza')
  })

  it('shows "Se trimite..." and "Se salvează..." while busy', () => {
    renderNav({ submitting: true, leaving: true, leaveDisabled: true })
    expect(screen.getByTestId('quiz-submit')).toHaveTextContent('Se trimite...')
    expect(screen.getByTestId('quiz-submit')).toBeDisabled()
    expect(screen.getByTestId('quiz-leave')).toHaveTextContent('Se salvează...')
    expect(screen.getByTestId('quiz-leave')).toBeDisabled()
  })
})
