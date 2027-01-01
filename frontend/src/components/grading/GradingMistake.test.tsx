import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { GradingMistake } from '@/components/grading/GradingMistake'
import type { AdminItemReview } from '@/lib/api'

const grila = (over: Partial<AdminItemReview> = {}): AdminItemReview => ({
  itemId: 5, position: 0, type: 'SINGLE_CHOICE', statement: '1/2 + 1/3', points: 5, barem: null,
  selectedOptionText: '2/5', correctOptionText: '5/6', correct: false, awardedPoints: 0, photoUploaded: false,
  photoIds: [], teacherComment: null, selectedOptionId: 21, selectedOptionLetter: 'b', ...over,
})

function renderMistake(item: AdminItemReview) {
  return render(
    <MemoryRouter>
      <GradingMistake item={item} aiOn={false} tutorOn={false} onSaved={vi.fn()} />
    </MemoryRouter>,
  )
}

describe('GradingMistake', () => {
  it('nothing under a right answer, an empty one or an open problem (no wrong option)', () => {
    renderMistake(grila({ selectedOptionId: null }))
    expect(screen.queryByTestId('grading-mistake-5')).toBeNull()
  })

  it('nothing under a wrong option without explanation that nobody asked about', () => {
    renderMistake(grila())
    expect(screen.queryByTestId('grading-mistake-5')).toBeNull()
  })

  it('an explanation already written is what the students see', () => {
    renderMistake(grila({ mistake: 'A adunat numitorii.' }))
    expect(screen.getByTestId('grading-mistake-5')).toHaveTextContent('— elevii care l-au ales văd:')
    expect(screen.getByTestId('option-mistake')).toHaveTextContent('A adunat numitorii.')
    expect(screen.queryByLabelText('Greșeala tipică')).toBeNull()
  })

  it('students waiting for "De ce am greșit?" make a missing explanation stand out', () => {
    renderMistake(grila({ explanationRequests: 3 }))
    expect(screen.getByTestId('grading-mistake-5')).toHaveClass('border-warning/50')
    expect(screen.getByRole('button', { name: 'Scrie explicația' })).toBeInTheDocument()
  })
})
