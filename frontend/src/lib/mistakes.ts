import { type ChapterLink, type ItemResultDto } from '@/lib/api'
import { numberItems } from '@/lib/sections'

/** S4: what a graded test says the student should go back to. */
export interface Mistakes {
  /** The questions not fully right, in order: "2", "I.3"… as numbered on screen. */
  labels: string[]
  itemIds: number[]
  /** Grile answered wrong: these (and only these) enter the daily review - an unanswered one has no answer to replay. */
  wrongChoices: number
}

/** An automatically marked question not answered right (wrong or empty), or a graded open one without all its points. */
export function missed(item: ItemResultDto): boolean {
  if (item.type !== 'OPEN') return item.correct !== true
  return item.awardedPoints !== null && item.awardedPoints < item.points
}

export function mistakesOf(items: ItemResultDto[]): Mistakes {
  const numbered = numberItems(items).filter((n) => missed(n.item))
  return {
    labels: numbered.map((n) => n.label),
    itemIds: numbered.map((n) => n.item.itemId),
    wrongChoices: items.filter((i) => i.type === 'SINGLE_CHOICE' && i.correct === false).length,
  }
}

/** The exercises of a chapter, opened straight from a result. */
export function chapterExercisesHref({ id, bookId, classId }: ChapterLink): string {
  return `/content?class=${classId}&book=${bookId}&chapter=${id}`
}

/** A practice of the quiz showing only these questions (the practice page reads `only`). */
export function practiceMistakesHref(quizId: number, itemIds: number[]): string {
  return `/quizzes/${quizId}/take?mode=practice&only=${itemIds.join(',')}`
}

/** The `only` filter of a practice: the item ids to show, or null for the whole quiz. */
export function parseOnly(value: string | null): Set<number> | null {
  if (!value) return null
  const ids = value.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)
  return ids.length > 0 ? new Set(ids) : null
}

/** How one question of a result went: full marks, some, none, left empty, or still with the teacher (an open answer not graded). */
export type ItemVerdict = 'right' | 'partial' | 'wrong' | 'unanswered' | 'pending'

/**
 * A grilă or a number left empty. Never said of an open question: one without a photo may have been solved on paper
 * (a simulation the student grades themselves, a sheet the teacher marked).
 */
export function unanswered(item: ItemResultDto): boolean {
  return item.type !== 'OPEN' && item.correct !== true && !item.selectedOptionText
}

export function itemVerdict(item: ItemResultDto): ItemVerdict {
  if (unanswered(item)) return 'unanswered'
  if (item.type !== 'OPEN') return item.correct === true ? 'right' : 'wrong'
  if (item.awardedPoints === null) return 'pending'
  if (item.awardedPoints >= item.points) return 'right'
  return item.awardedPoints > 0 ? 'partial' : 'wrong'
}

/** The verdict in words, next to its colour: "Corect", "Parțial", "Greșit", "Fără răspuns", "În corectare". */
export const VERDICT_LABELS: Record<ItemVerdict, string> = {
  right: 'Corect',
  partial: 'Parțial',
  wrong: 'Greșit',
  unanswered: 'Fără răspuns',
  pending: 'În corectare',
}
