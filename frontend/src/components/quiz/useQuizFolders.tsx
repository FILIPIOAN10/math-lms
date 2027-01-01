import { useState, type ReactNode } from 'react'
import { FolderNameDialog, MoveToFolderDialog } from '@/components/quiz/FolderDialogs'
import type { FolderRowActions } from '@/components/quiz/FolderRow'
import type { ConfirmOptions } from '@/components/useConfirm'
import { addQuizFolder, deleteQuizFolder, placeQuizzes, updateQuizFolder, type QuizFolder, type QuizFolders, type QuizSummary } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { useRefresh } from '@/lib/queries'
import { folderPath, pathLabel } from '@/lib/quizFolders'
import { queryKeys } from '@/lib/queryKeys'
import { undoToast } from '@/lib/undo'

type Open = { kind: 'new' } | { kind: 'rename' | 'move'; folder: QuizFolder } | { kind: 'tests'; tests: QuizSummary[] }

/** What can be done with the folders of „Teste”; render `dialog` once in the page. */
export function useQuizFolders({ data, openId, confirm, onError, onMoved }: {
  data: QuizFolders
  /** The open folder; null = the page itself. */
  openId: number | null
  confirm: (options: ConfirmOptions) => Promise<boolean>
  onError: (message: string | null) => void
  /** Ticked tests were just moved. */
  onMoved: () => void
}) {
  const refresh = useRefresh()
  const reload = () => refresh(queryKeys.quizzes.folders())
  const [open, setOpen] = useState<Open | null>(null)
  const { folders } = data
  const placed = new Map(data.tests.map((t) => [t.quizId, t.folderId]))
  const nameOf = (id: number | null) => (id === null ? 'pagina Teste' : `„${folders.find((f) => f.id === id)?.name ?? ''}”`)

  async function moveTests(tests: QuizSummary[], folderId: number | null, name: string) {
    const ids = tests.map((q) => q.id)
    const before = new Map<number | null, number[]>()
    for (const id of ids) {
      const from = placed.get(id) ?? null
      before.set(from, [...(before.get(from) ?? []), id])
    }
    await placeQuizzes(ids, folderId)
    await reload()
    onMoved()
    undoToast(`${roCount(ids.length, 'test mutat', 'teste mutate')} ${folderId === null ? 'pe' : 'în'} ${name}.`, async () => {
      for (const [from, group] of before) await placeQuizzes(group, from)
      await reload()
    })
  }

  async function remove(folder: QuizFolder) {
    const yes = await confirm({
      title: `Ștergi folderul „${folder.name}”?`,
      body: `Testele nu se șterg: ce e în el (teste și foldere) trece ${folder.parentId === null ? 'pe' : 'în'} ${nameOf(folder.parentId)}.`,
      confirmLabel: 'Șterge folderul',
      destructive: true,
    })
    if (!yes) return
    onError(null)
    try {
      await deleteQuizFolder(folder.id)
    } catch (e) {
      onError(errorMessage(e))
    }
    await reload()
  }

  const rowActions: FolderRowActions = {
    rename: (folder) => setOpen({ kind: 'rename', folder }),
    move: (folder) => setOpen({ kind: 'move', folder }),
    remove: (folder) => void remove(folder),
  }

  const close = () => setOpen(null)
  let dialog: ReactNode = null
  if (open?.kind === 'new') {
    dialog = (
      <FolderNameDialog inside={pathLabel(folderPath(folders, openId))} onClose={close}
                        onSave={async (name) => { await addQuizFolder({ name, parentId: openId }); await reload() }} />
    )
  } else if (open?.kind === 'rename') {
    const { folder } = open
    dialog = (
      <FolderNameDialog initial={folder.name} onClose={close}
                        onSave={async (name) => { await updateQuizFolder(folder.id, { name, parentId: folder.parentId }); await reload() }} />
    )
  } else if (open?.kind === 'move') {
    const { folder } = open
    dialog = (
      <MoveToFolderDialog title={`Mută folderul „${folder.name}”`} folders={folders} current={openId} moving={folder} onClose={close}
                          onMove={async (to) => {
                            const parentId = 'newFolder' in to ? (await addQuizFolder({ name: to.newFolder, parentId: folder.parentId })).id : to.folderId
                            await updateQuizFolder(folder.id, { name: folder.name, parentId }).finally(reload)
                          }} />
    )
  } else if (open?.kind === 'tests') {
    const { tests } = open
    dialog = (
      <MoveToFolderDialog title={tests.length === 1 ? `Mută „${tests[0].title}”` : `Muți ${roCount(tests.length, 'test', 'teste')}`}
                          folders={folders} current={openId} onClose={close}
                          onMove={async (to) => {
                            if ('newFolder' in to) {
                              const made = await addQuizFolder({ name: to.newFolder, parentId: openId })
                              await moveTests(tests, made.id, `„${made.name}”`).finally(reload)
                            } else {
                              await moveTests(tests, to.folderId, nameOf(to.folderId))
                            }
                          }} />
    )
  }

  return {
    dialog,
    rowActions,
    create: () => setOpen({ kind: 'new' }),
    moveTests: (tests: QuizSummary[]) => setOpen({ kind: 'tests', tests }),
    /** A test just made: in the folder of the one it was copied from, else in the open one. It exists either way. */
    keepTogether: async (quizId: number, copiedFrom?: number) => {
      const folderId = (copiedFrom === undefined ? undefined : placed.get(copiedFrom)) ?? openId
      if (folderId === null) return
      await placeQuizzes([quizId], folderId).then(reload).catch((e) => onError(errorMessage(e)))
    },
  }
}
