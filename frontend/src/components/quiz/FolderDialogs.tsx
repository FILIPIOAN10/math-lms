import { useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { QuizFolder } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { folderPath, foldersUnder, pathLabel } from '@/lib/quizFolders'

const NAME_MAX = 100

/** A dialog with one question: saves, then closes; a refusal stays on screen. */
function FolderForm({ title, submitLabel, onSubmit, onClose, children }: {
  title: string
  submitLabel: string
  onSubmit: () => Promise<void>
  onClose: () => void
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        {children}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Anulează</Button>
          <Button type="submit" disabled={busy}>{submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  )
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="folder-name">Numele folderului</Label>
      <Input id="folder-name" value={value} maxLength={NAME_MAX} required pattern=".*\S.*" autoComplete="off"
             onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

/** A new folder, or a new name for one. */
export function FolderNameDialog({ initial = '', inside, onSave, onClose }: {
  /** The name it has; absent = a new folder. */
  initial?: string
  /** Where a new one will lie, when it is in another folder. */
  inside?: string
  onSave: (name: string) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  return (
    <FolderForm title={initial ? 'Redenumește folderul' : 'Folder nou'} submitLabel={initial ? 'Salvează' : 'Creează'}
                onSubmit={() => onSave(name)} onClose={onClose}>
      <NameField value={name} onChange={setName} />
      {!initial && (
        <p className="text-xs text-muted-foreground">
          {inside ? `Îl pui în „${inside}”. ` : ''}Folderele le vezi doar tu; elevii nu le văd.
        </p>
      )}
    </FolderForm>
  )
}

const NEW = 'new'
const NONE = 'none'

/** Where tests, or a folder, should go: one of the folders, none, or one made now. */
export function MoveToFolderDialog({ title, folders, current, moving, onMove, onClose }: {
  title: string
  folders: QuizFolder[]
  /** The open folder: a folder made here lies in it. */
  current: number | null
  /** The folder being moved: it cannot go into itself. Absent = tests. */
  moving?: QuizFolder
  onMove: (to: { folderId: number | null } | { newFolder: string }) => Promise<void>
  onClose: () => void
}) {
  const own = new Set(moving ? [moving.id, ...foldersUnder(folders, moving.id).map((f) => f.id)] : [])
  const places = foldersUnder(folders, null).filter((f) => !own.has(f.id))
  const [target, setTarget] = useState(places.length === 0 && !moving ? NEW : '')
  const [name, setName] = useState('')
  const inside = pathLabel(folderPath(folders, current))
  return (
    <FolderForm title={title} submitLabel="Mută" onClose={onClose}
                onSubmit={() => onMove(target === NEW ? { newFolder: name } : { folderId: target === NONE ? null : Number(target) })}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="folder-target">Unde</Label>
        <select id="folder-target" className={selectClass} value={target} required onChange={(e) => setTarget(e.target.value)}>
          <option value="">Alege folderul…</option>
          {places.map((f) => <option key={f.id} value={f.id}>{pathLabel(folderPath(folders, f.id))}</option>)}
          <option value={NEW}>Folder nou…</option>
          <option value={NONE}>Pe pagina Teste, în niciun folder</option>
        </select>
      </div>
      {target === NEW && <NameField value={name} onChange={setName} />}
      {target === NEW && inside && !moving && <p className="text-xs text-muted-foreground">Folderul nou stă în „{inside}”.</p>}
    </FolderForm>
  )
}
