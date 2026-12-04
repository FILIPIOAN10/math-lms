import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { startLive as startRequest, type SchoolClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'

interface Props {
  open: boolean
  onClose: () => void
  quiz: { id: number; title: string; schoolClassId: number | null }
  classes: SchoolClass[]
  /** Injected in tests. */
  startLive?: typeof startRequest
}

const TIMERS = [
  { value: '', label: 'Fără' },
  { value: '30', label: '30 s' },
  { value: '60', label: '60 s' },
  { value: '90', label: '90 s' },
]

/**
 * 7.1 „Pornește la clasă”: the test's single-choice and number questions, one at a time on the projector; the students
 * answer from their phones with the code shown there. Open questions are left out.
 */
export function StartLiveDialog({ open, onClose, quiz, classes, startLive = startRequest }: Props) {
  const navigate = useNavigate()
  const [classId, setClassId] = useState(quiz.schoolClassId ? String(quiz.schoolClassId) : classes.length === 1 ? String(classes[0].id) : '')
  const [timer, setTimer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!classId) {
      setError('Alege clasa: doar elevii ei pot intra cu codul.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const started = await startLive({ quizId: quiz.id, classId: Number(classId), timerSeconds: timer ? Number(timer) : null })
      navigate(`/admin/live/${started.sessionId}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={`Pornește la clasă „${quiz.title}”`}
      description="Întrebările cu variante și cele cu număr apar pe rând pe proiector; elevii răspund de pe telefon. Întrebările deschise sunt sărite.">
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-1">
          <Label htmlFor="live-class">Clasa</Label>
          <select id="live-class" className={selectClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">Alege clasa…</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Timp pe întrebare</legend>
          <div className="flex gap-3 text-sm">
            {TIMERS.map((t) => (
              <label key={t.value} className="flex items-center gap-1">
                <input type="radio" name="live-timer" checked={timer === t.value} onChange={() => setTimer(t.value)} />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Renunță</Button>
          <Button type="submit" disabled={busy}>Pornește</Button>
        </div>
      </form>
    </Dialog>
  )
}
