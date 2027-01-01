import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { ATTEMPT_CHOICES } from '@/components/quiz/QuizDialog'
import { publishQuizzes, type PublishSeveralResult, type QuizSummary, type SchoolClass } from '@/lib/api'
import { attemptsLabel } from '@/lib/attempts'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { roCount } from '@/lib/format'

/** The choice "every student", apart from "nothing chosen yet". */
const EVERYONE = 'all'

/**
 * „Publică selectate”: the ticked drafts in one step. After the grade a student sees the answers, so a test without a
 * limit on attempts could be written again knowing them: those get a limit here. A test without a class would reach every
 * student, so the teacher has to say whose it is. What a test has of its own stays.
 */
export function PublishSeveralDialog({ drafts, classes, onClose, onPublished }: {
  drafts: QuizSummary[]
  classes: SchoolClass[]
  onClose: () => void
  onPublished: (result: PublishSeveralResult) => Promise<void> | void
}) {
  const [attempts, setAttempts] = useState(String(ATTEMPT_CHOICES[0]))
  const [audience, setAudience] = useState(classes.length === 1 ? String(classes[0].id) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const unlimited = drafts.filter((q) => q.maxAttempts === null).length
  const withoutClass = drafts.filter((q) => q.schoolClassId === null).length

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await publishQuizzes(drafts.map((q) => q.id), unlimited > 0 && attempts !== '' ? Number(attempts) : null,
        withoutClass > 0 && audience !== EVERYONE ? Number(audience) : null)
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
        <p className="text-sm">Elevii le văd imediat la „Testele mele”.</p>
        {withoutClass > 0 && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="publish-class">Clasa testelor care nu au una ({withoutClass})</Label>
            <select id="publish-class" className={selectClass} value={audience} required onChange={(e) => setAudience(e.target.value)}>
              <option value="">Alege clasa…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value={EVERYONE}>Toți elevii</option>
            </select>
            {audience === EVERYONE && (
              <p className="text-xs text-muted-foreground">Le vede orice elev activ, din orice clasă.</p>
            )}
          </div>
        )}
        {unlimited > 0 && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="publish-attempts">Încercări la testele fără limită ({unlimited})</Label>
            <select id="publish-attempts" className={selectClass} value={attempts} onChange={(e) => setAttempts(e.target.value)}>
              {ATTEMPT_CHOICES.map((n) => <option key={n} value={n}>{attemptsLabel(n)}</option>)}
              <option value="">{attemptsLabel(null)}</option>
            </select>
            <p className="text-xs text-muted-foreground">
              Elevul vede răspunsurile corecte și rezolvarea după ce primește nota.
              {attempts !== '1' && ' Apoi poate da testul din nou, știind răspunsurile; contează cea mai mare notă.'}
              {attempts !== '' && ' Testele cu o limită a lor și-o păstrează.'}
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
