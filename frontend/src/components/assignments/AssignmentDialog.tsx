import { useState, type FormEvent } from 'react'
import { EarlierQuestions } from '@/components/EarlierQuestions'
import { ReleaseField } from '@/components/ReleaseField'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useEarlierPicks } from '@/components/useEarlierPicks'
import type { AssignmentInput, QuizSummary, SchoolClass } from '@/lib/api'
import { isoToLocalInput, localInputToIso, releaseOf } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'

type DialogProps =
  | {
      mode: 'create'; quizzes: QuizSummary[]; classes: SchoolClass[]; currentDueAt?: undefined
      initialQuizId?: number | null; initialClassId?: number | null // "Dă ca temă" from the quiz list
    }
  | {
      mode: 'reschedule'; currentDueAt: string; quizzes?: undefined; classes?: undefined
      initialQuizId?: undefined; initialClassId?: undefined
      /** One student's own deadline: "Termen pentru Ana Pop". */
      studentName?: string
    }

/** What the dialog asks for; `earlierItemIds`: older questions to ask again (only with a single class). */
type HomeworkChoice = AssignmentInput & { earlierItemIds: number[] }

/**
 * Create a homework (pick a published quiz, a class and a deadline) or just move the deadline of an existing one.
 * The deadline is checked here first so a typo is caught before the round trip; the server checks it again.
 */
export function AssignmentDialog({
  open,
  onClose,
  onSubmit,
  ...props
}: { open: boolean; onClose: () => void; onSubmit: (input: HomeworkChoice) => Promise<void> } & DialogProps) {
  const [quizId, setQuizId] = useState(props.initialQuizId ? String(props.initialQuizId) : '')
  // Several classes at once (Canvas: one assignment, several sections); with a single class it is already ticked.
  const [classIds, setClassIds] = useState<number[]>(
    props.initialClassId ? [props.initialClassId] : props.classes?.length === 1 ? [props.classes[0].id] : [],
  )
  const [due, setDue] = useState(props.mode === 'reschedule' ? isoToLocalInput(props.currentDueAt) : '')
  const [release, setRelease] = useState('') // "Programează": '' = visible now
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = props.mode === 'create'
  const ready = due !== '' && (!create || (quizId !== '' && classIds.length > 0))
  // A quiz reserved for one class can only go to that class.
  const reservedFor = props.quizzes?.find((q) => String(q.id) === quizId)?.schoolClassId ?? null
  const classChoices = (props.classes ?? []).filter((c) => reservedFor === null || c.id === reservedFor)
  // In the order the classes are listed, whatever order they were ticked in.
  const chosen = classChoices.map((c) => c.id).filter((id) => classIds.includes(id))
  // Each class has its own past and the test is one: only a homework for a single class can ask older questions again.
  const earlier = useEarlierPicks(quizId !== '' && chosen.length === 1 ? { classId: chosen[0], quizId: Number(quizId) } : null)

  function pickQuiz(id: string) {
    setQuizId(id)
    const reserved = props.quizzes?.find((q) => String(q.id) === id)?.schoolClassId ?? null
    if (reserved !== null) setClassIds([reserved])
  }

  function toggleClass(id: number) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const iso = localInputToIso(due)
    const nowMs = Date.now()
    if (Date.parse(iso) <= nowMs) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    const released = releaseOf(release, iso, nowMs)
    if ('error' in released) {
      setError(released.error)
      return
    }
    setBusy(true)
    try {
      await onSubmit({
        quizId: Number(quizId), schoolClassIds: chosen, dueAt: iso, availableFrom: released.iso, earlierItemIds: earlier.ids,
      })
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
      title={create ? 'Dă o temă' : props.studentName ? `Termen pentru ${props.studentName}` : 'Schimbă termenul'}
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        {create && (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor="aquiz">Test</Label>
              <select id="aquiz" className={selectClass} value={quizId} onChange={(e) => pickQuiz(e.target.value)}>
                <option value="">Alege un test publicat…</option>
                {props.quizzes.filter((q) => q.status === 'PUBLISHED').map((q) => (
                  <option key={q.id} value={q.id}>{q.title}</option>
                ))}
              </select>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Clase</legend>
              {classChoices.map((c) => (
                <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={classIds.includes(c.id)}
                    onChange={() => toggleClass(c.id)}
                  />
                  {c.name}
                </label>
              ))}
              {reservedFor !== null && (
                <p className="text-xs text-muted-foreground">Testul ales e doar pentru această clasă.</p>
              )}
              {reservedFor === null && classChoices.length > 1 && (
                <p className="text-xs text-muted-foreground">
                  Bifează mai multe clase ca să le dai aceeași temă, cu același termen.
                </p>
              )}
            </fieldset>
          </>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="adue">Termen</Label>
          <Input id="adue" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          {props.mode === 'reschedule' && props.studentName ? (
            <p className="text-xs text-muted-foreground">
              Doar pentru acest elev (de exemplu după o absență). Restul clasei păstrează termenul temei. Predarea lui se
              socotește „cu întârziere” abia după termenul de aici.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Termenul e „moale”: elevii pot preda și după el, dar tema apare marcată „cu întârziere”. Cu cel mult 24 de ore
              înainte, elevii care nu au predat primesc un email de reamintire (dacă notificările sunt pornite).
            </p>
          )}
        </div>
        {create && <ReleaseField id="arelease" value={release} onChange={setRelease} />}
        {create && <EarlierQuestions picks={earlier} />}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || !ready}>
            {!create ? 'Salvează' : classIds.length > 1 ? `Dă tema (${classIds.length} clase)` : 'Dă tema'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
