import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { setAssignmentRelease, type AssignmentSummary } from '@/lib/api'
import { isoToLocalInput, releaseOf } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'

/** "Mută data apariției": a new release moment for a homework still hidden from its students. */
export function ReleaseDialog({ assignment, onClose, onSaved }: {
  assignment: AssignmentSummary
  onClose: () => void
  onSaved: (moved: AssignmentSummary) => Promise<void>
}) {
  const [value, setValue] = useState(assignment.availableFrom ? isoToLocalInput(assignment.availableFrom) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const released = releaseOf(value, assignment.dueAt, Date.now())
    if ('error' in released) {
      setError(released.error)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSaved(await setAssignmentRelease(assignment.id, released.iso))
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Când apare tema">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="release-at">Apare elevilor la</Label>
          <Input id="release-at" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
          <p className="text-xs text-muted-foreground">Înainte de termen ({formatDate(assignment.dueAt)}).</p>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || value === ''}>Salvează</Button>
        </div>
      </form>
    </Dialog>
  )
}
