import { Folder } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ListRow } from '@/components/ListCard'
import { RowMenu } from '@/components/RowMenu'
import type { QuizFolder } from '@/lib/api'
import { roCount } from '@/lib/format'
import { folderAddress } from '@/lib/quizFolders'

export type FolderRowActions = Record<'rename' | 'move' | 'remove', (folder: QuizFolder) => void>

/** One folder on „Teste”: a click opens it. */
export function FolderRow({ folder, tests, fitting, folders, where, onOpen, actions }: {
  folder: QuizFolder
  /** How many tests are in it, in its own folders too. */
  tests: number
  /** How many of them the filters leave; null = no filter is on. */
  fitting: number | null
  /** How many folders lie directly in it. */
  folders: number
  /** The folder it lies in, said when a search found it elsewhere. */
  where: string | null
  /** Opening it clears the search that found it, which would hide what it holds. */
  onOpen: () => void
  actions: FolderRowActions
}) {
  return (
    <ListRow data-testid="folder-row">
      <Folder aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 basis-40">
        <Link to={folderAddress(folder.id)} onClick={onOpen} className="block truncate font-medium hover:underline">{folder.name}</Link>
        <p className="truncate text-xs text-muted-foreground">
          {where && `în ${where} · `}
          {fitting !== null && `${fitting} din `}{roCount(tests, 'test', 'teste')}
          {folders > 0 && ` · ${roCount(folders, 'folder', 'foldere')}`}
        </p>
      </div>
      <RowMenu
        label={`Mai multe acțiuni pentru folderul ${folder.name}`}
        items={[
          { label: 'Redenumește', onClick: () => actions.rename(folder) },
          { label: 'Mută în alt folder', onClick: () => actions.move(folder) },
          { label: 'Șterge folderul', onClick: () => actions.remove(folder), destructive: true },
        ]}
      />
    </ListRow>
  )
}
