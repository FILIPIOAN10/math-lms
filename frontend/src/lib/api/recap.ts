import { apiFetch, postJson, putJson } from './client'

// --- „Culegere”: the „Teme recapitulative” collection (V82) ---

export type RecapReview = 'DRAFT' | 'APPROVED' | 'REJECTED'

export interface RecapPart {
  label: string
  statement: string
  solution: string | null
  answer: string | null
  /** The number a student types, only when both AI runs reached it; null = none asked. */
  result: string | null
  verified: boolean
}

export interface RecapExercise {
  id: number
  key: string
  tema: number
  number: number
  statement: string
  solution: string | null
  answer: string | null
  result: string | null
  /** AGREE / PARTIAL / PROOF / NEEDS_FIGURE / UNPARSED: what comparing the two AI runs said. */
  aiStatus: string
  verified: boolean
  hasImage: boolean
  figureMissing: boolean
  enChapterId: number | null
  enChapterCode: string | null
  enChapterTitle: string | null
  review: RecapReview
  usedIn: number
  /** How many students had it as „Problema zilei”, barem included. */
  seenBy: number
  parts: RecapPart[]
}

export interface RecapFilters {
  review?: RecapReview | null
  enChapterId?: number | null
  tema?: number | null
  verified?: boolean | null
  q?: string | null
}

export async function listRecapExercises(filters: RecapFilters = {}): Promise<RecapExercise[]> {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') params.set(key, String(value))
  })
  const query = params.toString()
  const response = await apiFetch(`/admin/recap/exercises${query ? `?${query}` : ''}`)
  return response.json()
}

export function recapImageUrl(id: number, version = 0): string {
  return `/api/admin/recap/exercises/${id}/image${version ? `?v=${version}` : ''}`
}

export interface RecapEdit {
  statement: string
  solution: string | null
  answer: string | null
  result: string | null
  parts: { statement: string; solution: string | null; answer: string | null; result: string | null }[]
  /** null = recognised again from the text. */
  enChapterId: number | null
}

export async function updateRecapExercise(id: number, edit: RecapEdit): Promise<RecapExercise> {
  const response = await putJson(`/admin/recap/exercises/${id}`, edit)
  return response.json()
}

export async function reviewRecapExercise(id: number, review: RecapReview): Promise<RecapExercise> {
  const response = await postJson(`/admin/recap/exercises/${id}/review`, { review })
  return response.json()
}

export async function waiveRecapFigure(id: number): Promise<RecapExercise> {
  const response = await postJson(`/admin/recap/exercises/${id}/no-figure`, {})
  return response.json()
}

