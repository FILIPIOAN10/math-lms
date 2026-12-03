import { describe, expect, it } from 'vitest'
import { speakMath, speakOptions } from '@/lib/speakMath'

const say = (latex: string) => speakMath(`$${latex}$`)

describe('speakMath', () => {
  it('fractions: simple ones "pe", the rest "fracția …, supra …"', () => {
    expect(say('\\frac{3}{4}')).toBe('trei pe patru')
    expect(say('\\frac{a+1}{2}')).toBe('fracția a plus unu, supra doi')
    expect(say('\\frac{\\sqrt{2}}{2}')).toBe('fracția radical din doi, supra doi')
  })

  it('powers', () => {
    expect(say('x^2')).toBe('x la pătrat')
    expect(say('x^3')).toBe('x la cub')
    expect(say('x^n')).toBe('x la puterea n')
    expect(say('2^{10}')).toBe('doi la puterea zece')
  })

  it('roots', () => {
    expect(say('\\sqrt{2}')).toBe('radical din doi')
    expect(say('\\sqrt[3]{8}')).toBe('radical de ordinul trei din opt')
  })

  it('operations and relations', () => {
    expect(say('2 \\cdot 3')).toBe('doi ori trei')
    expect(say('2 \\times 3')).toBe('doi ori trei')
    expect(say('6 : 2')).toBe('șase împărțit la doi')
    expect(say('6 \\div 2')).toBe('șase împărțit la doi')
    expect(say('x = 5')).toBe('x egal cinci')
    expect(say('x \\neq 0')).toBe('x diferit de zero')
    expect(say('x \\le 3')).toBe('x mai mic sau egal cu trei')
    expect(say('x \\geq 3')).toBe('x mai mare sau egal cu trei')
    expect(say('a - b')).toBe('a minus b')
  })

  it('geometry', () => {
    expect(say('\\angle ABC')).toBe('unghiul A B C')
    expect(say('\\triangle ABC')).toBe('triunghiul A B C')
    expect(say('AB \\parallel CD')).toBe('A B paralel cu C D')
    expect(say('AB \\perp CD')).toBe('A B perpendicular pe C D')
    expect(say('90^\\circ')).toBe('nouăzeci grade')
    expect(say('\\pi r^2')).toBe('pi r la pătrat')
  })

  it('numbers: decimals with "virgulă", negatives with "minus", big ones stay digits', () => {
    expect(say('3,5')).toBe('trei virgulă cinci')
    expect(say('-2')).toBe('minus doi')
    expect(say('25\\%')).toBe('douăzeci și cinci la sută')
    expect(say('1250')).toBe('1250')
  })

  it('sets', () => {
    expect(say('x \\in \\mathbb{R}')).toBe('x aparține R')
    expect(say('\\{1, 2\\}')).toBe('mulțimea unu, doi')
  })

  it('keeps the words around the math and drops Markdown marks', () => {
    expect(speakMath('**Calculează** $\\frac{1}{2}$ din 10.')).toBe('Calculează unu pe doi din 10.')
  })

  it('an unknown command is skipped, its letters read', () => {
    expect(say('\\overline{AB}')).toBe('A B')
    expect(say('\\text{cm}')).toBe('cm')
  })

  it('reads the options of a grila as "Varianta A: …"', () => {
    expect(speakOptions(['$\\frac{1}{2}$', '3'])).toBe('Varianta A: unu pe doi. Varianta B: 3.')
  })
})
