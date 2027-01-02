import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import { AutoMarkedAnswer } from '@/components/grading/AutoMarkedAnswer'

const item = {
  itemId: 7, position: 1, type: 'SINGLE_CHOICE', statement: 'Cât face?', points: 5, barem: null,
  selectedOptionText: '2/5', correctOptionText: '5/6', correct: false, awardedPoints: 0, photoUploaded: false,
  photoIds: [], teacherComment: null,
} as unknown as ComponentProps<typeof AutoMarkedAnswer>['item']

function show(change: Partial<typeof item>) {
  render(<AutoMarkedAnswer item={{ ...item, ...change }} aiOn={false} tutorOn={false} onSaved={() => {}} />)
}

describe('AutoMarkedAnswer', () => {
  it('marks a wrong answer as wrong', () => {
    show({})
    expect(screen.getByText('(greșit)')).toBeInTheDocument()
  })

  it('an answer left empty is not marked wrong, and the right one is still shown', () => {
    show({ selectedOptionText: null })
    expect(screen.getByText('fără răspuns')).toBeInTheDocument()
    expect(screen.queryByText('(greșit)')).not.toBeInTheDocument()
    expect(screen.getByText(/Corect:/)).toBeInTheDocument()
  })
})
