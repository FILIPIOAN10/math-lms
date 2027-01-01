import { apiFetch, del, postJson, putJson } from './client'

// --- The teacher's own folders on „Teste”: nobody else sees them ---

export interface QuizFolder {
  id: number
  name: string
  /** The folder it lies in; null = on the page itself. */
  parentId: number | null
}

export interface QuizFolders {
  folders: QuizFolder[]
  /** The folder of each test that is in one. */
  tests: { quizId: number; folderId: number }[]
}

export interface QuizFolderInput {
  name: string
  parentId: number | null
}

export async function listQuizFolders(): Promise<QuizFolders> {
  const response = await apiFetch('/admin/quiz-folders')
  return response.json()
}

/** A name already used in the same place is refused (409). */
export async function addQuizFolder(input: QuizFolderInput): Promise<QuizFolder> {
  const response = await postJson('/admin/quiz-folders', input)
  return response.json()
}

/** Its name and the folder it lies in; what it holds comes along. */
export async function updateQuizFolder(id: number, input: QuizFolderInput): Promise<void> {
  await putJson(`/admin/quiz-folders/${id}`, input)
}

/** Only the folder: its tests and folders move to where it was. */
export async function deleteQuizFolder(id: number): Promise<void> {
  await del(`/admin/quiz-folders/${id}`)
}

/** Out of the folder each test was in and into this one; null = in none. */
export async function placeQuizzes(quizIds: number[], folderId: number | null): Promise<void> {
  await putJson('/admin/quiz-folders/tests', { quizIds, folderId })
}
