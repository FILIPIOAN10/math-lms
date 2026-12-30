import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { QuestionCard } from '@/components/take/QuestionCard'
import type { AnswerFeedback, StudentItemDto } from '@/lib/api'

type Props = Parameters<typeof QuestionCard>[0]

const grila: StudentItemDto = {
  id: 10, position: 0, type: 'SINGLE_CHOICE', statement: 'Cât face 2 + 2?', points: 5, hintCount: 0,
  options: [{ id: 100, position: 0, text: '3' }, { id: 101, position: 1, text: '4' }] as StudentItemDto['options'],
}
const numeric: StudentItemDto = { ...grila, id: 11, type: 'NUMERIC', statement: 'Scrie 1/2 ca zecimal', options: [] }
const open: StudentItemDto = {
  ...grila, id: 12, type: 'OPEN', statement: 'Un teren dreptunghiular', options: [],
  parts: [
    { id: 7, label: 'a', statement: 'Perimetrul', points: 2, asksResult: true },
    { id: 8, label: 'b', statement: 'Justifică', points: 3 },
  ],
}

function renderCard(over: Partial<Props> = {}) {
  const props: Props = {
    item: grila, label: '1', local: 1, practice: false, timeUp: false, flagged: false, onToggleFlag: vi.fn(),
    selected: undefined, onChoose: vi.fn(), number: '', onTypeNumber: vi.fn(), onCommitNumber: vi.fn(),
    onCheckNumber: vi.fn(), partResults: {}, onTypePartResult: vi.fn(), onCommitPartResults: vi.fn(),
    feedback: undefined, hints: [], hintBusy: false, onAskHint: vi.fn(), syncStatus: undefined, saving: false,
    error: undefined, photos: <p>pozele</p>, ...over,
  }
  render(<MemoryRouter><QuestionCard {...props} /></MemoryRouter>)
  return props
}

describe('QuestionCard', () => {
  it('heads a question with its number and points; in a section with its local number', () => {
    renderCard()
    expect(screen.getByRole('heading', { name: 'Întrebarea 1 · 5 p' })).toHaveAttribute('id', 'item-heading-10')
  })

  it('a question inside a section is numbered within it', () => {
    renderCard({ label: 'II.2', local: 2 })
    expect(screen.getByRole('heading', { name: '2. (5 p)' })).toBeInTheDocument()
  })

  it('"Revin la ea" toggles the mark', async () => {
    const props = renderCard({ flagged: true })
    const flag = screen.getByRole('button', { name: 'Revin la întrebarea 1' })
    expect(flag).toHaveAttribute('aria-pressed', 'true')
    expect(flag).toHaveTextContent('Marcată')
    await userEvent.click(flag)
    expect(props.onToggleFlag).toHaveBeenCalled()
  })

  it('a grilă reports the option chosen and shows the confidence question once something is chosen', async () => {
    const props = renderCard({ askConfidence: true })
    expect(screen.queryByTestId('confidence-tap')).toBeNull()
    await userEvent.click(screen.getAllByRole('radio')[1])
    expect(props.onChoose).toHaveBeenCalledWith(101)
  })

  it('asks how sure the student is next to a chosen option', () => {
    renderCard({ askConfidence: true, selected: 101 })
    expect(screen.getAllByRole('radio')[1]).toBeChecked()
    expect(screen.getByTestId('confidence-tap')).toBeInTheDocument()
  })

  it('a practice verdict names the right letter and marks both options', () => {
    const feedback = { correct: false, correctOptionId: 101, solution: null, mistake: 'Ai scăzut în loc să aduni.' } as AnswerFeedback
    renderCard({ practice: true, selected: 100, feedback })
    const verdict = screen.getByTestId('item-feedback')
    expect(verdict).toHaveTextContent('Greșit — răspunsul corect e b), marcat mai sus.')
    expect(verdict).toHaveTextContent('Ai scăzut în loc să aduni.')
  })

  it('after the time is up the options are locked', () => {
    renderCard({ timeUp: true })
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })

  it('a numeric question in a practice has "Verifică", enabled only once something is typed', async () => {
    const props = renderCard({ item: numeric, practice: true, number: '' })
    expect(screen.getByTestId('item-number-check')).toBeDisabled()
    await userEvent.type(screen.getByTestId('item-number'), '5')
    expect(props.onTypeNumber).toHaveBeenCalledWith('5')
  })

  it('a numeric verdict gives the right number', async () => {
    const props = renderCard({
      item: numeric, practice: true, number: '0,4',
      feedback: { correct: false, correctOptionId: null, solution: null, correctNumber: '0,5' } as AnswerFeedback,
    })
    expect(screen.getByTestId('item-feedback')).toHaveTextContent('Greșit — răspunsul corect e 0,5.')
    await userEvent.click(screen.getByTestId('item-number-check'))
    expect(props.onCheckNumber).toHaveBeenCalled()
  })

  it('an open problem shows the photos and a box only for the parts that ask for a result', async () => {
    const props = renderCard({ item: open, label: '3' })
    expect(screen.getByText('pozele')).toBeInTheDocument()
    const boxes = screen.getAllByTestId('part-result')
    expect(boxes).toHaveLength(1)
    await userEvent.type(within(boxes[0]).getByTestId('part-result-input'), '2')
    expect(props.onTypePartResult).toHaveBeenCalledWith(7, '2')
  })

  it('hints in a practice: the ones seen and a button for the next', async () => {
    const props = renderCard({ item: { ...grila, hintCount: 2 }, practice: true, hints: ['Numără pe degete'] })
    expect(screen.getByTestId('hint')).toHaveTextContent('Indiciul 1 din 2')
    await userEvent.click(screen.getByTestId('hint-button'))
    expect(props.onAskHint).toHaveBeenCalledWith(2)
  })

  it('no hints in a graded test', () => {
    renderCard({ item: { ...grila, hintCount: 2 } })
    expect(screen.queryByTestId('item-hints')).toBeNull()
  })

  it('keeps the line of "Se salvează…" when there is nothing to say, so saving moves nothing below it', () => {
    renderCard()
    expect(screen.getByTestId('item-sync')).toBeEmptyDOMElement()
    expect(screen.getByTestId('item-sync')).toHaveClass('min-h-4')
  })

  it('says when an answer waits for the connection, and shows an error', () => {
    renderCard({ syncStatus: 'queued', error: 'Nu s-a salvat.' })
    expect(screen.getByTestId('item-queued')).toBeInTheDocument()
    expect(screen.getByText('Nu s-a salvat.')).toBeInTheDocument()
  })
})
