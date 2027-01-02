import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { optionRowClass, readingTextClass, selectClass } from '@/lib/formClasses'

/* Under a finger - a phone, or a tablet of any width (the `touch` variant of index.css) - every button and box is at
 * least 44 px tall (Apple / WCAG AAA target size); with a mouse from 640 px up the compact sizes stay. A box's text is 16 px there, or iPhone zooms the page in when it gets focus. */
describe('touch targets on a phone and a tablet', () => {
  it('makes the usual buttons 44 px tall', () => {
    for (const size of ['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg'] as const) {
      expect(buttonVariants({ size })).toMatch(/touch:(h|size)-11/)
    }
  })

  it('makes an answer row at least 44 px tall with 16 px text below 640 px', () => {
    expect(optionRowClass).toMatch(/min-h-14/)
    expect(optionRowClass).toMatch(/max-sm:text-base/)
    expect(readingTextClass).toMatch(/max-sm:text-base/)
  })

  it('makes dropdowns 44 px tall with 16 px text', () => {
    expect(selectClass).toMatch(/touch:h-11/)
    expect(selectClass).toMatch(/touch:text-base/)
  })

  it('gives a long text box 16 px text, or iPhone zooms in on it too', () => {
    render(<Textarea aria-label="Comentariu" />)
    expect(screen.getByLabelText('Comentariu').className).toMatch(/touch:text-base/)
  })

  it('makes text boxes 44 px tall with 16 px text', () => {
    render(<Input aria-label="Email" />)
    expect(screen.getByLabelText('Email').className).toMatch(/touch:h-11/)
    expect(screen.getByLabelText('Email').className).toMatch(/touch:text-base/)
  })
})
