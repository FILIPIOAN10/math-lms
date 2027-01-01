import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { EnGoalCard } from '@/components/home/EnGoalCard'

const show = (goal: Parameters<typeof EnGoalCard>[0]['goal']) =>
  render(<MemoryRouter><EnGoalCard goal={goal} /></MemoryRouter>)

describe('EnGoalCard', () => {
  it('says the target and the days left, and leads to the plan', () => {
    show({ target: 9, examDate: '2027-06-22', daysLeft: 175 })
    expect(screen.getByRole('link')).toHaveAttribute('href', '/plan')
    expect(screen.getByRole('link')).toHaveTextContent(/Ținta 9.*Mai ai 175 de zile/)
  })

  it('asks for a target when there is none, and counts nothing after the exam', () => {
    show({ target: null, examDate: '2026-06-22', daysLeft: -3 })
    expect(screen.getByRole('link')).toHaveTextContent('Alege-ți ținta')
    expect(screen.getByRole('link')).not.toHaveTextContent('Mai ai')
  })
})
