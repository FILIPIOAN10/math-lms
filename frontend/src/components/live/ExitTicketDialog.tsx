import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { startExitTicket } from '@/lib/api'
import { EN_AREAS } from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { useEnChapters } from '@/lib/queries'

/**
 * „Bilet de ieșire”: the teacher only says which chapter the lesson was on; the app picks three of their questions the
 * class has not had and opens the live session on the projector.
 */
export function ExitTicketDialog({ classId, onClose }: { classId: number; onClose: () => void }) {
  const navigate = useNavigate()
  const chaptersQuery = useEnChapters()
  const chapters = (chaptersQuery.data ?? []).filter((c) => c.parentId === null)
  const [chapterId, setChapterId] = useState('')
  const [timer, setTimer] = useState('60')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const started = await startExitTicket({
        classId, enChapterId: Number(chapterId), timerSeconds: timer ? Number(timer) : null,
      })
      navigate(`/admin/live/${started.sessionId}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Bilet de ieșire"
      description="Trei întrebări scurte la sfârșitul orei, din testele tale, pe care clasa nu le-a primit. Elevii răspund de pe telefon, iar la final vezi cine a înțeles.">
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-1">
          <Label htmlFor="ticket-chapter">Ce ați lucrat azi</Label>
          <select id="ticket-chapter" className={selectClass} value={chapterId} required
            onChange={(e) => setChapterId(e.target.value)}>
            <option value="">{chaptersQuery.isPending ? 'Se încarcă…' : 'Alege capitolul…'}</option>
            {EN_AREAS.map((area) => (
              <optgroup key={area.value} label={area.label}>
                {chapters.filter((c) => c.area === area.value).map((c) => (
                  <option key={c.id} value={c.id}>{c.code} {c.title}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ticket-timer">Timp pe întrebare</Label>
          <select id="ticket-timer" className={selectClass} value={timer} onChange={(e) => setTimer(e.target.value)}>
            <option value="30">30 de secunde</option>
            <option value="60">Un minut</option>
            <option value="90">Un minut și jumătate</option>
            <option value="">Fără limită</option>
          </select>
        </div>
        {(error ?? (chaptersQuery.isError ? errorMessage(chaptersQuery.error) : null)) && (
          <p role="alert" className="text-sm text-destructive">{error ?? errorMessage(chaptersQuery.error)}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Renunță</Button>
          <Button type="submit" disabled={busy || chapterId === ''}>Pornește</Button>
        </div>
      </form>
    </Dialog>
  )
}
