// Greșeli tipice (V118): the shared catalogue of typical mistakes, its tags on wrong options, and what they tell.
import { apiFetch, del, postJson, putJson } from './client'

/** The EN chapter where a mistake is learned. */
export interface MisconceptionChapter {
  id: number
  code: string
  title: string
}

export interface Misconception {
  id: number
  name: string
  explanation: string | null
  chapter: MisconceptionChapter | null
  /** Wrong options tagged with it. */
  options: number
  /** The signed-in teacher added it (or is an admin): may change or delete it. */
  editable: boolean
}

export interface MisconceptionInput {
  name: string
  explanation?: string | null
  enChapterId?: number | null
}

/** An explanation already written on untagged wrong options, with how many say it and one question it comes from. */
export interface UntaggedExplanation {
  text: string
  options: number
  example: string
}

export interface OptionTag {
  optionId: number
  misconceptionId: number
}

/** A typical mistake of one student. `rightSince`: a question with the same trap was answered right after. */
export interface StudentMisconception {
  id: number
  name: string
  explanation: string | null
  chapter: MisconceptionChapter | null
  times: number
  tests: number
  /** Of `times`, how many with „Știu sigur”. */
  sure: number
  /** ISO instant. */
  lastAt: string
  rightSince: boolean
}

export interface ClassMisconceptionStudent {
  studentId: number
  fullName: string
  times: number
  sure: number
  rightSince: boolean
}

export interface ClassMisconception {
  id: number
  name: string
  chapter: MisconceptionChapter | null
  students: number
  times: number
  sure: number
  /** Questions with this mistake the teacher has for a catch-up homework. */
  questions: number
  hits: ClassMisconceptionStudent[]
}

export interface ClassMisconceptions {
  classSize: number
  misconceptions: ClassMisconception[]
}

export async function listMisconceptions(): Promise<Misconception[]> {
  return (await apiFetch('/admin/misconceptions')).json()
}

export async function createMisconception(input: MisconceptionInput): Promise<Misconception> {
  return (await postJson('/admin/misconceptions', input)).json()
}

export async function updateMisconception(id: number, input: MisconceptionInput): Promise<Misconception> {
  return (await putJson(`/admin/misconceptions/${id}`, input)).json()
}

/** Its options lose the tag; their explanations stay. */
export async function deleteMisconception(id: number): Promise<void> {
  await del(`/admin/misconceptions/${id}`)
}

export async function listUntaggedExplanations(): Promise<UntaggedExplanation[]> {
  return (await apiFetch('/admin/misconceptions/untagged')).json()
}

/** Tags every untagged wrong option of the teacher's tests whose explanation reads `text`; how many were tagged. */
export async function tagExplanation(id: number, text: string): Promise<number> {
  return ((await (await postJson(`/admin/misconceptions/${id}/tag-explanation`, { text })).json()) as { tagged: number }).tagged
}

/** Tags one wrong option; `null` untags it. Allowed on a test already taken. */
export async function tagOption(optionId: number, misconceptionId: number | null): Promise<void> {
  await putJson(`/admin/quiz-options/${optionId}/misconception`, { misconceptionId })
}

export async function getQuizMisconceptionTags(quizId: number): Promise<OptionTag[]> {
  return (await apiFetch(`/admin/quizzes/${quizId}/misconception-tags`)).json()
}

export async function getClassMisconceptions(classId: number): Promise<ClassMisconceptions> {
  return (await apiFetch(`/admin/classes/${classId}/misconceptions`)).json()
}

/** A catch-up homework of `count` questions with the mistake, published and given to the chosen students. */
export async function createMisconceptionCatchUp(id: number, input: {
  schoolClassId: number
  studentIds: number[]
  count: number
  /** ISO instant. */
  dueAt: string
  title?: string | null
}): Promise<{ quizId: number; assignmentId: number; questionCount: number }> {
  return (await postJson(`/admin/misconceptions/${id}/catch-up`, input)).json()
}

export async function getMyMisconceptions(): Promise<StudentMisconception[]> {
  return (await apiFetch('/student/misconceptions')).json()
}

export async function getChildMisconceptions(childId: number): Promise<StudentMisconception[]> {
  return (await apiFetch(`/parent/children/${childId}/misconceptions`)).json()
}

export async function getStudentMisconceptions(studentId: number): Promise<StudentMisconception[]> {
  return (await apiFetch(`/admin/students/${studentId}/misconceptions`)).json()
}
