import { apiFetch, postJson } from './client'
import type { EnChapterLink } from './enChapters'
import type { SelfGrade } from './mistakes'

// ---------- „Problema zilei”: the last step of the daily review ----------

/** One requirement: a), b)... */
export interface DailyProblemPart {
  label: string
  /** null = the source has no points (the „Teme recapitulative” collection). */
  points: number | null
  statement: string
  solution: string | null
}

export interface DailyProblem {
  id: number
  /** The question it is, for its picture; null = an exercise of the collection. */
  itemId: number | null
  /** They had it before and did not finish it. */
  again: boolean
  chapter: EnChapterLink | null
  statement: string
  /** The picture's version token; null = none. */
  image: string | null
  /** null = no points of its own: those of its requirements, or none. */
  points: number | null
  /** The barem of the whole problem, or what its requirements share. */
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  parts: DailyProblemPart[]
  hints: string[]
}

export interface DailyProblemToday {
  doneToday: boolean
  /** null = none now: today's is done, or there is none to give. */
  problem: DailyProblem | null
}

export async function getDailyProblem(): Promise<DailyProblemToday> {
  const response = await apiFetch('/quiz/daily-problem')
  return response.json()
}

/** How it went, in the student's own words; it enters no grade. */
export async function finishDailyProblem(id: number, result: SelfGrade): Promise<void> {
  await postJson(`/quiz/daily-problem/${id}/result`, { result })
}

/** The drawing of an exercise of the collection; a question of a test has questionImageUrl(). */
export function dailyProblemImageUrl(id: number, version: string): string {
  return `/api/quiz/daily-problem/${id}/image?v=${encodeURIComponent(version)}`
}
