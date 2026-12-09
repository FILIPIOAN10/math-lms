import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { MathField } from './MathField'

/** The announcement form in small: a statement box with its live preview, and the button under it. */
function Announcement() {
  const [text, setText] = useState('')
  return (
    <form>
      <label htmlFor="text">Textul anunțului</label>
      <MathField id="text" multiline livePreview value={text} onChange={setText} />
      <button type="submit">Trimite anunțul</button>
    </form>
  )
}

function typeIn(text: string) {
  render(<Announcement />)
  const box = screen.getByLabelText('Textul anunțului')
  act(() => box.focus())
  fireEvent.change(box, { target: { value: text } })
  return box
}

describe('MathField', () => {
  it('typesets once the press that took the focus away is released, so nothing moves under the pointer mid-click', async () => {
    const box = typeIn('Joi avem test din fracții.')
    const send = screen.getByRole('button', { name: 'Trimite anunțul' })

    // Typesetting at once would drop the preview and move the button away between press and release: no click
    fireEvent.mouseDown(send)
    act(() => box.blur())
    expect(screen.getByLabelText('Textul anunțului').tagName).toBe('TEXTAREA')

    fireEvent.mouseUp(send)
    await waitFor(() => expect(screen.getByTitle('Clic ca să modifici')).toHaveTextContent('Joi avem test din fracții.'))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('typesets at once when the focus leaves with the keyboard', () => {
    const box = typeIn('x')

    act(() => box.blur())

    expect(screen.getByTitle('Clic ca să modifici')).toHaveTextContent('x')
  })
})
