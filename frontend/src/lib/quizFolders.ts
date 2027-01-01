import type { QuizFolder } from '@/lib/api'

/** The folders lying directly in `parentId` (null = on the page itself), by name. */
export function foldersIn(folders: QuizFolder[], parentId: number | null): QuizFolder[] {
  return folders.filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, 'ro', { numeric: true }) || a.id - b.id)
}

/** From the outermost folder to this one; empty for null or a folder that is gone. */
export function folderPath(folders: QuizFolder[], id: number | null | undefined): QuizFolder[] {
  const folder = folders.find((f) => f.id === id)
  return folder ? [...folderPath(folders, folder.parentId), folder] : []
}

export const pathLabel = (path: QuizFolder[]) => path.map((f) => f.name).join(' / ')

/** Every folder inside this one, however deep; null = all of them. Not the folder itself. */
export function foldersUnder(folders: QuizFolder[], id: number | null): QuizFolder[] {
  return foldersIn(folders, id).flatMap((f) => [f, ...foldersUnder(folders, f.id)])
}

export const folderAddress = (id: number | null) => (id === null ? '/admin/quizzes' : `/admin/quizzes?folder=${id}`)
