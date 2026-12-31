import { apiFetch, postJson } from './client'
import type { EnChapterLink } from './enChapters'

// ---------- Daily review / spaced repetition (E4) ----------

export interface ReviewQuestion {
  itemId: number
  quizTitle: string
  statement: string
  /** Without which one is right: that comes back with the result. */
  options: { id: number; position: number; text: string }[]
  /** Leitner box 1–5. */
  box: number
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** The teacher's hints, in order (revealed one at a time before the answer). */
  hints?: string[]
}

export interface ReviewToday {
  limit: number
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  /** Questions in the last box. */
  mastered: number
  questions: ReviewQuestion[]
  /** Of the answers tapped "Știu sigur", how many were right; absent from an older server. */
  calibration?: { sure: number; sureCorrect: number } | null
}

/** How sure the student says they are of a review answer; never graded. */
export type Confidence = 'GUESS' | 'THINK' | 'SURE'

/** A class chapter, with what a link to its exercises needs. */
export interface ChapterLink {
  id: number
  title: string
  bookId: number
  classId: number
}

export interface ReviewResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  /** The teacher's words about the wrong option chosen; null/absent = none. */
  mistake?: string | null
  /** The lesson to revise; only after a wrong answer. */
  enChapter?: EnChapterLink | null
  boxBefore: number
  boxAfter: number
  /** A calendar day, "2026-10-14". */
  nextDueOn: string
}

export interface ReviewStatus {
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  mastered: number
  lastReviewOn: string | null
}

export interface StudentReviewStatus extends ReviewStatus {
  studentId: number
  fullName: string
}

export async function getReviewToday(): Promise<ReviewToday> {
  const response = await apiFetch('/quiz/review/today')
  return response.json()
}

/** A question not due today (another tab, a new day) answers 409 with the reason. */
export async function answerReview(
  itemId: number,
  optionId: number,
  confidence: Confidence | null = null,
): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/items/${itemId}/answer`, { optionId, confidence })
  return response.json()
}

/**
 * "Încă 5" once today's review is done: up to five more of the student's questions, the weakest first, skipping
 * {@code seen}. Empty = none left (or today's queue is not done yet).
 */
export async function getReviewExtra(seen: number[]): Promise<ReviewQuestion[]> {
  const query = seen.length > 0 ? `?${seen.map((id) => `seen=${id}`).join('&')}` : ''
  const response = await apiFetch(`/quiz/review/extra${query}`)
  return response.json()
}

/** Checks an "Încă 5" answer: nothing is stored, the box and the next date stay as they were. */
export async function answerReviewExtra(itemId: number, optionId: number): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/extra/items/${itemId}/answer`, { optionId })
  return response.json()
}

/** Practising one EN chapter: up to five grile linked to it, the ones answered wrong last time first. */
export interface ChapterPractice {
  chapterId: number
  code: string
  title: string
  /** How many grile the chapter has for this student in all; 0 = nothing to practise yet. */
  available: number
  questions: ReviewQuestion[]
}

/** One checked answer; nothing is stored, so no box moves. */
export interface ChapterPracticeResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  mistake?: string | null
}

/** One round of a chapter's practice; `round` (0 = the first of a visit) goes on to the next five grile. */
export async function getChapterPractice(chapterId: number, round = 0): Promise<ChapterPractice> {
  const response = await apiFetch(`/quiz/en-chapters/${chapterId}/practice${round > 0 ? `?round=${round}` : ''}`)
  return response.json()
}

export async function answerChapterPractice(chapterId: number, itemId: number, optionId: number): Promise<ChapterPracticeResult> {
  const response = await postJson(`/quiz/en-chapters/${chapterId}/practice/items/${itemId}/answer`, { optionId })
  return response.json()
}

export async function getChildReview(childId: number): Promise<ReviewStatus> {
  const response = await apiFetch(`/parent/children/${childId}/review`)
  return response.json()
}

export async function getClassReview(classId: number): Promise<StudentReviewStatus[]> {
  const response = await apiFetch(`/admin/classes/${classId}/review`)
  return response.json()
}
