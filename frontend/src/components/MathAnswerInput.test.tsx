import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MathAnswerInput, type MathFieldLike } from '@/components/MathAnswerInput'
import { NumberAnswer } from '@/components/NumberAnswer'

/** A stand-in for MathLive's <math-field> (jsdom cannot run it): an element with a LaTeX `value`. */
function fakeField(): MathFieldLike {
  const element = document.createElement('div') as unknown as MathFieldLike
  element.value = ''
  return element
}
const load = () => Promise.resolve(fakeField)

/** The student "types" on the math keyboard: MathLive sets the value and fires input. */
function typeLatex(field: HTMLElement, latex: string) {
  act(() => {
    ;(field as MathFieldLike).value = latex
    field.dispatchEvent(new Event('input'))
  })
}

describe('MathAnswerInput', () => {
  it('sends the LaTeX to onChange and commits when the student leaves it', async () => {
    const onChange = vi.fn()
    const onCommit = vi.fn()
    render(<MathAnswerInput id="a" label="Răspunsul" value="" onChange={onChange} onCommit={onCommit} load={load} />)

    const field = await screen.findByTestId('math-answer')
    expect(field).toHaveAttribute('aria-label', 'Răspunsul')
    typeLatex(field, '\\frac{3}{4}')
    expect(onChange).toHaveBeenCalledWith('\\frac{3}{4}')
    act(() => {
      field.dispatchEvent(new Event('focusout'))
    })
    expect(onCommit).toHaveBeenCalled()
  })

  it('says so when MathLive cannot be loaded', async () => {
    render(<MathAnswerInput id="a" label="R" value="" onChange={vi.fn()} load={() => Promise.reject(new Error('offline'))} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Tastatura matematică nu s-a putut încărca')
  })
})

describe('NumberAnswer with the math keyboard', () => {
  function Harness() {
    const [value, setValue] = useState('')
    return (
      <>
        <NumberAnswer id="n" label="Răspunsul la întrebarea 1" value={value} onChange={setValue} loadMath={load} />
        <output data-testid="value">{value}</output>
      </>
    )
  }

  it('"fx" swaps the plain box for the formula box; a fraction from it is a number', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /Tastatura matematică/ }))
    expect(screen.queryByTestId('item-number')).not.toBeInTheDocument()

    typeLatex(await screen.findByTestId('math-answer'), '\\frac{6}{8}')
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('\\frac{6}{8}'))
    expect(screen.queryByText(/Nu pare un număr/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Înapoi la căsuța simplă' }))
    expect(screen.getByTestId('item-number')).toHaveValue('')
  })
})
