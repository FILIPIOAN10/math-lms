import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LinearFunction } from '@/components/figures/LinearFunction'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const values = () => screen.getByTestId('figure-values')
const set = (name: RegExp, value: number) => fireEvent.change(screen.getByRole('slider', { name }), { target: { value } })

describe('LinearFunction', () => {
  it('says the function and where it crosses the axes', () => {
    render(<LinearFunction />)
    expect(values()).toHaveTextContent('f(x) = x + 2: graficul taie axa Oy în (0; 2) și axa Ox în (−2; 0).')
  })

  it('a leans the line, b moves it', () => {
    render(<LinearFunction />)
    set(/^a,/, -2)
    set(/^b,/, 3)
    expect(values()).toHaveTextContent('f(x) = −2x + 3: graficul taie axa Oy în (0; 3) și axa Ox în (1,5; 0).')
    // From the top left to the bottom right of a 12 × 12 grid of 30: y(−6) = 15, y(6) = −9.
    expect(screen.getByTestId('graph')).toHaveAttribute('y1', '-270')
    expect(screen.getByTestId('graph')).toHaveAttribute('y2', '450')
  })

  it('a = 0 is a level line, a third is only about 0,33', () => {
    render(<LinearFunction />)
    set(/^a,/, 0)
    expect(values()).toHaveTextContent('f(x) = 2: graficul este paralel cu axa Ox, prin (0; 2).')
    set(/^b,/, 0)
    expect(values()).toHaveTextContent('f(x) = 0: graficul este chiar axa Ox.')
    set(/^a,/, 3)
    set(/^b,/, -1)
    expect(values()).toHaveTextContent('axa Ox în (≈ 0,33; 0)')
  })
})
