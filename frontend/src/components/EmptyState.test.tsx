import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { ApiError } from '@/lib/api'
import { EMPTY } from '@/lib/emptyStates'
import { CONNECTION_MESSAGE } from '@/lib/errors'

describe('EmptyState', () => {
  it('says what is missing and links the way forward', () => {
    render(<MemoryRouter><EmptyState text={EMPTY.teacher.nothingToGrade} /></MemoryRouter>)
    expect(screen.getByText('Totul e corectat.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dă o temă nouă' })).toHaveAttribute('href', '/admin/assignments')
  })
})

describe('ErrorState', () => {
  it('no internet: says so, keeps "Reîncearcă" and that nothing is lost', () => {
    render(<ErrorState message={CONNECTION_MESSAGE} />)
    expect(screen.getByTestId('error-state')).toHaveAttribute('data-kind', 'offline')
    expect(screen.getByText('Nu ai internet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument()
  })

  it('no access: no retry (it changes nothing), a way home instead', () => {
    render(<ErrorState message="Nu ai acces la clasa asta." error={new ApiError(403, 'Nu ai acces la clasa asta.')} />)
    expect(screen.getByText('Nu ai acces aici')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reîncearcă' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Acasă' })).toHaveAttribute('href', '/')
  })
})
