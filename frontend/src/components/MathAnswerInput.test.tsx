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
  function Harness({ start = '', loadMath = load }: { start?: string; loadMath?: () => Promise<() => MathFieldLike> }) {
    const [value, setValue] = useState(start)
    return (
      <>
        <NumberAnswer id="n" label="Răspunsul la întrebarea 1" value={value} onChange={setValue} loadMath={loadMath} />
        <output data-testid="value">{value}</output>
      </>
    )
  }
  const toMath = () => userEvent.click(screen.getByRole('button', { name: /Tastatura matematică/ }))
  const toPlain = () => userEvent.click(screen.getByRole('button', { name: 'Înapoi la căsuța simplă' }))

  it('"fx" swaps the plain box for the formula box; a fraction from it is a number', async () => {
    render(<Harness />)
    await toMath()
    expect(screen.queryByTestId('item-number')).not.toBeInTheDocument()

    typeLatex(await screen.findByTestId('math-answer'), '\\frac{6}{8}')
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('\\frac{6}{8}'))
    expect(screen.queryByText(/Nu pare un număr/)).not.toBeInTheDocument()
  })

  it('switching back and forth keeps a fraction: written plainly in the box, drawn again with the keyboard', async () => {
    render(<Harness />)
    await toMath()
    typeLatex(await screen.findByTestId('math-answer'), '\\frac{6}{8}')

    await toPlain()
    expect(screen.getByTestId('item-number')).toHaveValue('6/8')
    expect(screen.getByTestId('value')).toHaveTextContent('\\frac{6}{8}') // nothing rewritten until the student types

    await toMath()
    expect(await screen.findByTestId('math-answer')).toHaveProperty('value', '\\frac{6}{8}')
    expect(screen.getByTestId('value')).toHaveTextContent('\\frac{6}{8}')
  })

  it('typing in the plain box after switching makes the plain text the answer', async () => {
    render(<Harness start={'\\frac{3}{4}'} />)
    await screen.findByTestId('math-answer')
    await toPlain()
    await userEvent.type(screen.getByTestId('item-number'), '5')
    expect(screen.getByTestId('value')).toHaveTextContent(/^3\/45$/)
  })

  it('a formula the plain box cannot show is cleared only after a yes, and "fx" brings it back', async () => {
    render(<Harness />)
    await toMath()
    typeLatex(await screen.findByTestId('math-answer'), '\\sqrt{2}')

    await toPlain()
    expect(screen.getByRole('group', { name: 'Treci la căsuța simplă?' })).toHaveTextContent('radical')
    await userEvent.click(screen.getByRole('button', { name: 'Rămân la formulă' }))
    expect(screen.queryByRole('group', { name: 'Treci la căsuța simplă?' })).not.toBeInTheDocument()
    expect(screen.getByTestId('math-answer')).toHaveProperty('value', '\\sqrt{2}')
    expect(screen.getByTestId('value')).toHaveTextContent('\\sqrt{2}')

    await toPlain()
    await userEvent.click(screen.getByRole('button', { name: 'Șterg formula' }))
    expect(screen.getByTestId('item-number')).toHaveValue('')
    expect(screen.getByTestId('value')).toBeEmptyDOMElement()
    expect(screen.getByText(/apasă fx ca s-o readuci/)).toBeInTheDocument()

    await toMath()
    expect(await screen.findByTestId('math-answer')).toHaveProperty('value', '\\sqrt{2}')
    expect(screen.getByTestId('value')).toHaveTextContent('\\sqrt{2}')
  })

  it('when the math keyboard cannot load, the plain box takes over with the answer kept', async () => {
    render(<Harness start={'\\frac{3}{4}'} loadMath={() => Promise.reject(new Error('offline'))} />)
    expect(await screen.findByTestId('item-number')).toHaveValue('3/4')
    expect(screen.getByText(/Tastatura matematică nu s-a putut încărca/)).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('value')).toHaveTextContent('\\frac{3}{4}')
    await userEvent.type(screen.getByTestId('item-number'), '0')
    expect(screen.getByTestId('value')).toHaveTextContent(/^3\/40$/)
  })

  it('without the keyboard, a formula the plain box cannot write is still shown to be edited, not lost', async () => {
    render(<Harness start={'\\sqrt{2}'} loadMath={() => Promise.reject(new Error('offline'))} />)
    expect(await screen.findByTestId('item-number')).toHaveValue('\\sqrt{2}')
    expect(screen.getByTestId('value')).toHaveTextContent('\\sqrt{2}')
  })

  it('"fx" tries the keyboard again after it failed to load', async () => {
    let attempts = 0
    const flaky = () => (++attempts === 1 ? Promise.reject(new Error('offline')) : load())
    render(<Harness start={'\\frac{3}{4}'} loadMath={flaky} />)
    await screen.findByTestId('item-number')
    await toMath()
    expect(await screen.findByTestId('math-answer')).toHaveProperty('value', '\\frac{3}{4}')
    expect(screen.queryByText(/nu s-a putut încărca/)).not.toBeInTheDocument()
  })
})
