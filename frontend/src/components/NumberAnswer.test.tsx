import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { NumberAnswer } from '@/components/NumberAnswer'
import { MAX_NUMBER_LENGTH } from '@/lib/numericAnswer'

function Harness({ start = '', onCommit = vi.fn(), ...rest }: { start?: string; onCommit?: () => void; hint?: string; warning?: string; disabled?: boolean }) {
  const [value, setValue] = useState(start)
  return <NumberAnswer id="n" label="Răspunsul" value={value} onChange={setValue} onCommit={onCommit} {...rest} />
}

describe('NumberAnswer (plain box)', () => {
  it('a typed number is shown with the default hint and no warning', async () => {
    render(<Harness />)
    const box = screen.getByRole('textbox', { name: 'Răspunsul' })
    await userEvent.type(box, '0,5')
    expect(box).toHaveValue('0,5')
    expect(screen.getByText('Scrie doar numărul: 12, 0,5, 1/2 sau 0,(3).')).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('warns that something that is not a number earns no points', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByRole('textbox'), 'x=3')
    expect(screen.getByRole('status')).toHaveTextContent('Nu pare un număr')
  })

  it('uses the caller\'s hint and warning', async () => {
    render(<Harness hint="Rezultatul final" warning="Doar numărul, te rog" />)
    await userEvent.type(screen.getByRole('textbox'), 'abc')
    expect(screen.getByText('Rezultatul final')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Doar numărul, te rog')
  })

  it('an answer longer than allowed says so instead', () => {
    render(<Harness start={'1'.repeat(MAX_NUMBER_LENGTH + 1)} />)
    expect(screen.getByRole('status')).toHaveTextContent('Răspunsul e prea lung')
  })

  it('Enter and leaving the box commit the answer', async () => {
    const onCommit = vi.fn()
    render(<Harness onCommit={onCommit} />)
    const box = screen.getByRole('textbox')
    await userEvent.type(box, '12{Enter}')
    expect(onCommit).toHaveBeenCalledTimes(1)
    fireEvent.blur(box)
    expect(onCommit).toHaveBeenCalledTimes(2)
  })

  it('disabled locks both the box and the fx switch', () => {
    render(<Harness disabled />)
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(screen.getByRole('button', { name: /Tastatura matematică/ })).toBeDisabled()
  })
})
