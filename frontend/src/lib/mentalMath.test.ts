import { describe, expect, it } from 'vitest'
import { answerText, fraction, isRight, MENTAL_MATH_LEVELS, nextSum, numberTyped, type Fraction } from '@/lib/mentalMath'

/** The same numbers every run. */
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

/** What the text says, worked out from the text alone. */
function valueOf(text: string): number {
  const expression = text.replaceAll('$', '')
    .replace(/^(\d+)\\% din (\d+)$/, '$1 * $2 / 100')
    .replace(/\\frac\{(\d+)\}\{(\d+)\}/g, '($1 / $2)')
    .replaceAll('\\cdot', '*').replaceAll(':', '/').replaceAll('^', '**')
  expect(expression).toMatch(/^[\d\s+\-*/().]+$/)
  return Number(new Function(`return ${expression}`)())
}
const asNumber = ({ top, bottom }: Fraction) => top / bottom

describe('nextSum', () => {
  it.each(MENTAL_MATH_LEVELS)('gives the right answer to every sum of $level', ({ level }) => {
    const random = seeded(7)
    const texts = new Set<string>()
    for (let i = 0; i < 500; i++) {
      const sum = nextSum(level, random)
      texts.add(sum.text)
      expect(asNumber(sum.answer), sum.text).toBeCloseTo(valueOf(sum.text), 9)
      expect(sum.answer.top, sum.text).toBeGreaterThanOrEqual(0)
      if (level !== 'FRACTIONS') expect(sum.answer.bottom, sum.text).toBe(1)
      expect(isRight(sum, answerText(sum.answer))).toBe(true)
    }
    expect(texts.size).toBeGreaterThan(15)
  })

  it('stays in range at the ends of the random numbers', () => {
    for (const { level } of MENTAL_MATH_LEVELS) {
      for (const r of [0, 0.999999]) expect(asNumber(nextSum(level, () => r).answer)).toBeCloseTo(valueOf(nextSum(level, () => r).text), 9)
    }
  })
})

describe('numberTyped', () => {
  it.each([
    ['12', 12, 1], [' 007 ', 7, 1], ['-3', -3, 1], ['−3', -3, 1], ['0,5', 1, 2], ['.25', 1, 4], ['6/8', 3, 4], ['6 : 8', 3, 4],
    ['1 1/2', 3, 2], ['-1 1/2', -3, 2], ['0,(3)', 1, 3], ['0,1(6)', 1, 6], ['\\frac{10}{12}', 5, 6], ['1\\frac{1}{2}', 3, 2], ['0', 0, 1],
  ])('reads %s', (text, top, bottom) => expect(numberTyped(text)).toEqual({ top, bottom }))

  it.each(['', 'abc', '1/0', '2^3', '3,4,5'])('refuses "%s"', (text) => expect(numberTyped(text)).toBeNull())

  it('takes an answer that is not in lowest terms', () => {
    const sum = { text: '', answer: fraction(3, 4) }
    expect(isRight(sum, '6/8')).toBe(true)
    expect(isRight(sum, '0,75')).toBe(true)
    expect(isRight(sum, '3/5')).toBe(false)
  })
})
