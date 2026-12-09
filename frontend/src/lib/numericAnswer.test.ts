import { describe, expect, it } from 'vitest'
import { isLatex, isNumber, itemTypeLabel, latexToPlain, plainAnswer } from '@/lib/numericAnswer'

describe('isNumber', () => {
  it.each(['12', '0,5', '0.5', ',5', '1/2', '1:2', '-3/4', '−3/4', '+7', '1 1/2', '0,(3)', '1,2(3)', ' 3 / 4 '])('accepts %s', (text) => {
    expect(isNumber(text)).toBe(true)
  })

  it.each(['', '  ', 'abc', '20 cm', 'x=3', '2√3', '1/0', '1/', '/2', '1,2,3', '1 2', '0,(', '3-', ','])('refuses %s', (text) => {
    expect(isNumber(text)).toBe(false)
  })
})

describe('latexToPlain (3.2, the math keyboard)', () => {
  it.each([
    ['\\frac{6}{8}', '6/8'],
    ['-\\frac{3}{4}', '-3/4'],
    ['\\frac{-3}{4}', '-3/4'],
    ['1\\frac{1}{2}', '1 1/2'],
    ['\\frac34', '3/4'],
    ['-\\frac34', '-3/4'],
    ['1\\frac12', '1 1/2'],
    ['0{,}5', '0,5'],
    ['0{,}\\left(3\\right)', '0,(3)'],
    ['3\\,', '3'],
    ['12', '12'],
  ])('reads %s as %s', (latex, plain) => {
    expect(latexToPlain(latex)).toBe(plain)
  })

  it('a number from the keyboard is a number, a root or pi is not', () => {
    expect(isNumber('\\frac{6}{8}')).toBe(true)
    expect(isNumber('\\frac34')).toBe(true)
    expect(isNumber('0{,}\\left(3\\right)')).toBe(true)
    expect(isNumber('\\sqrt{2}')).toBe(false)
    expect(isNumber('\\pi')).toBe(false)
    expect(isNumber('\\frac{1}{0}')).toBe(false)
    expect(isLatex('\\frac{1}{2}')).toBe(true)
    expect(isLatex('1/2')).toBe(false)
  })
})

describe('plainAnswer (switching back to the plain box)', () => {
  it.each([
    ['\\frac{6}{8}', '6/8'],
    ['1\\frac{1}{2}', '1 1/2'],
    ['-\\frac34', '-3/4'],
    ['0{,}\\left(3\\right)', '0,(3)'],
    ['0,75', '0,75'],
    ['', ''],
  ])('writes %s as %s', (answer, plain) => {
    expect(plainAnswer(answer)).toBe(plain)
  })

  it.each(['\\sqrt{2}', '2^{3}', '\\pi', '3\\cdot4', '\\frac{\\sqrt{2}}{2}'])('cannot write %s plainly', (answer) => {
    expect(plainAnswer(answer)).toBeNull()
  })
})

describe('itemTypeLabel', () => {
  it('names each kind of question', () => {
    expect(itemTypeLabel('SINGLE_CHOICE')).toBe('Grilă')
    expect(itemTypeLabel('OPEN')).toBe('Cu rezolvare')
    expect(itemTypeLabel('NUMERIC')).toBe('Răspuns numeric')
  })
})
