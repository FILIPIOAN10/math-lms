import type { QuizItemType } from '@/lib/api'

/** Matches NumericAnswer.MAX_LENGTH on the server. */
export const MAX_NUMBER_LENGTH = 40

const NUMBER = /^[+\-−–]?\s*(?:\d+\s+\d+\s*[/:]\s*\d+|\d+\s*[/:]\s*\d+|\d*[.,]\d*(?:\(\d+\))?|\d+)$/

const LATEX_FRACTION = /\\[dt]?frac\{\s*(-?)([^{}]*)\}\{([^{}]*)\}/g
const LATEX_COMPACT_FRACTION = /\\[dt]?frac(\d)(\d)/g

/**
 * 3.2: what the math keyboard writes, as a student would type it - the same reading as NumericAnswer.fromLatex on the
 * server: \frac{6}{8} = 6/8, 1\frac{1}{2} = 1 1/2, 0{,}5 = 0,5, \left(3\right) = (3), thin spaces dropped.
 */
export function latexToPlain(text: string): string {
  if (!text.includes('\\') && !text.includes('{')) return text
  const s = text
    .replaceAll('{,}', ',')
    .replaceAll('{.}', '.')
    .replaceAll('\\left(', '(')
    .replaceAll('\\right)', ')')
    .replace(/\\[,;! ]/g, '')
  const result = s.replace(LATEX_FRACTION, (_match, minus: string, top: string, bottom: string, offset: number) => {
    const mixed = offset > 0 && /\d/.test(s[offset - 1])
    return `${minus ? '-' : ''}${mixed ? ' ' : ''}${top.trim()}/${bottom.trim()}`
  })
  const compact = result.replace(LATEX_COMPACT_FRACTION, (_match, top: string, bottom: string, offset: number) => {
    const mixed = offset > 0 && /\d/.test(result[offset - 1])
    return (mixed ? ' ' : '') + top + '/' + bottom
  })
  return compact.startsWith('--') ? compact.slice(2) : compact
}

/** Whether the answer was written with the math keyboard (it is LaTeX, not plain text). */
export function isLatex(text: string): boolean {
  return /[\\{}^]/.test(text)
}

/**
 * Whether the text reads as a number the server can mark: only to warn while typing, the server decides. Same forms as
 * NumericAnswer: 12, 0,5, 1/2, 1 1/2 and the periodic 0,(3) - also as the math keyboard writes them.
 */
export function isNumber(text: string): boolean {
  const trimmed = latexToPlain(text).trim()
  return /\d/.test(trimmed) && NUMBER.test(trimmed) && !/[/:]\s*0+$/.test(trimmed)
}

/** How each kind of question is named next to its number. */
export function itemTypeLabel(type: QuizItemType): string {
  if (type === 'SINGLE_CHOICE') return 'Grilă'
  return type === 'NUMERIC' ? 'Răspuns numeric' : 'Cu rezolvare'
}
