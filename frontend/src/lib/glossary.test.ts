import { describe, expect, it } from 'vitest'
import type { GlossaryTerm } from '@/lib/api'
import { piecesOf, termMarker } from '@/lib/glossary'

const term = (id: number, name: string): GlossaryTerm => ({ id, term: name, definition: 'x', chapterId: null, chapterCode: null })
const terms = [term(1, 'număr'), term(2, 'număr prim'), term(3, 'raza'), term(4, 'fracție'), term(5, 'x')]

/** What gets marked in the text, as "id:words". */
const found = (text: string, mark = termMarker(terms)) =>
  piecesOf(mark(text)).filter((p) => p.termId !== null).map((p) => `${p.termId}:${p.text}`)

describe('termMarker', () => {
  it('marks only the first appearance of a term, across the pieces of one lesson', () => {
    const mark = termMarker(terms)
    expect(found('O fracție și altă fracție.', mark)).toEqual(['4:fracție'])
    expect(found('Tot o fracție.', mark)).toEqual([])
  })

  it('never marks inside a formula', () => {
    expect(found('Calculăm $x + 1$, $$x^2$$, \\(x\\) și \\[x = raza\\].')).toEqual([])
    expect(found('Din $x + 1$ aflăm raza.')).toEqual(['3:raza'])
    expect(found('Aria e \\pi x')).toEqual([]) // LaTeX written without its $
  })

  it('leaves headings, tables and figures alone', () => {
    expect(found('## Raza\n| raza | 3 |\n![raza](desen:3)\nAici raza se vede.')).toEqual(['3:raza'])
  })

  it('takes the longest term, whole words only, whatever the capitals or the old ţ and ş', () => {
    expect(found('Număr prim: un număr cu doi divizori.')).toEqual(['2:Număr prim', '1:număr'])
    expect(found('numărul nu e în dicționar, nici crazar')).toEqual([])
    expect(found('O fracţie.')).toEqual(['4:fracţie'])
    expect(found('Un număr\nprim.')).toEqual(['2:număr\nprim'])
  })

  it('keeps every character of the text', () => {
    const text = 'Un **număr prim** și $x$, apoi raza.\n- fracție'
    expect(piecesOf(termMarker(terms)(text)).map((p) => p.text).join('')).toBe(text)
    expect(termMarker([])(text)).toBe(text)
  })
})