export async function attachRecapImage(id: number, file: File): Promise<RecapExercise> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/recap/exercises/${id}/image`, { method: 'POST', body: formData })
  return response.json()
}

/** Admin only: the zip made by tutor/scripts/teme_bundle.py; only new exercises are added, and drawings only where none. */
export async function importRecap(file: File): Promise<{ added: number; skipped: number; total: number; figuresAdded: number }> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch('/admin/recap/import', { method: 'POST', body: formData })
  return response.json()
}

/** Deletes exercises from the collection (an admin only); tests already made from them keep their questions. */
export async function deleteRecapExercises(ids: number[]): Promise<void> {
  await postJson('/admin/recap/exercises/delete', { ids })
}

/** A DRAFT test of the chosen approved exercises, in that order. */
export async function createRecapQuiz(input: { title: string; exerciseIds: number[]; schoolClassId: number | null }): Promise<number> {
  const response = await postJson('/admin/recap/quizzes', input)
  return (await response.json()).quizId
}

/** Approved exercises per EN chapter. */
export async function getRecapChapters(): Promise<{ enChapterId: number; code: string; approved: number }[]> {
  const response = await apiFetch('/admin/recap/chapters')
  return response.json()
}

/** Catch-up homework from the collection: a published test of `count` approved exercises, for the chosen students. */
export async function createRecapCatchUp(input: {
  schoolClassId: number
  enChapterId: number
  studentIds: number[]
  count: number
  /** ISO instant. */
  dueAt: string
  title?: string | null
}): Promise<{ quizId: number; assignmentId: number; exerciseCount: number }> {
  const response = await postJson('/admin/recap/catch-up', input)
  return response.json()
}

// --- „Ținta la EN" + „Planul până la EN" ---

/**
 * What kind of plan the student has: no exam date yet, the exam already over, no target picked, too few answers for an
 * estimate (only this week is planned), the last 21 days (mock papers + review), at the target (one chapter a week),
 * below it (the chapters whose gains cover the gap).
 */
export type StudyPlanMode = 'NO_EXAM_DATE' | 'EXAM_OVER' | 'NO_TARGET' | 'NEEDS_ANSWERS' | 'FINAL' | 'MAINTENANCE' | 'CATCH_UP'

export type StudyPlanItemType = 'LESSON' | 'PRACTICE' | 'MINI_TEST' | 'MOCK' | 'REVIEW'

/**
 * One step; the chapter fields are null for a mock paper and the review. `done`: the student did it in the last 7 days
 * (or a later step of the chapter); `available` false: a chapter's practice or mini test with no grile to practise yet.
 */
export interface StudyPlanItem {
  type: StudyPlanItemType
  chapterId: number | null
  code: string | null
  title: string | null
  done: boolean
  available: boolean
}

/** Seven days of the plan (the last ends on the exam day); `finalWeek` = mock papers and review. */
export interface StudyPlanWeek {
  number: number
  start: string
  end: string
  finalWeek: boolean
  items: StudyPlanItem[]
}

/** The estimated grade on one day ("2026-11-28"). */
export interface EnSnapshot {
  day: string
  grade: number
  low: number
  high: number
}

/** A chapter the teacher put into the plan. */
export interface StudyPlanPin {
  chapterId: number
  code: string
  title: string
}

/**
 * The plan page: `grade`/`low`/`high` null = no estimate yet (`answers` of `answersNeeded`); `behind` = more than 0,3
 * under the straight line to the target (`expectedToday` = where that line is today); `history` oldest first.
 */
export interface StudyPlan {
  examDate: string | null
  daysLeft: number | null
  target: number | null
  grade: number | null
  low: number | null
  high: number | null
  answers: number
  answersNeeded: number
  mode: StudyPlanMode
  behind: boolean
  expectedToday: number | null
  weeks: StudyPlanWeek[]
  history: EnSnapshot[]
  pins: StudyPlanPin[]
  practiceQuestions: number
}

/** Next to the estimate card's grade: the target (null = none picked) and the days left (null = no exam date). */
export interface EnGoalSummary {
  target: number | null
  examDate: string | null
  daysLeft: number | null
}

export async function getMyStudyPlan(): Promise<StudyPlan> {
  const response = await apiFetch('/quiz/study-plan')
  return response.json()
}

/** The steps of a chapter a student ticks by doing them. */
export type StudyPlanStep = 'LESSON' | 'PRACTICE' | 'MINI_TEST'

/** The student did a step of a chapter (read the lesson, practised, passed the mini test): the plan ticks it. */
export async function markStudyPlanStep(chapterId: number, step: StudyPlanStep): Promise<void> {
  await apiFetch(`/quiz/study-plan/steps/${chapterId}/${step}`, { method: 'PUT' })
}

/** Picks (or changes) the student's target; the answer is the new plan. */
export async function setMyEnGoal(targetGrade: number): Promise<StudyPlan> {
  const response = await putJson('/quiz/en-goal', { targetGrade })
  return response.json()
}

export async function getMyEnGoal(): Promise<EnGoalSummary> {
  const response = await apiFetch('/quiz/en-goal')
  return response.json()
}

export async function getChildEnGoal(childId: number): Promise<EnGoalSummary> {
  const response = await apiFetch('/parent/children/' + childId + '/en-goal')
  return response.json()
}

export async function getStudentEnGoal(studentId: number): Promise<EnGoalSummary> {
  const response = await apiFetch('/admin/students/' + studentId + '/en-goal')
  return response.json()
}

export async function getChildStudyPlan(childId: number): Promise<StudyPlan> {
  const response = await apiFetch('/parent/children/' + childId + '/study-plan')
  return response.json()
}

export async function getStudentStudyPlan(studentId: number): Promise<StudyPlan> {
  const response = await apiFetch('/admin/students/' + studentId + '/study-plan')
  return response.json()
}

/** The teacher puts a chapter first into the student's plan; the answer is the plan with it. */
export async function pinStudyPlanChapter(studentId: number, chapterId: number): Promise<StudyPlan> {
  const response = await apiFetch(`/admin/students/${studentId}/study-plan/pins/${chapterId}`, { method: 'PUT' })
  return response.json()
}

export async function unpinStudyPlanChapter(studentId: number, chapterId: number): Promise<StudyPlan> {
  const response = await apiFetch(`/admin/students/${studentId}/study-plan/pins/${chapterId}`, { method: 'DELETE' })
  return response.json()
}

/** One student in the teacher's class view: estimate (null = too few answers), target (null = none), „în urmă". */
export interface ClassGoalRow {
  studentId: number
  fullName: string
  grade: number | null
  low: number | null
  high: number | null
  target: number | null
  expectedToday: number | null
  behind: boolean
}

export async function getClassEnGoals(classId: number): Promise<ClassGoalRow[]> {
  const response = await apiFetch(`/admin/classes/${classId}/en-goals`)
  return response.json()
}

/** The school's EN exam date ("2027-06-17"), null until an admin sets it. */
export async function getEnExamDate(): Promise<string | null> {
  const response = await apiFetch('/admin/en-exam-date')
  return ((await response.json()) as { examDate: string | null }).examDate
}

/** Sets (or, with null, takes away) the EN exam date; a day already gone is refused. */
export async function setEnExamDate(examDate: string | null): Promise<string | null> {
  const response = await putJson('/admin/en-exam-date', { examDate })
  return ((await response.json()) as { examDate: string | null }).examDate
}
