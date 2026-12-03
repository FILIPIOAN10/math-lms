import { type MistakeChapterGroup, type MistakeEntry, type MistakeNotebook, type MistakeSourceName } from '@/lib/api'

/** 6.1 Caiet de greșeli: the words of the notebook, kept apart from the screens so they can be tested. */

/** "A3 Fracții · 4 de lucrat · 2 învățate". */
export function chapterHeading(group: MistakeChapterGroup): string {
  const parts = [group.code ? `${group.code} ${group.title}` : group.title]
  if (group.open > 0) parts.push(`${group.open} de lucrat`)
  if (group.learned > 0) parts.push(`${group.learned} ${group.learned === 1 ? 'învățată' : 'învățate'}`)
  return parts.join(' · ')
}

const SOURCES: Record<MistakeSourceName, string> = { TEST: 'Test', REVIEW: 'Recapitulare', PRACTICE: 'Exersare' }

export function sourceLabel(source: MistakeSourceName): string {
  return SOURCES[source]
}

/** How far the student is from "Învățat": two right answers on different days. */
export function streakLine(entry: MistakeEntry): string {
  if (entry.learned) return 'Învățat ✓'
  if (entry.correctStreak >= 1) return 'Încă o dată corect, altă zi, și e învățată.'
  return 'Rezolv-o corect de 2 ori, în zile diferite.'
}

export function letterOf(position: number): string {
  return String.fromCharCode(65 + position)
}

/** The student's own answer in words; null when there is none to show (the mistake came from a practice). */
export function studentAnswerOf(entry: MistakeEntry): string | null {
  if (entry.type === 'SINGLE_CHOICE') {
    const index = entry.options.findIndex((o) => o.id === entry.selectedOptionId)
    return index < 0 ? null : `Ai ales varianta ${letterOf(index)}: ${entry.options[index].text}`
  }
  if (entry.type === 'NUMERIC') {
    return entry.numericAnswer ? `Ai scris: ${entry.numericAnswer}` : null
  }
  if (entry.photoIds.length === 0 && entry.awardedPoints === null) return null
  const pages = entry.photoIds.length === 1 ? '1 pagină' : `${entry.photoIds.length} pagini`
  const points = entry.awardedPoints === null ? '' : `: ${entry.awardedPoints} p din ${entry.points}`
  return entry.photoIds.length > 0 ? `Rezolvarea ta (${pages})${points}` : `Rezolvarea ta${points}`
}

/** The home card's line: "3 greșeli de lucrat din A3", on the chapter with most still to do; null = nothing open. */
export function homeMistakesLine(notebook: MistakeNotebook): string | null {
  if (notebook.open === 0) return null
  const top = [...notebook.chapters].sort((a, b) => b.open - a.open)[0]
  if (!top || top.open === 0) return null
  const count = top.open === 1 ? '1 greșeală' : `${top.open} greșeli`
  return top.code ? `${count} de lucrat din ${top.code}` : `${count} de lucrat`
}
