import { apiFetch, postJson, putJson } from './client'
import type { QuizItemType } from './quizzes'

// ---------- „Corectează-ți greșelile" ----------

/** A question still to correct; nothing in it says which option is right. */
export interface CorrectionItem {
  itemId: number
  type: QuizItemType
  section: string | null
  statement: string
  image: string | null
  /** What the right answer earns now: half of the points lost, rounded down. */
  worth: number
  /** In the order of the student's own paper. */
  options: { id: number; text: string }[]
  selectedOptionId: number | null
  numericAnswer: string | null
}

export interface CorrectionResult {
  correct: boolean
  points: number
  correctOptionId: number | null
  correctNumber: string | null
  solution: string | null
  videoId: string | null
  /** How many questions of the paper still wait for their one try. */
  left: number
}

export async function getCorrections(attemptId: number): Promise<CorrectionItem[]> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/corrections`)
  return ((await response.json()) as { items: CorrectionItem[] }).items
}

/** The one try: the option of a grilă, or the number. */
export async function sendCorrection(
  attemptId: number, itemId: number, answer: { optionId?: number; value?: string },
): Promise<CorrectionResult> {
  const response = await postJson(`/quiz/attempts/${attemptId}/corrections/${itemId}`, answer)
  return response.json()
}

/** Whether a test's students may correct their wrong answers for half of the points; never while it is open for practice. */
export interface CorrectionsSetting {
  enabled: boolean
  practiceAllowed: boolean
}

export async function getCorrectionsSwitch(quizId: number): Promise<CorrectionsSetting> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/corrections`)
  return response.json()
}

export async function setCorrectionsSwitch(quizId: number, enabled: boolean): Promise<CorrectionsSetting> {
  const response = await putJson(`/admin/quizzes/${quizId}/corrections`, { enabled })
  return response.json()
}
