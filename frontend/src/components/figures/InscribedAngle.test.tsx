import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { InscribedAngle } from '@/components/figures/InscribedAngle'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const values = () => screen.getByTestId('figure-values')
const focus = (name: string) => screen.getByRole('button', { name: `Punctul ${name}` }).focus()

describe('InscribedAngle', () => {
  it('the inscribed angle is half the central one, wherever M is on its side', async () => {
    render(<InscribedAngle />)
    expect(values()).toHaveTextContent('Unghiul la centru ∠AOB are 120°. Unghiul înscris ∠AMB are 60°, jumătate.')
    focus('M')
    await userEvent.keyboard('{ArrowRight>8/}')
    expect(values()).toHaveTextContent('∠AMB are 60°')
  })

  it('a wider arc makes both grow, the half stays a half', async () => {
    render(<InscribedAngle />)
    focus('B')
    await userEvent.keyboard('{ArrowRight}')
    expect(values()).toHaveTextContent('∠AOB are 122°. Unghiul înscris ∠AMB are 61°')
  })

  it('past a half circle it speaks of the arc, the central angle being the other one', async () => {
    render(<InscribedAngle />)
    focus('B')
    await userEvent.keyboard('{ArrowRight>32/}')
    expect(values()).toHaveTextContent('Arcul AB dintre laturile unghiului are 184°. Unghiul înscris ∠AMB are 92°')
  })

  it('two points never land on one another', async () => {
    render(<InscribedAngle />)
    focus('M')
    await userEvent.keyboard('{ArrowRight>90/}') // from 100° towards A at 210°
    expect(values()).toHaveTextContent('∠AMB are 60°')
  })
})
