import { apiFetch, postJson } from './client'
import type { QuizItemType } from './quizzes'

// ---------------------------------------------------------------- 7.1 live mode (V106)

export type LivePhase = 'LOBBY' | 'QUESTION' | 'REVEAL' | 'ENDED'

export interface LiveQuestion {
  id: number
  type: QuizItemType
  statement: string
  imageKey: string | null
  options: { id: number; letter: string; text: string }[]
}

export interface LiveReveal {
  itemId: number
  answered: number
  correct: number
  correctOptionId: number | null
  correctValue: string | null
  options: { optionId: number; letter: string; text: string; count: number; correct: boolean }[]
  wrongValues: { value: string; count: number }[]
}

export interface LiveTeacherState {
  sessionId: number
  code: string | null
  className: string
  quizTitle: string
  phase: LivePhase
  index: number
  total: number
  question: LiveQuestion | null
  deadline: number | null
  timerSeconds: number | null
  joined: string[]
  answered: number
  reveal: LiveReveal | null
  /** With the results up: when the next question comes by itself (epoch ms); none after the last one. */
  nextAt?: number | null
  /** Who pressed „Nu am înțeles” at this question. */
  helpNames: string[]
}

/** A student's phone: fields not yet known (the answer before the reveal) are left out. */
export interface LiveStudentState {
  sessionId: number
  quizTitle: string
  phase: LivePhase
  index: number
  total: number
  question?: LiveQuestion
  deadline?: number
  myAnswer?: { optionId?: number; value?: string; correct?: boolean }
  correctOptionId?: number
  correctValue?: string
  /** With the results up: when the next question comes by itself (epoch ms). */
  nextAt?: number
  /** „Nu am înțeles” is pressed for this question. */
  needsHelp: boolean
}

export interface LiveReport {
  sessionId: number
  quizTitle: string
  classId: number
  className: string
  /** „Bilet de ieșire”: the report groups the students into who understood and who needs it again. */
  exitTicket: boolean
  total: number
  questions: { itemId: number; statement: string; answered: number; correct: number }[]
  students: { studentId: number; name: string; answered: number; correct: number }[]
}

/** A session the teacher started and nobody ended yet. */
export interface RunningLive {
  sessionId: number
  quizTitle: string
  classId: number
  className: string
  startedAt: string
}

export async function listRunningLive(): Promise<RunningLive[]> {
  const response = await apiFetch('/admin/live')
  return response.json()
}

export async function startLive(input: { quizId: number; classId: number; timerSeconds: number | null }): Promise<{ sessionId: number; code: string }> {
  const response = await postJson('/admin/live', input)
  return response.json()
}

/** Three questions on the chapter the class has just had, picked by the server and started at once. */
export async function startExitTicket(input: { classId: number; enChapterId: number; timerSeconds: number | null }): Promise<{ sessionId: number; code: string }> {
  const response = await postJson('/admin/live/exit-ticket', input)
  return response.json()
}

export async function getLiveTeacherState(id: number): Promise<LiveTeacherState> {
  const response = await apiFetch(`/admin/live/${id}/state`)
  return response.json()
}

/** "next" | "reveal" | "reopen": the projector's buttons. */
export async function liveAction(id: number, action: 'next' | 'reveal' | 'reopen'): Promise<LiveTeacherState> {
  const response = await postJson(`/admin/live/${id}/${action}`, {})
  return response.json()
}

export async function endLive(id: number): Promise<LiveReport> {
  const response = await postJson(`/admin/live/${id}/end`, {})
  return response.json()
}

export async function getLiveReport(id: number): Promise<LiveReport> {
  const response = await apiFetch(`/admin/live/${id}/report`)
  return response.json()
}

export async function joinLive(code: string): Promise<{ sessionId: number }> {
  const response = await postJson('/live/join', { code })
  return response.json()
}

export async function getLiveStudentState(id: number): Promise<LiveStudentState> {
  const response = await apiFetch(`/live/${id}/state`)
  return response.json()
}

export async function answerLive(id: number, answer: { itemId: number; optionId?: number; value?: string }): Promise<{ accepted: boolean }> {
  const response = await postJson(`/live/${id}/answer`, answer)
  return response.json()
}

/** „Nu am înțeles” at the question on screen, or taken back. */
export async function askLiveHelp(id: number, on: boolean): Promise<void> {
  await postJson(`/live/${id}/help`, { on })
}

/** The event stream (SSE) of a session: the projector's or a phone's. */
export function liveEventsUrl(id: number, teacher: boolean): string {
  return teacher ? `/api/admin/live/${id}/events` : `/api/live/${id}/events`
}
