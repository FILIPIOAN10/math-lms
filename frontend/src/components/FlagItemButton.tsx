import { useId, useState } from 'react'
import { Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { flagItem, type FlagReason } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { FLAG_REASONS } from '@/lib/itemFlags'

/** „Semnalează o problemă” (with the question itself, not the student's answer) under a question of a handed-in test: a reason, a few words if needed, once per question. */
export function FlagItemButton({ itemId, label, flagged }: { itemId: number; label: string; flagged: boolean }) {
  const id = useId()
  const [done, setDone] = useState(flagged)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<FlagReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (done) {
    return (
      <p role="status" data-testid="item-flagged" className="text-sm text-muted-foreground">
        Ai semnalat întrebarea. Profesorul o verifică.
      </p>
    )
  }

  async function send() {
    if (reason === null) return
    setBusy(true)
    setError(null)
    try {
      await flagItem(itemId, reason, note.trim() || null)
      setDone(true)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label={`Semnalează o problemă la întrebarea ${label}`}>
        <Flag aria-hidden="true" className="mr-1 size-4" />Semnalează o problemă
      </Button>
    )
  }
  return (
    <form
      data-testid="flag-form"
      className="w-full space-y-3 rounded-lg border p-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <fieldset className="space-y-1">
        <legend className="mb-1 font-medium">Ce e greșit la întrebarea {label}?</legend>
        {FLAG_REASONS.map((r) => (
          <label key={r.reason} className="flex min-h-8 items-center gap-2 touch:min-h-11">
            <input type="radio" name={`${id}-reason`} checked={reason === r.reason} onChange={() => setReason(r.reason)} />
            {r.label}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor={`${id}-note`}>Detalii (opțional)</Label>
        <Textarea id={`${id}-note`} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Renunță</Button>
        <Button type="submit" size="sm" disabled={busy || reason === null}>Trimite profesorului</Button>
      </div>
    </form>
  )
}
