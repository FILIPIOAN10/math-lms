import { apiFetch } from './client'

// ---------- „La ce stau prost?": the student's weakest EN chapters, from their own answers (no AI) ----------

/** `lessonChapterId` is the page to open (a section opens its chapter at `lessonSectionId`); `ready` = it has content. */
export interface WeakSpot {
  chapterId: number
  code: string
  title: string
  percent: number
  questions: number
  recentWrong: number
  recentAnswered: number
  sureWrong: number
  lastAnsweredAt: string | null
  lessonChapterId: number
  lessonSectionId: number | null
  ready: boolean
  /** How much the estimated EN grade would rise with this chapter mastered; null when it is not on the paper. */
  gradeGain: number | null
}

export async function getWeakSpots(): Promise<WeakSpot[]> {
  const response = await apiFetch('/quiz/weak-spots')
  return response.json()
}

/** The same list for a parent's child (their home and the child's page). */
export async function getChildWeakSpots(childId: number): Promise<WeakSpot[]> {
  const response = await apiFetch(`/parent/children/${childId}/weak-spots`)
  return response.json()
}

/** The same list for one student, on the teacher's page of that student. */
export async function getStudentWeakSpots(studentId: number): Promise<WeakSpot[]> {
  const response = await apiFetch(`/admin/students/${studentId}/weak-spots`)
  return response.json()
}
