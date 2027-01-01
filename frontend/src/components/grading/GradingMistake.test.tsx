import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminItemReview, Misconception } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ listMisconceptions: vi.fn(), tagOption: vi.fn(), createMisconception: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { GradingMistake } from '@/components/grading/GradingMistake'

const grila = (over: Partial<AdminItemReview> = {}): AdminItemReview => ({
  itemId: 5, position: 0, type: 'SINGLE_CHOICE', statement: '1/2 + 1/3', points: 5, barem: null,
  selectedOptionText: '2/5', correctOptionText: '5/6', correct: false, awardedPoints: 0, photoUploaded: false,
  photoIds: [], teacherComment: null, selectedOptionId: 21, selectedOptionLetter: 'b', ...over,
})

function renderMistake(item: AdminItemReview) {
  return renderWithQuery(
    <MemoryRouter>
      <GradingMistake item={item} aiOn={false} tutorOn={false} onSaved={vi.fn()} onTagged={vi.fn()} />
    </MemoryRouter>,
  )
}

describe('GradingMistake', () => {
  afterEach(() => vi.resetAllMocks())

  it('nothing under a right answer, an empty one or an open problem (no wrong option)', () => {
    renderMistake(grila({ selectedOptionId: null }))
    expect(screen.queryByTestId('grading-mistake-5')).toBeNull()
    expect(api.listMisconceptions).not.toHaveBeenCalled()
  })

  it('a wrong option nobody asked about has nothing to write; the tag select comes with the catalogue', async () => {
    api.listMisconceptions.mockResolvedValue([{ id: 4, name: 'Adună numitorii', explanation: null, chapter: null, options: 1, editable: true } as Misconception])
    renderMistake(grila())
    await waitFor(() => expect(screen.getByLabelText('Greșeala tipică')).toBeInTheDocument())
    expect(screen.queryByText(/De ce e greșit/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ce greșeală ascunde|Scrie explicația/ })).not.toBeInTheDocument()
  })

  it('an explanation already written is what the students see', () => {
    api.listMisconceptions.mockReturnValue(new Promise(() => undefined))
    renderMistake(grila({ mistake: 'A adunat numitorii.' }))
    expect(screen.getByTestId('grading-mistake-5')).toHaveTextContent('— elevii care l-au ales văd:')
    expect(screen.getByTestId('option-mistake')).toHaveTextContent('A adunat numitorii.')
    expect(screen.queryByLabelText('Greșeala tipică')).toBeNull() // no catalogue yet: no select
  })

  it('students waiting for "De ce am greșit?" make a missing explanation stand out', () => {
    api.listMisconceptions.mockReturnValue(new Promise(() => undefined))
    renderMistake(grila({ explanationRequests: 3 }))
    expect(screen.getByTestId('grading-mistake-5')).toHaveClass('border-warning/50')
    expect(screen.getByRole('button', { name: 'Scrie explicația' })).toBeInTheDocument()
  })
})
