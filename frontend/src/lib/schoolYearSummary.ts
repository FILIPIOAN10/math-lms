import type { YearSummary } from '@/lib/api'
import { roCount } from '@/lib/format'

/** „2026–2027". */
export function yearLabel(startYear: number): string {
  return `${startYear}–${startYear + 1}`
}

/** Whole hours from two hours up: nobody reads "1.345 de minute". */
export function timeWorked(minutes: number): { value: number; label: string } {
  if (minutes < 120) return { value: minutes, label: minutes === 1 ? 'minut' : 'minute' }
  return { value: Math.floor(minutes / 60), label: 'ore' }
}

/** Nothing done this school year: no page of zeros and no diploma. */
export function quietYear(year: YearSummary): boolean {
  return year.questions === 0 && year.tests === 0 && year.mistakesLearned === 0
}

/** The lines of the diploma: only what there is to be proud of. */
export function diplomaLines(year: YearSummary): string[] {
  const time = timeWorked(year.minutes)
  return [
    year.questions > 0 && `${roCount(year.questions, 'întrebare lucrată', 'întrebări lucrate')}`,
    year.tests > 0 && `${roCount(year.tests, 'test dat', 'teste date')}`,
    year.minutes > 0 && `${roCount(time.value, time.label, time.label)} de lucru`,
    year.mistakesLearned > 0 && `${roCount(year.mistakesLearned, 'greșeală învățată', 'greșeli învățate')}`,
    year.badges > 0 && `${roCount(year.badges, 'insignă câștigată', 'insigne câștigate')}`,
    year.best && `cel mai bun capitol: ${year.best.title}, ${year.best.percent}%`,
    year.grown && `cel mai mult a crescut la ${year.grown.title}: de la ${year.grown.from}% la ${year.grown.to}%`,
  ].filter((line): line is string => Boolean(line))
}
