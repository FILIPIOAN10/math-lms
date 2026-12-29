import { apiFetch, postJson, putJson, type Role } from './client'

// ---------------------------------------------------------------- 7.5 schools, co-teachers, sharing, principal

export type ClassPermission = 'FULL' | 'GRADE'

export interface School { id: number; name: string; city: string | null; teachers: number; principals: number; classes: number }
export interface SchoolMember { id: number; name: string; email: string; role: Role }
export interface ClassTeacher { teacherId: number; name: string; email: string; permission: ClassPermission; owner: boolean }
export interface SchoolQuiz { id: number; title: string; description: string | null; author: string; questions: number }
export interface PrincipalClass {
  id: number
  name: string
  students: number
  teachers: string[]
  average: number | null
  /** graded papers from too few students to show an average (it would be somebody's grade) */
  averageHidden: boolean
  activeLast7Days: number
  papersLast30Days: number
  simulations: number
}
export interface PrincipalClassDetail {
  id: number
  name: string
  students: number
  teachers: string[]
  average: number | null
  averageHidden: boolean
  activeLast7Days: number
  simulations: number
  tests: { quizId: number; title: string; papers: number; average: number | null; averageHidden: boolean }[]
}

export async function listSchools(): Promise<School[]> {
  const response = await apiFetch('/admin/schools')
  return response.json()
}

export async function createSchool(input: { name: string; city: string }): Promise<School> {
  const response = await postJson('/admin/schools', input)
  return response.json()
}

export async function listSchoolMembers(schoolId: number): Promise<SchoolMember[]> {
  const response = await apiFetch(`/admin/schools/${schoolId}/members`)
  return response.json()
}

export async function setSchoolMember(schoolId: number, input: { email: string; role: 'TEACHER' | 'PRINCIPAL' }): Promise<void> {
  await putJson(`/admin/schools/${schoolId}/members`, input)
}

export async function removeSchoolMember(schoolId: number, userId: number): Promise<void> {
  await apiFetch(`/admin/schools/${schoolId}/members/${userId}`, { method: 'DELETE' })
}

export async function listClassTeachers(classId: number): Promise<ClassTeacher[]> {
  const response = await apiFetch(`/admin/classes/${classId}/teachers`)
  return response.json()
}

export async function addClassTeacher(classId: number, input: { email: string; permission: ClassPermission }): Promise<ClassTeacher> {
  const response = await postJson(`/admin/classes/${classId}/teachers`, input)
  return response.json()
}

export async function removeClassTeacher(classId: number, teacherId: number): Promise<void> {
  await apiFetch(`/admin/classes/${classId}/teachers/${teacherId}`, { method: 'DELETE' })
}

export async function setQuizSharing(quizId: number, shared: boolean): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/sharing`, { shared })
}

export async function listSchoolQuizzes(): Promise<SchoolQuiz[]> {
  const response = await apiFetch('/admin/quizzes/school')
  return response.json()
}

export async function listSharedQuizIds(): Promise<number[]> {
  const response = await apiFetch('/admin/quizzes/shared-ids')
  return response.json()
}

export async function listPrincipalClasses(): Promise<PrincipalClass[]> {
  const response = await apiFetch('/principal/classes')
  return response.json()
}

export async function getPrincipalClass(classId: number): Promise<PrincipalClassDetail> {
  const response = await apiFetch(`/principal/classes/${classId}`)
  return response.json()
}
