import type { OptionStat, PartStat, QuizItemStat } from '@/lib/api'
import { formatPoints } from '@/lib/grades'

/** Matches QuizOption.MAX_MISTAKE on the server. */
export const MAX_MISTAKE = 500

/** How many lines each list at the top has: what is worth going over in class, not every slip. */
const SHOWN = 3
/** One student is a slip; at least two, and a fifth of the class, is a pattern. */
const MIN_STUDENTS = 2
const MIN_SHARE = 0.2
/** Under this share of the points there is something to work on: the bar of „Pe elevi” (StudentFocus.WEAK_BELOW). */
const WEAK_SHARE = 0.7

export interface CommonMistake {
  label: string
  option: OptionStat
}

/**
 * The wrong options most students chose, most chosen first. The option the strongest students agree on is left out:
 * it is probably the right answer, and listing it would ask the teacher to explain why it is wrong.
 */
export function commonMistakes(numbered: { item: QuizItemStat; label: string }[], graded: number): CommonMistake[] {
  return numbered
    .flatMap(({ item, label }) => item.options
      .filter((o) => !o.correct && o.letter !== item.suspect?.letter)
      .map((option) => ({ label, option })))
    .filter(({ option }) => option.chosen >= MIN_STUDENTS && option.chosen >= graded * MIN_SHARE)
    .sort((a, b) => b.option.chosen - a.option.chosen)
    .slice(0, SHOWN)
}

export interface LostPoints {
  itemId: number
  label: string
  part: PartStat
}

/** The requirements (and the problems without any) where the class earned the least of the points, the weakest first. */
export function lostPoints(numbered: { item: QuizItemStat; label: string }[], graded: number): LostPoints[] {
  if (graded < MIN_STUDENTS) return []
  return numbered
    .flatMap(({ item, label }) => item.parts.map((part) => ({ itemId: item.itemId, label, part })))
    .filter(({ part }) => part.averagePoints < part.points * WEAK_SHARE)
    .sort((a, b) => a.part.averagePoints / a.part.points - b.part.averagePoints / b.part.points)
    .slice(0, SHOWN)
}

/**
 * Where the class earned the smallest share of the points: a question, or one requirement of a problem (`partId`). Null
 * with fewer than two to compare, or when nobody lost a point.
 */
export function hardest(items: QuizItemStat[]): { itemId: number; partId: number | null } | null {
  const shares = items.flatMap((item) => [
    ...(item.correctRate === null ? [] : [{ itemId: item.itemId, partId: null, share: item.correctRate }]),
    ...item.parts.filter((p) => p.points > 0)
      .map((p) => ({ itemId: item.itemId, partId: p.partId, share: p.averagePoints / p.points })),
  ])
  if (shares.length < 2) return null
  const lowest = shares.reduce((a, b) => (b.share < a.share ? b : a))
  return lowest.share < 1 ? lowest : null
}

/** "în medie 1,8 / 2 p" */
export const averageText = (part: PartStat): string => `în medie ${formatPoints(part.averagePoints)} / ${part.points} p`

/** "9 din 12 cu punctaj maxim · 1 cu 0 puncte" */
export function pointsText(part: PartStat, graded: number): string {
  const full = `${part.full} din ${graded} cu punctaj maxim`
  return part.none === 0 ? full : `${full} · ${part.none} cu 0 puncte`
}
