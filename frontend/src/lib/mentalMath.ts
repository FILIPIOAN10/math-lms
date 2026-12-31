import type { MentalMathLevel } from '@/lib/api'
import { isNumber, latexToPlain } from '@/lib/numericAnswer'

/** „Calcul rapid”: the sums of a level, made here with their answers, and reading what the student typed. */

export const GAME_SECONDS = 60
/** What the server accepts for one minute (MentalMathRecords.MAX_CORRECT). */
export const MAX_CORRECT = 60

export const MENTAL_MATH_LEVELS: { level: MentalMathLevel; label: string; example: string }[] = [
  { level: 'ADDITION', label: 'Adunări și scăderi', example: '$47 + 38$' },
  { level: 'MULTIPLICATION', label: 'Înmulțiri și împărțiri', example: '$7 \\cdot 8$' },
  { level: 'FRACTIONS', label: 'Fracții', example: '$\\frac{1}{2} + \\frac{1}{3}$' },
  { level: 'PERCENTS', label: 'Procente', example: '$25\\%$ din $80$' },
  { level: 'POWERS', label: 'Puteri', example: '$2^5$' },
]

/** Lowest terms, the denominator above 0: two equal numbers are the same pair. */
export interface Fraction {
  top: number
  bottom: number
}

export interface Sum {
  /** With $…$ around its formulas. */
  text: string
  answer: Fraction
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b)
}

export function fraction(top: number, bottom = 1): Fraction {
  const by = gcd(top, bottom) * (bottom < 0 ? -1 : 1)
  return { top: top / by, bottom: bottom / by }
}

/** The next sum of a level; `random` gives numbers in [0, 1), as Math.random does. */
export function nextSum(level: MentalMathLevel, random: () => number = Math.random): Sum {
  const int = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
  const either = () => random() < 0.5
  switch (level) {
    case 'ADDITION': {
      const a = int(11, 99)
      const b = int(6, 89)
      if (either()) return { text: `$${a} + ${b}$`, answer: fraction(a + b) }
      const [big, small] = a >= b ? [a, b] : [b, a]
      return { text: `$${big} - ${small}$`, answer: fraction(big - small) }
    }
    case 'MULTIPLICATION': {
      const a = int(3, 12)
      const b = int(3, 12)
      return either() ? { text: `$${a} \\cdot ${b}$`, answer: fraction(a * b) } : { text: `$${a * b} : ${a}$`, answer: fraction(b) }
    }
    case 'FRACTIONS': {
      const b = int(2, 6)
      const d = int(2, 6)
      const a = int(1, b - 1)
      const c = int(1, d - 1)
      const left = `\\frac{${a}}{${b}}`
      const right = `\\frac{${c}}{${d}}`
      if (either()) return { text: `$${left} \\cdot ${right}$`, answer: fraction(a * c, b * d) }
      return { text: `$${left} + ${right}$`, answer: fraction(a * d + c * b, b * d) }
    }
    case 'PERCENTS': {
      const percents = [5, 10, 20, 25, 30, 40, 50, 60, 75, 80]
      const p = percents[int(0, percents.length - 1)]
      const n = (100 / gcd(p, 100)) * int(1, p % 25 === 0 ? 12 : 8) // a whole answer
      return { text: `$${p}\\%$ din $${n}$`, answer: fraction((p * n) / 100) }
    }
    case 'POWERS': {
      const exponent = int(2, 5)
      const base = exponent === 2 ? int(2, 15) : exponent === 3 ? int(2, 5) : int(2, 3)
      return { text: `$${base}^${exponent}$`, answer: fraction(base ** exponent) }
    }
  }
}

/** What was typed, as a number (12, −3, 0,5, 1/2, 1 1/2, 0,(3), or drawn with the keyboard); null = not a number. */
export function numberTyped(text: string): Fraction | null {
  if (!isNumber(text)) return null
  const plain = latexToPlain(text).trim().replace(/^[−–]/, '-')
  const sign = plain.startsWith('-') ? -1 : 1
  const rest = plain.replace(/^[+-]\s*/, '')
  const divided = /^(?:(\d+)\s+)?(\d+)\s*[/:]\s*(\d+)$/.exec(rest)
  if (divided) {
    const bottom = Number(divided[3])
    return fraction(sign * (Number(divided[1] ?? 0) * bottom + Number(divided[2])), bottom)
  }
  const decimal = /^(\d*)(?:[.,](\d*)(?:\((\d+)\))?)?$/.exec(rest)
  if (!decimal) return null
  const [, whole, places = '', repeated] = decimal
  const once = Number(whole + places)
  if (!repeated) return fraction(sign * once, 10 ** places.length)
  // 0,1(6) = (16 - 1) / 90
  return fraction(sign * (Number(whole + places + repeated) - once), 10 ** places.length * (10 ** repeated.length - 1))
}

export function isRight(sum: Sum, typed: string): boolean {
  const number = numberTyped(typed)
  return number !== null && number.top === sum.answer.top && number.bottom === sum.answer.bottom
}

/** The answer as it is written: 12 or 5/6. */
export function answerText({ top, bottom }: Fraction): string {
  return bottom === 1 ? String(top) : `${top}/${bottom}`
}
