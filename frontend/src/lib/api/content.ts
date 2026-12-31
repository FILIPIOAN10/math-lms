import { ApiError, apiFetch, del, postJson, putJson } from './client'

// --- Content hierarchy (Faza 2) ---

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'

export interface SchoolClass {
  id: number
  name: string
  description: string | null
  /** Who owns the class (a TEACHER sees only theirs); null = only admins see it. */
  teacherId: number | null
  /** When it went in the archive; null = a class of this school year. */
  archivedAt?: string | null
  /** „Clasă de probă”: its students and papers are made up; absent = a real class. */
  demo?: boolean
}

export interface Book {
  id: number
  schoolClassId: number
  title: string
  description: string | null
}

export interface Chapter {
  id: number
  bookId: number
  title: string
  description: string | null
}

export interface Exercise {
  id: number
  chapterId: number
  statement: string
  solution: string | null
  difficulty: Difficulty | null
  version: number
}

export async function listClasses(): Promise<SchoolClass[]> {
  const response = await apiFetch('/classes')
  return response.json()
}

/** The classes the logged-in STUDENT is enrolled in (everyone else uses listClasses). */
export async function listMyClasses(): Promise<SchoolClass[]> {
  const response = await apiFetch('/me/classes')
  return response.json()
}

export async function listBooks(classId: number): Promise<Book[]> {
  const response = await apiFetch(`/classes/${classId}/books`)
  return response.json()
}

export async function listChapters(bookId: number): Promise<Chapter[]> {
  const response = await apiFetch(`/books/${bookId}/chapters`)
  return response.json()
}

export async function listExercises(chapterId: number): Promise<Exercise[]> {
  const response = await apiFetch(`/chapters/${chapterId}/exercises`)
  return response.json()
}

// --- Content admin writes (Faza 2.5) ---

export async function createClass(name: string, description: string | null): Promise<SchoolClass> {
  const response = await postJson('/admin/classes', { name, description })
  return response.json()
}

export async function updateClass(id: number, name: string, description: string | null): Promise<SchoolClass> {
  const response = await putJson(`/admin/classes/${id}`, { name, description })
  return response.json()
}

/**
 * The numbers on a class card; `average` is the mean 1–10 grade of its graded tests, null until one is graded.
 * `managed`: false for a co-teacher who only grades there (lib/school managesClass).
 */
export interface ClassSummary {
  classId: number
  students: number
  quizzes: number
  average: number | null
  managed: boolean
}

/** Staff: students, tests and mean grade of every class they see. */
export async function listClassSummaries(): Promise<ClassSummary[]> {
  const response = await apiFetch('/admin/classes/summary')
  return response.json()
}

/** ADMIN only: gives the class (with its students, homework and links) to another teacher. */
export async function assignClassTeacher(id: number, teacherId: number): Promise<SchoolClass> {
  const response = await putJson(`/admin/classes/${id}/teacher`, { teacherId })
  return response.json()
}

/** {@code withContents}: also its books (chapters, exercises) and its own tests with their grades (asked twice first). */
/** {@code stopOpenAttempts}: the teacher agreed that tests students are writing right now go with the class. */
/** „Încearcă cu o clasă de probă”: a class with made-up students, a test and their papers. */
export async function createDemoClass(): Promise<SchoolClass> {
  const response = await postJson('/admin/demo-class', {})
  return response.json()
}

/** The signed-in teacher's demo class, with everything in it. */
export async function deleteDemoClass(): Promise<void> {
  await del('/admin/demo-class')
}

export async function deleteClass(id: number, withContents = false, stopOpenAttempts = false): Promise<void> {
  const query = withContents ? `?withContents=true${stopOpenAttempts ? '&stopOpenAttempts=true' : ''}` : ''
  await del(`/admin/classes/${id}${query}`)
}

