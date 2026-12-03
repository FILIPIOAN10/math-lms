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

/** The same lesson and the same expected blocks as the server's FormulaBlocksTest: both sides must agree. */
const SECTION_LESSON = [
  '# G3 · Triunghiul',
  '',
  '## Definiții',
  '',
  '- Un rând cu $x$ în afara secțiunii nu e formulă.',
  '',
  '## Formule și proprietăți',
  '',
  '- Distanța dintre două puncte $A$ și $B$ are formula: $AB = \\sqrt{(x_B - x_A)^2}$.',
  '- **Teorema bisectoarei:** Dacă $AD$ este bisectoare, atunci $\\frac{AB}{AC} = \\frac{BD}{DC}$.',
  '- **L.U.L.** (Latură-Unghi-Latură): fără formulă.',
  '- Distanța dintre două puncte pe axa $Ox$ este $|a - b|$.',
  '- $a^2 + b^2 = c^2$',
  '',
  '## Tipuri de probleme EN',
  '',
  '- Încă un rând cu $y$, după secțiune.',
].join('\n')

const formulas = (md: string) => splitFormulas(md).filter((s) => s.kind === 'formula')

describe('splitFormulas — the formulas section', () => {
  it('the bullets with math become formulas with the same names and ids as on the server', () => {
    const found = formulas(SECTION_LESSON)
    expect(found.map((f) => f.kind === 'formula' && f.slug)).toEqual([
      'distanta-dintre-doua-puncte', 'teorema-bisectoarei', 'distanta-dintre-doua-puncte-pe-axa', 'formula-5'])
    expect(found.map((f) => f.kind === 'formula' && f.name)).toEqual([
      'Distanța dintre două puncte', 'Teorema bisectoarei', 'Distanța dintre două puncte pe axa', 'Formula 5'])
    expect(found[0]).toMatchObject({ latex: 'Distanța dintre două puncte $A$ și $B$ are formula: $AB = \\sqrt{(x_B - x_A)^2}$.' })
    expect(found[1]).toMatchObject({ latex: 'Dacă $AD$ este bisectoare, atunci $\\frac{AB}{AC} = \\frac{BD}{DC}$.' })
  })

  it('keeps everything else as text, in order', () => {
    const segments = splitFormulas(SECTION_LESSON)
    const texts = segments.filter((s) => s.kind === 'text').map((s) => s.kind === 'text' && s.text).join('\n')
    expect(texts).toContain('în afara secțiunii')
    expect(texts).toContain('**L.U.L.**')
    expect(texts).toContain('după secțiune')
    expect(texts).not.toContain('Teorema bisectoarei')
  })

  it('cuts a long name at a word and numbers the same name twice', () => {
    const found = formulas([
      '## Formule și proprietăți',
      '- Aria triunghiului determinat de axele de coordonate și graficul funcției se calculează ca aria $A$.',
      '- Simetricul punctului $M$ față de $O$.',
      '- Simetricul punctului $M$ față de $Ox$.',
      '- **Amplificarea cu un număr natural $n \\neq 0$:** $\\frac{a}{b} = \\frac{an}{bn}$',
    ].join('\n'))
    expect(found[0]).toMatchObject({ name: 'Aria triunghiului determinat de axele de coordonate și…' })
    expect(found.slice(1, 3).map((f) => f.kind === 'formula' && f.slug)).toEqual(['simetricul-punctului', 'simetricul-punctului-2'])
    expect(found[3]).toMatchObject({ name: 'Amplificarea cu un număr natural', latex: '$\\frac{a}{b} = \\frac{an}{bn}$' })
  })
})
