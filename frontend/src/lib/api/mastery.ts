import { apiFetch } from './client'

// ---------- Chapters + mastery map (E6) ----------

/** A chapter as the teacher picks it when tagging a quiz or a question. Ordered class → book → chapter. */
export interface ChapterOption {
  id: number
  title: string
  bookId: number
  bookTitle: string
  schoolClassId: number
  schoolClassName: string
}

export async function listChapterOptions(): Promise<ChapterOption[]> {
  const response = await apiFetch('/admin/chapters')
  return response.json()
}

/** One chapter for one student. `percent` is null while nothing in it has been scored. */
export interface ChapterMastery {
  chapterId: number
  chapterTitle: string
  bookTitle: string
  schoolClassName: string
  earned: number
  possible: number
  percent: number | null
  questions: number
}

export interface ClassMastery {
  chapters: { id: number; title: string; bookTitle: string }[]
  /** Each student's cells are in the order of `chapters`. */
  students: { studentId: number; fullName: string; cells: { chapterId: number; percent: number | null; questions: number }[] }[]
}

export async function getMyMastery(): Promise<ChapterMastery[]> {
  const response = await apiFetch('/quiz/mastery')
  return response.json()
}

export async function getChildMastery(childId: number): Promise<ChapterMastery[]> {
  const response = await apiFetch(`/parent/children/${childId}/mastery`)
  return response.json()
}

export type GroupMode = 'MIXED' | 'LEVEL'

export interface WorkGroup {
  members: { studentId: number; fullName: string }[]
}

/** What the groups are made by: one of the class's chapters, an EN chapter, or (neither) the mean of all of them. */
export interface GroupChoice {
  chapterId?: number
  enChapterId?: number
  size: number
  mode: GroupMode
}

/** The class in work groups, made on the spot and saved nowhere; `shuffle` = other groups than the usual ones. */
export async function getClassGroups(classId: number, choice: GroupChoice, shuffle: boolean): Promise<WorkGroup[]> {
  const params = new URLSearchParams({ size: String(choice.size), mode: choice.mode, shuffle: String(shuffle) })
  if (choice.chapterId !== undefined) params.set('chapterId', String(choice.chapterId))
  if (choice.enChapterId !== undefined) params.set('enChapterId', String(choice.enChapterId))
  const response = await apiFetch(`/admin/classes/${classId}/groups?${params}`)
  return response.json()
}

export async function getClassMastery(classId: number): Promise<ClassMastery> {
  const response = await apiFetch(`/admin/classes/${classId}/mastery`)
  return response.json()
}
