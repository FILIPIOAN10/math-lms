/**
 * A day of the school year a class in the archive belongs to. One put away in September or October, after the new year
 * began, is still last year's (the server names it so too).
 */
export function dayOfEndedYear(archivedAt: string | null): Date {
  const day = archivedAt === null ? new Date() : new Date(archivedAt)
  return day.getMonth() === 8 || day.getMonth() === 9 ? new Date(day.getFullYear(), 7, 31) : day
}

/** What the new school year does with a class: its students move to the next one, they finished, or nothing changes. */
export type YearStep = 'next' | 'finished' | 'stay'

/** Grades 5 to 12 as Romanian classes write them. Only these: the 2 of „Grupa 2” is not a grade. */
const ROMAN = ['V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
const FIRST = 5
const LAST = FIRST + ROMAN.length - 1
/** The last grade of a school: its students leave. */
const FINAL_GRADES = [8, LAST]

/** „8A”, „Clasa a 8-a”: a number of its own. */
const DIGITS = /(^|\D)(1[0-2]|[5-9])(?!\d)/
/** „a VIII-a B”, „VIIIA”: a numeral of its own, at most with the class's letter after it. */
const NUMERAL = /(^|[^\p{L}\d])(XII|XI|X|IX|VIII|VII|VI|V)(?=[A-H]?(?![\p{L}\d]))/u
/** „2025-2026”, „2025/26”: the school year, when the name says it. */
const YEARS = /(20\d\d)(\s*[-–/]\s*)(20\d\d|\d\d)(?!\d)/

function gradeOf(name: string): number | null {
  const digits = DIGITS.exec(name)
  if (digits) return Number(digits[2])
  const numeral = NUMERAL.exec(name)
  return numeral ? ROMAN.indexOf(numeral[2]) + FIRST : null
}

/** What most likely happens to a class, read from its name; one that says no grade stays as it is. */
export function likelyStep(name: string): YearStep {
  const grade = gradeOf(name)
  if (grade === null) return 'stay'
  return FINAL_GRADES.includes(grade) ? 'finished' : 'next'
}

/** The next class's name: „5A” → „6A”, „a VII-a B 2025-2026” → „a VIII-a B 2026-2027”; '' when the name says no grade. */
export function nextClassName(name: string): string {
  const grade = gradeOf(name)
  if (grade === null || grade === LAST) return ''
  const next = DIGITS.test(name)
    ? name.replace(DIGITS, (_, before: string) => `${before}${grade + 1}`)
    : name.replace(NUMERAL, (_, before: string) => `${before}${ROMAN[grade + 1 - FIRST]}`)
  return next.replace(YEARS, (_, from: string, dash: string, to: string) =>
    `${Number(from) + 1}${dash}${String((Number(to) + 1) % 10 ** to.length).padStart(to.length, '0')}`)
}
