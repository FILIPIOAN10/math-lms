import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { ATTEMPT_CHOICES } from '@/components/quiz/QuizDialog'
import { publishQuizzes, type PublishSeveralResult, type QuizSummary } from '@/lib/api'
import { attemptsLabel } from '@/lib/attempts'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { roCount } from '@/lib/format'

/**
 * „Publică selectate”: the ticked drafts in one step. A test without a limit on attempts never shows its answers to a
 * student (they come after the last attempt), so those get a limit here; one the teacher set stays.
 */
export function PublishSeveralDialog({ drafts, onClose, onPublished }: {
  drafts: QuizSummary[]
  onClose: () => void
  onPublished: (result: PublishSeveralResult) => Promise<void> | void
}) {
  const [attempts, setAttempts] = useState(String(ATTEMPT_CHOICES[0]))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const unlimited = drafts.filter((q) => q.maxAttempts === null).length
  const forEveryone = drafts.filter((q) => q.schoolClassId === null).length

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await publishQuizzes(drafts.map((q) => q.id), unlimited > 0 && attempts !== '' ? Number(attempts) : null)
      await onPublished(result)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`Publici ${roCount(drafts.length, 'ciornă', 'ciorne')}?`}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm">
          Elevii le văd imediat la „Testele mele”.
          {forEveryone > 0 && <> <strong>{roCount(forEveryone, 'test e', 'teste sunt')} pentru toți elevii</strong>, nu pentru o clasă.</>}
        </p>
        {unlimited > 0 && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="publish-attempts">Încercări la testele fără limită ({unlimited})</Label>
            <select id="publish-attempts" className={selectClass} value={attempts} onChange={(e) => setAttempts(e.target.value)}>
              {ATTEMPT_CHOICES.map((n) => <option key={n} value={n}>{attemptsLabel(n)}</option>)}
              <option value="">{attemptsLabel(null)}</option>
            </select>
            <p className="text-xs text-muted-foreground">
              {attempts === ''
                ? 'Fără limită, elevul nu vede niciodată răspunsurile corecte și rezolvarea.'
                : 'Elevul vede răspunsurile corecte și rezolvarea abia după ultima încercare. Testele cu o limită a lor și-o păstrează.'}
            </p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Anulează</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Se publică…' : 'Publică'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
