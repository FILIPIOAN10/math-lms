import { apiFetch } from './client'

export type GradebookFormat = 'xlsx' | 'pdf' | 'csv'

/**
 * The class gradebook on the screen: `students[i].grades[j]` is the grade at `tests[j]`, null = none; `corrected[j]` the
 * same with what the student's corrections earned (null = nothing earned), never part of the average.
 */
export interface ClassGradebook {
  className: string
  tests: { quizId: number; title: string }[]
  students: { studentId: number; fullName: string; grades: (number | null)[]; average: number | null; corrected?: (number | null)[] }[]
}

export async function getClassGradebook(classId: number): Promise<ClassGradebook> {
  const response = await apiFetch(`/admin/classes/${classId}/grades`)
  return response.json()
}

/**
 * The class gradebook as a file (students down, graded tests across; Excel and PDF add each test's date and the
 * averages), as bytes: fetched through apiFetch so an expired session is renewed first, then handed to the browser's
 * download by saveBlob(). `from`/`to` (YYYY-MM-DD, both included) keep only the papers handed in on those days.
 */
export async function downloadClassGrades(
  classId: number,
  format: GradebookFormat = 'csv',
  period: { from?: string; to?: string } = {},
): Promise<Blob> {
  const query = new URLSearchParams()
  if (period.from) query.set('from', period.from)
  if (period.to) query.set('to', period.to)
  const qs = query.toString()
  const response = await apiFetch(`/admin/classes/${classId}/grades.${format}${qs ? `?${qs}` : ''}`)
  return response.blob()
}
