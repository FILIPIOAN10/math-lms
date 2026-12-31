import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Pythagoras } from '@/components/figures/Pythagoras'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const values = () => screen.getByTestId('figure-values')

describe('Pythagoras', () => {
  it('starts from 3, 4, 5', () => {
    render(<Pythagoras />)
    expect(values()).toHaveTextContent('AB² + AC² = 4² + 3² = 16 + 9 = 25, deci BC = 5')
  })

  it('the arrows change the legs, between 2 and 8, and the squares keep adding up', async () => {
    render(<Pythagoras />)
    screen.getByRole('button', { name: 'Punctul B' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(values()).toHaveTextContent('5² + 3² = 25 + 9 = 34, deci BC ≈ 5,83')
    await userEvent.keyboard('{ArrowRight>9/}')
    expect(values()).toHaveTextContent('8² + 3² = 64 + 9 = 73')

    screen.getByRole('button', { name: 'Punctul C' }).focus()
    await userEvent.keyboard('{ArrowUp>3/}')
    expect(values()).toHaveTextContent('8² + 6² = 64 + 36 = 100, deci BC = 10')
    await userEvent.keyboard('{ArrowDown>9/}')
    expect(values()).toHaveTextContent('8² + 2²')
  })
})
