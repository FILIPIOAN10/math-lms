import { describe, expect, it } from 'vitest'
import { splitFormulas } from '@/lib/formulaBlocks'

describe('splitFormulas', () => {
  it('cuts the lesson into text and the marked formulas, in order', () => {
    const md = 'Înainte.\n:::formula id=aria-trapez name="Aria trapezului"\n$A = \\frac{(B+b)h}{2}$\n:::\nDupă.'
    expect(splitFormulas(md)).toEqual([
      { kind: 'text', text: 'Înainte.' },
      { kind: 'formula', slug: 'aria-trapez', name: 'Aria trapezului', latex: '$A = \\frac{(B+b)h}{2}$' },
      { kind: 'text', text: 'După.' },
    ])
  })

  it('a lesson without formulas is one text', () => {
    expect(splitFormulas('Doar text.')).toEqual([{ kind: 'text', text: 'Doar text.' }])
  })

  it('a block without id or never closed stays text', () => {
    expect(splitFormulas(':::formula name="X"\n$x$\n:::')).toEqual([{ kind: 'text', text: ':::formula name="X"\n$x$\n:::' }])
    expect(splitFormulas(':::formula id=a\n$x$')).toEqual([{ kind: 'text', text: ':::formula id=a\n$x$' }])
  })

  it('without a name the id is the name', () => {
    expect(splitFormulas(':::formula id=pitagora\n$a^2+b^2=c^2$\n:::')).toEqual([
      { kind: 'formula', slug: 'pitagora', name: 'pitagora', latex: '$a^2+b^2=c^2$' },
    ])
  })
})
