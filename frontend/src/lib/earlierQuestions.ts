import type { EarlierQuestion } from '@/lib/api'
import { roCount } from '@/lib/format'

/** How many a homework is offered at first: a reminder, not a second test. */
export const PROPOSED = 3

/** The one to show instead of `itemId`: the next on the list that is not shown, going round; null = no other left. */
export function anotherQuestion(questions: EarlierQuestion[], shown: number[], itemId: number): number | null {
  const at = questions.findIndex((q) => q.itemId === itemId)
  const rest = [...questions.slice(at + 1), ...questions.slice(0, Math.max(at, 0))]
  return rest.find((q) => !shown.includes(q.itemId))?.itemId ?? null
}

/** "nu a știut-o nimeni", "a știut-o 1 din 8", "au știut-o 3 din 8". */
export function knewText({ knew, students }: EarlierQuestion): string {
  if (knew === 0) return 'nu a știut-o nimeni'
  return `${knew === 1 ? 'a' : 'au'} știut-o ${knew} din ${students}`
}

/** What a homework's confirmation adds when it asks some again; '' for none. */
export function earlierNote(count: number): string {
  return count === 0 ? '' : ` La final are și ${roCount(count, 'întrebare', 'întrebări')} din capitole mai vechi.`
}
