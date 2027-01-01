import { apiFetch, postJson, putJson } from './client'
import type { QuizItemType } from './quizzes'

// ---------------------------------------------------------------- 6.1 Caiet de greșeli

export interface MistakeOption {
  id: number
  position: number
  text: string
  /** null while the test's key is still hidden (no grade yet, or a new attempt is open). */
  correct: boolean | null
}

export interface MistakePart {
  id: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export type MistakeSourceName = 'TEST' | 'REVIEW' | 'PRACTICE'

export interface MistakeEntry {
  id: number
  itemId: number
  source: MistakeSourceName
  quizTitle: string
  type: QuizItemType
  statement: string
  image: string | null
  points: number
  options: MistakeOption[]
  selectedOptionId: number | null
  numericAnswer: string | null
  attemptId: number | null
  photoIds: number[]
  awardedPoints: number | null
  keyHidden: boolean
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  correctNumeric: string | null
  parts: MistakePart[]
  teacherComment: string | null
  mistakeNote: string | null
  studentNote: string | null
  chapter: ChapterLinkEn | null
  learned: boolean
  correctStreak: number
  firstWrongAt: string
  lastWrongAt: string
}

/** The EN chapter a mistake belongs to (same shape as the result page's lesson link). */
export interface ChapterLinkEn {
  id: number
  code: string
  title: string
  ready: boolean
  revisionTopic: string | null
}

export interface MistakeChapterGroup {
  chapterId: number | null
  code: string | null
  title: string
  open: number
  learned: number
  entries: MistakeEntry[]
}

export interface MistakeNotebook {
  open: number
  learned: number
  chapters: MistakeChapterGroup[]
}

export type MistakeStatus = 'open' | 'learned' | 'all'

export interface MistakeSummary {
  open: number
  learned: number
  chapters: { code: string | null; title: string; open: number; learned: number }[]
}

export interface MistakeRetry {
  id: number
  itemId: number
  type: QuizItemType
  statement: string
  image: string | null
  options: MistakeOption[]
  /** The barem, for a problem only: the student grades themself against it. */
  solution: string | null
  parts: MistakePart[]
}

export type SelfGrade = 'CORRECT' | 'PARTIAL' | 'WRONG'

export interface MistakeRetryResult {
  correct: boolean
  correctOptionId: number | null
  correctNumeric: string | null
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  learned: boolean
  correctStreak: number
}

export async function getMistakeNotebook(status: MistakeStatus = 'open', chapter?: string): Promise<MistakeNotebook> {
  const params = new URLSearchParams({ status })
  if (chapter) params.set('chapter', chapter)
  const response = await apiFetch(`/student/mistakes?${params}`)
  return response.json()
}

export async function retryMistake(id: number): Promise<MistakeRetry> {
  const response = await postJson(`/student/mistakes/${id}/retry`, {})
  return response.json()
}

export async function answerMistake(
  id: number,
  answer: { optionId?: number; numeric?: string; selfGrade?: SelfGrade },
): Promise<MistakeRetryResult> {
  const response = await postJson(`/student/mistakes/${id}/answer`, answer)
  return response.json()
}

export async function saveMistakeNote(id: number, note: string): Promise<void> {
  await putJson(`/student/mistakes/${id}/note`, { note })
}

export async function getChildMistakeSummary(childId: number): Promise<MistakeSummary> {
  const response = await apiFetch(`/parent/children/${childId}/mistakes/summary`)
  return response.json()
}

export async function getStudentMistakes(studentId: number): Promise<MistakeNotebook> {
  const response = await apiFetch(`/admin/students/${studentId}/mistakes`)
  return response.json()
}
