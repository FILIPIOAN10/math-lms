import { apiFetch, postJson, putJson } from './client'

// ---- 6.3 Simulare EN ----

export interface StartedSimulation {
  attemptId: number
  quizId: number
  resumed: boolean
}

export interface SimulationSummary {
  attemptId: number
  quizId: number
  status: string
  startedAt: string
  score: number | null
  maxScore: number
  grade: number | null
  selfGraded: boolean
  minutes: number
}

export type SimulationGrading = 'SELF' | 'TEACHER'

export interface SimulationHistory {
  perWeek: number
  leftThisWeek: number
  grading: SimulationGrading
  simulations: SimulationSummary[]
}

export interface SimulationSectionTime {
  section: string
  seconds: number
  recommendedMinutes: number
  points: number
  maxPoints: number
}

export interface SimulationItemTime {
  itemId: number
  number: string
  section: string | null
  seconds: number
  awarded: number | null
  points: number
}

export interface SimulationLostChapter {
  chapterId: number
  code: string
  title: string
  lost: number
}

export interface SimulationReport {
  attemptId: number
  quizId: number
  status: string
  score: number | null
  maxScore: number | null
  grade: number | null
  selfGraded: boolean
  target: number | null
  previous: SimulationSummary[]
  sections: SimulationSectionTime[]
  items: SimulationItemTime[]
  lostChapters: SimulationLostChapter[]
  selfGradingOpen: boolean
}

export interface SelfGradePart {
  partId: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export interface SelfGradeItem {
  itemId: number
  number: string
  statement: string
  points: number
  solution: string | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  parts: SelfGradePart[]
  photoIds: number[]
}

export interface SelfGradeSheet {
  attemptId: number
  items: SelfGradeItem[]
}

export interface SimulationSettings {
  grading: SimulationGrading
  perWeek: number
}

export async function startSimulation(): Promise<StartedSimulation> {
  const response = await postJson('/student/simulations', {})
  return response.json()
}

export async function getSimulationHistory(): Promise<SimulationHistory> {
  const response = await apiFetch('/student/simulations')
  return response.json()
}

export async function getSimulationReport(attemptId: number): Promise<SimulationReport> {
  const response = await apiFetch(`/student/simulations/${attemptId}/report`)
  return response.json()
}

export async function getSelfGradeSheet(attemptId: number): Promise<SelfGradeSheet> {
  const response = await apiFetch(`/student/simulations/${attemptId}/self-grade`)
  return response.json()
}

export async function submitSelfGrade(
  attemptId: number,
  request: { itemPoints: Record<number, number>; partPoints: Record<number, number> },
): Promise<SimulationReport> {
  const response = await postJson(`/student/simulations/${attemptId}/self-grade`, request)
  return response.json()
}

/** Seconds per question since the last call; the server caps them at the real time. */
export async function addAttemptTime(attemptId: number, seconds: Record<number, number>): Promise<void> {
  await putJson(`/quiz/attempts/${attemptId}/time`, seconds)
}

export async function getChildSimulations(childId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/parent/children/${childId}/simulations`)
  return response.json()
}

export async function getStudentSimulations(studentId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/admin/students/${studentId}/simulations`)
  return response.json()
}

export async function getSimulationSettings(classId: number): Promise<SimulationSettings> {
  const response = await apiFetch(`/admin/classes/${classId}/simulation-settings`)
  return response.json()
}

export async function saveSimulationSettings(classId: number, settings: SimulationSettings): Promise<SimulationSettings> {
  const response = await putJson(`/admin/classes/${classId}/simulation-settings`, settings)
  return response.json()
}
