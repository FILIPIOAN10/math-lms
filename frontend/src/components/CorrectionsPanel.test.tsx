import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttemptResultViewDto } from '@/lib/api'
import { renderWithQuery } from '@/test/query'
import { CorrectionsPanel } from './CorrectionsPanel'

const api = vi.hoisted(() => ({ getCorrections: vi.fn(), sendCorrection: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const base = { selectedOptionText: null, correctOptionText: null, barem: null, photoUploaded: false, photoIds: [], hintsUsed: 0,
  hintsAvailable: 0, teacherComment: null, points: 5, awardedPoints: 0, correct: false, statement: 'x' }
const result = {
  attemptId: 50, quizTitle: 'Test', status: 'GRADED', mode: 'TEST', finalScore: 5, maxScore: 15, teacherComment: null,
  quizId: 10, practiceAllowed: false, correctionsLeft: 2,
  items: [{ ...base, itemId: 100, position: 1, type: 'SINGLE_CHOICE' }, { ...base, itemId: 101, position: 2, type: 'NUMERIC' }],
} as AttemptResultViewDto

const grila = { itemId: 100, type: 'SINGLE_CHOICE', section: null, statement: 'Cât face 2+2?', image: null, worth: 2,
  options: [{ id: 1, text: '5' }, { id: 2, text: '4' }], selectedOptionId: 1, numericAnswer: null }
const numeric = { ...grila, itemId: 101, type: 'NUMERIC', statement: 'Cât face 1/2?', options: [], selectedOptionId: null, numericAnswer: '2' }

describe('CorrectionsPanel', () => {
  beforeEach(() => {
    api.getCorrections.mockReset().mockResolvedValue([grila, numeric])
    api.sendCorrection.mockReset()
  })

  it('gives one try, without the option chosen at the test, and then says what it earned', async () => {
    api.sendCorrection.mockResolvedValue({ correct: true, points: 2, correctOptionId: 2, correctNumber: null, solution: null, videoId: null, left: 1 })
    renderWithQuery(<CorrectionsPanel result={result} />)
    expect(api.getCorrections).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Începe' }))
    const first = (await screen.findAllByTestId('correction-item'))[0]
    expect(within(first).getByRole('radio', { name: 'Varianta a, aleasă la test' })).toBeDisabled()
    const send = within(first).getByRole('button', { name: 'Trimite corectura la întrebarea 1' })
    expect(send).toBeDisabled()
    await userEvent.click(within(first).getByRole('radio', { name: 'Varianta b' }))
    await userEvent.click(send)

    expect(api.sendCorrection).toHaveBeenCalledWith(50, 100, { optionId: 2 })
    expect(await within(first).findByTestId('correction-verdict')).toHaveTextContent('Ai câștigat 2 p')
    expect(within(first).queryByRole('button', { name: /Trimite/ })).not.toBeInTheDocument()
    expect(screen.getAllByTestId('correction-item')).toHaveLength(2) // the answered one stays, with its verdict
  })

  it('sends a number, and a refusal leaves the try there', async () => {
    api.sendCorrection.mockRejectedValue(new Error('x'))
    renderWithQuery(<CorrectionsPanel result={result} />)

    await userEvent.click(screen.getByRole('button', { name: 'Începe' }))
    const second = (await screen.findAllByTestId('correction-item'))[1]
    await userEvent.type(within(second).getByLabelText('Răspunsul nou la întrebarea 2'), '0,5')
    await userEvent.click(within(second).getByRole('button', { name: /Trimite/ }))

    expect(api.sendCorrection).toHaveBeenCalledWith(50, 101, { value: '0,5' })
    expect(await within(second).findByRole('alert')).toBeInTheDocument()
    expect(within(second).getByRole('button', { name: /Trimite/ })).toBeEnabled()
  })

  it('is not there when nothing is left to correct', () => {
    const { container } = renderWithQuery(<CorrectionsPanel result={{ ...result, correctionsLeft: 0 }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
