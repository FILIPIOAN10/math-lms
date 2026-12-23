import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  publishAndAssign as publishAndAssignRequest,
  setFocusTracking as setFocusTrackingRequest,
  setQuizPublished as setQuizPublishedRequest,
  type AssignmentSummary,
  type getEarlierQuestions,
  type SchoolClass,
} from '@/lib/api'
import { defaultHomeworkDue, localInputToIso, releaseOf } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { EarlierQuestions } from '@/components/EarlierQuestions'
import { useEarlierPicks } from '@/components/useEarlierPicks'
import { ReleaseField } from '@/components/ReleaseField'
import { selectClass } from '@/lib/formClasses'

interface Props {
  open: boolean
  onClose: () => void
  quiz: { id: number; title: string }
  /** The class the quiz is reserved for (it can only be homework there), or null for a quiz for every student. */
  quizClassId: number | null
  classes: SchoolClass[]
  /**
   * Called once published, with the homework given at the same time (null = published only) and how many older
   * questions it asks again.
   */
  onPublished: (assigned: AssignmentSummary | null, earlier: number) => Promise<void> | void
  /** Injected in tests; default to the real API calls. */
  publishAndAssign?: typeof publishAndAssignRequest
  setQuizPublished?: typeof setQuizPublishedRequest
  setFocusTracking?: typeof setFocusTrackingRequest
  loadEarlier?: typeof getEarlierQuestions
}

/**
 * T3: "Publică" opens this instead of publishing straight away, so a test becomes homework in the same step:
 * "Publică și dă ca temă: [clasa] până la [termen]". Unticking "Dă-l și ca temă" just publishes. Publishing and
 * assigning are one request on the server — all or nothing.
 */
export function PublishDialog({
  open,
  onClose,
  quiz,
  quizClassId,
  classes,
  onPublished,
  publishAndAssign = publishAndAssignRequest,
  setQuizPublished = setQuizPublishedRequest,
  setFocusTracking = setFocusTrackingRequest,
  loadEarlier,
}: Props) {
  const [trackFocus, setTrackFocus] = useState(false)
  const [assign, setAssign] = useState(classes.length > 0)
  const [classId, setClassId] = useState(quizClassId !== null ? String(quizClassId) : '')
  const [due, setDue] = useState(() => defaultHomeworkDue(Date.now()))
  const [release, setRelease] = useState('') // "Programează": '' = visible now
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const earlier = useEarlierPicks(assign && classId !== '' ? { classId: Number(classId), quizId: quiz.id } : null, loadEarlier)

  const ready = !assign || (classId !== '' && due !== '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (assign) {
      if (Date.parse(localInputToIso(due)) <= Date.now()) {
        setError('Termenul trebuie să fie în viitor.')
        return
      }
    }
    const released = assign ? releaseOf(release, localInputToIso(due), Date.now()) : { iso: null }
    if ('error' in released) {
      setError(released.error)
      return
    }
    setBusy(true)
    try {
      let assigned: AssignmentSummary | null = null
      if (assign) {
        assigned = await publishAndAssign(quiz.id, {
          schoolClassId: Number(classId), dueAt: localInputToIso(due), availableFrom: released.iso,
          earlierItemIds: earlier.ids,
        })
      } else {
        await setQuizPublished(quiz.id, true)
      }
      if (trackFocus) await setFocusTracking(quiz.id, true)
      await onPublished(assigned, earlier.ids.length)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Publică „${quiz.title}”`}
      description="După publicare, elevii îl văd la „Testele mele”."
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={assign} disabled={classes.length === 0} onChange={(e) => setAssign(e.target.checked)} />
          Dă-l și ca temă
        </label>
        {classes.length === 0 && (
          <p className="text-sm text-muted-foreground">Nu ai încă nicio clasă — îl poți da ca temă după ce creezi una.</p>
        )}

        {assign && (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor="publish-class">Clasa</Label>
              <select
                id="publish-class"
                className={selectClass}
                value={classId}
                disabled={quizClassId !== null} // a quiz reserved for a class can only be homework there
                onChange={(e) => setClassId(e.target.value)}
              >
                <option value="">Alege clasa…</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="publish-due">Termen</Label>
              <Input id="publish-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Termen „moale”: se poate preda și după, marcat „cu întârziere”.
              </p>
            </div>
            <ReleaseField id="publish-release" value={release} onChange={setRelease} testHidden />
            <EarlierQuestions picks={earlier} />
          </>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={trackFocus}
            onChange={(e) => setTrackFocus(e.target.checked)}
            data-testid="publish-track-focus"
          />
          <span>
            <span className="font-medium">Numără ieșirile din test</span>
            <span className="block text-muted-foreground">
              Pentru simulări EN: vezi la corectare de câte ori a ieșit elevul din test (alt tab sau altă aplicație). Nu
              schimbă nota.
            </span>
          </span>
        </label>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || !ready}>
            {busy ? 'Se publică…' : assign ? 'Publică și dă tema' : 'Publică'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