/** On a refused delete of a class that has books or tests of its own: how many of each would go; else null. */
export function classContents(error: unknown): { books: number; quizzes: number } | null {
  if (!(error instanceof ApiError) || !error.headers?.has('X-Class-Books')) return null
  return { books: Number(error.headers.get('X-Class-Books')), quizzes: Number(error.headers.get('X-Class-Quizzes') ?? 0) }
}

// --- The archive and the new school year ---

/** Staff: the classes in the archive, the last one put away first. Their teachers read the grades, nobody changes them. */
export async function listArchivedClasses(): Promise<SchoolClass[]> {
  const response = await apiFetch('/admin/classes/archived')
  return response.json()
}

/** Out of its students' sight, with its grades kept; the school year is added to its name, so another class can take it. */
export async function archiveClass(id: number): Promise<SchoolClass> {
  const response = await postJson(`/admin/classes/${id}/archive`, {})
  return response.json()
}

/** Out of the archive, as it was; with its old name, unless another class has it by now. */
export async function restoreClass(id: number): Promise<SchoolClass> {
  const response = await postJson(`/admin/classes/${id}/restore`, {})
  return response.json()
}

/** A class that ends with the school year; `nextName` = the new class its students go to, null = none (they finished). */
export interface ClassMove {
  classId: number
  nextName: string | null
}

/** „An școlar nou”, all or nothing: every class named here goes in the archive. Answers the new classes. */
export async function startSchoolYear(classes: ClassMove[]): Promise<SchoolClass[]> {
  const response = await postJson('/admin/classes/school-year', { classes })
  return response.json()
}

export async function createBook(classId: number, title: string, description: string | null): Promise<Book> {
  const response = await postJson(`/admin/classes/${classId}/books`, { title, description })
  return response.json()
}

export async function updateBook(id: number, title: string, description: string | null): Promise<Book> {
  const response = await putJson(`/admin/books/${id}`, { title, description })
  return response.json()
}

export async function deleteBook(id: number): Promise<void> {
  await del(`/admin/books/${id}`)
}

export async function createChapter(bookId: number, title: string, description: string | null): Promise<Chapter> {
  const response = await postJson(`/admin/books/${bookId}/chapters`, { title, description })
  return response.json()
}

export async function updateChapter(id: number, title: string, description: string | null): Promise<Chapter> {
  const response = await putJson(`/admin/chapters/${id}`, { title, description })
  return response.json()
}

export async function deleteChapter(id: number): Promise<void> {
  await del(`/admin/chapters/${id}`)
}

/** One place up or down in its book: the lists follow the textbook, not the alphabet (V51). */
export async function moveChapter(id: number, up: boolean): Promise<void> {
  await postJson(`/admin/chapters/${id}/move?up=${up}`, {})
}

export interface ExerciseInput {
  statement: string
  solution: string | null
  difficulty: Difficulty | null
}

export async function createExercise(chapterId: number, input: ExerciseInput): Promise<Exercise> {
  const response = await postJson(`/admin/chapters/${chapterId}/exercises`, input)
  return response.json()
}

export async function updateExercise(
  id: number,
  input: ExerciseInput & { version: number },
): Promise<Exercise> {
  const response = await putJson(`/admin/exercises/${id}`, input)
  return response.json()
}

export async function deleteExercise(id: number): Promise<void> {
  await del(`/admin/exercises/${id}`)
}

// --- Enrollment admin (Faza 2.5) ---

export interface Enrollment {
  id: number
  studentId: number
  studentName: string
  studentEmail: string
}

export async function listRoster(classId: number): Promise<Enrollment[]> {
  const response = await apiFetch(`/admin/classes/${classId}/enrollments`)
  return response.json()
}

export async function enrollStudent(classId: number, studentId: number): Promise<Enrollment> {
  const response = await postJson(`/admin/classes/${classId}/enrollments`, { studentId })
  return response.json()
}

export async function unenroll(enrollmentId: number): Promise<void> {
  await del(`/admin/enrollments/${enrollmentId}`)
}
