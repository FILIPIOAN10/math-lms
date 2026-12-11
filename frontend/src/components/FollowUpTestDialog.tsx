import { useState, type FormEvent } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MathContent } from '@/components/MathContent'
import { QuestionImage, ZoomableImage } from '@/components/QuestionImage'
import { recapImageUrl, type FollowUpCandidate, type FollowUpProposal, type FollowUpQuestion } from '@/lib/api'
import { localInputToIso } from '@/lib/assignments'
import { defaultCatchUpDue, notInFuture } from '@/lib/catchUp'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { itemTypeLabel } from '@/lib/numericAnswer'
import { useFollowUpProposal } from '@/lib/queries'

const keyOf = (c: FollowUpCandidate) => `${c.kind}:${c.id}`

/** What the search suggests: each lost question that has a replacement starts with it, in the test. */
function suggestedOf(proposal: FollowUpProposal | null) {
  const picks: Record<number, number> = {}
  const included: Record<number, boolean> = {}
  for (const q of proposal?.questions ?? []) {
    if (q.suggestedIndex !== null) {
      picks[q.itemId] = q.suggestedIndex
      included[q.itemId] = true
    }
  }
  return { picks, included }
}
const LETTERS = 'abcdefghij'

/**
 * „Test asemănător”: from a graded paper, each question the student lost points on next to a similar one they have not
 * seen (from the teacher's other tests or the collection, same EN chapter) - "Altă variantă" goes through the others,
 * never to one another question already has, and a question can be left out. One click makes the test, publishes it
 * and gives it as homework to this student only. A search, no AI. The API calls are passed in, so the dialog is tested
 * without the network.
 */
export function FollowUpTestDialog({ attemptId, studentName, onClose, onCreated, getFollowUpProposal, createFollowUpTest }: {
  attemptId: number
  studentName: string
  onClose: () => void
  /** A sentence for the page, and the new test's id. */
  onCreated: (text: string, quizId: number) => void
  getFollowUpProposal: (attemptId: number) => Promise<FollowUpProposal>
  createFollowUpTest: (attemptId: number, input: {
    title: string; dueAt: string; picks: { itemId: number; kind: FollowUpCandidate['kind']; id: number }[]
  }) => Promise<{ quizId: number; assignmentId: number; questionCount: number }>
}) {
  // read once while the dialog is open: nothing asks again under the teacher's picks
  const query = useFollowUpProposal(attemptId, getFollowUpProposal)
  const proposal = query.data ?? null
  const loadError = query.isError ? errorMessage(query.error) : null
  // Per lost question: the replacement shown (an index into its candidates) and whether it goes in the test; what the
  // teacher changed, over what the search suggested (doc rule 6).
  const [pickDrafts, setPicks] = useState<Record<number, number>>({})
  const [includedDrafts, setIncluded] = useState<Record<number, boolean>>({})
  const [titleDraft, setTitle] = useState<string | null>(null)
  const suggested = suggestedOf(proposal)
  const picks = { ...suggested.picks, ...pickDrafts }
  const included = { ...suggested.included, ...includedDrafts }
  const title = titleDraft ?? proposal?.suggestedTitle ?? ''
  const [due, setDue] = useState(() => defaultCatchUpDue())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const questions = proposal?.questions ?? []
  const chosen = questions.filter((q) => included[q.itemId] && picks[q.itemId] !== undefined)

  /** The replacements other ticked questions already have: the same question twice would check nothing new. */
  function takenByOthers(itemId: number): Set<string> {
    return new Set(questions
      .filter((q) => q.itemId !== itemId && included[q.itemId] && picks[q.itemId] !== undefined)
      .map((q) => keyOf(q.candidates[picks[q.itemId]])))
  }

  function nextFor(q: FollowUpQuestion) {
    const taken = takenByOthers(q.itemId)
    const from = picks[q.itemId] ?? -1
    for (let step = 1; step <= q.candidates.length; step++) {
      const i = (from + step) % q.candidates.length
      if (!taken.has(keyOf(q.candidates[i]))) {
        setPicks((all) => ({ ...all, [q.itemId]: i }))
        return
      }
    }
  }

  function toggle(q: FollowUpQuestion) {
    const on = !included[q.itemId]
    if (on && picks[q.itemId] !== undefined && takenByOthers(q.itemId).has(keyOf(q.candidates[picks[q.itemId]]))) {
      // Its replacement went to another question meanwhile: take the next free one, or stay out.
      const taken = takenByOthers(q.itemId)
      const free = q.candidates.findIndex((c) => !taken.has(keyOf(c)))
      if (free < 0) return
      setPicks((all) => ({ ...all, [q.itemId]: free }))
    }
    setIncluded((all) => ({ ...all, [q.itemId]: on }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const iso = localInputToIso(due)
    if (notInFuture(iso)) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    setBusy(true)
    try {
      const result = await createFollowUpTest(attemptId, {
        title: title.trim(),
        dueAt: iso,
        picks: chosen.map((q) => {
          const c = q.candidates[picks[q.itemId]]
          return { itemId: q.itemId, kind: c.kind, id: c.id }
        }),
      })
      onCreated(`Am dat testul „${title.trim()}” (${roCount(result.questionCount, 'întrebare', 'întrebări')}) `
        + `doar lui ${studentName}. După ce îl rezolvă, vezi dacă s-a prins.`, result.quizId)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Test asemănător pentru ${studentName}`} wide>
      {loadError ? (
        <p className="text-sm text-destructive">{loadError}</p>
      ) : proposal === null ? (
        <LoadingRows rows={3} label="Caut întrebări asemănătoare…" />
      ) : questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {studentName} a luat punctajul maxim la toate întrebările: nu e nimic de verificat.
        </p>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <p className="text-sm text-muted-foreground">
            Pentru fiecare întrebare la care {studentName} a pierdut puncte îți propun una asemănătoare pe care n-a mai
            văzut-o: din testele tale sau din culegere, din același capitol EN. Testul se publică și se dă ca temă doar
            lui {studentName}. Caut în banca de întrebări, fără AI: nu se consumă tokeni.
          </p>
          {questions.map((q) => (
            <LostQuestion key={q.itemId} question={q} pick={picks[q.itemId]} included={!!included[q.itemId]}
                          onToggle={() => toggle(q)} onNext={() => nextFor(q)} />
          ))}
          <div className="flex flex-col gap-2">
            <Label htmlFor="fu-title">Titlul testului</Label>
            <Input id="fu-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="fu-due">Termen</Label>
            <Input id="fu-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
            <Button type="submit" disabled={busy || chosen.length === 0 || title.trim() === '' || due === ''}>
              {busy ? 'Se creează...' : `Creează testul și dă-i-l (${roCount(chosen.length, 'întrebare', 'întrebări')})`}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

function LostQuestion({ question: q, pick, included, onToggle, onNext }: {
  question: FollowUpQuestion
  pick: number | undefined
  included: boolean
  onToggle: () => void
  onNext: () => void
}) {
  const candidate = pick === undefined ? null : q.candidates[pick]
  return (
    <fieldset className="space-y-2 rounded-lg border p-3">
      <legend className="flex flex-wrap items-center gap-2 px-1 text-sm font-medium">
        <span>Întrebarea {q.number}</span>
        <span className="font-normal text-muted-foreground">{`${q.awardedPoints} / ${q.points} p`}</span>
        {q.enChapter && (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-normal" title={q.enChapter.title}>{q.enChapter.code}</span>
        )}
      </legend>
      <MathContent className="line-clamp-2 text-sm text-muted-foreground">{q.statement}</MathContent>
      {candidate === null ? (
        <p className="text-sm text-muted-foreground">
          {q.enChapter
            ? `Nimic nevăzut de elev la ${q.enChapter.code} în testele tale sau în culegere. Aprobă exerciții la acest `
              + 'capitol în pagina Culegere sau adaugă întrebări în teste, apoi redeschide fereastra.'
            : 'Întrebarea nu are capitol EN și nu e încă indexată după sens: n-am cu ce s-o potrivesc. Alege-i un capitol EN '
              + 'în editorul testului.'}
        </p>
      ) : (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={included} onChange={onToggle}
                   aria-label={`Întrebarea ${q.number} în testul nou`} />
            Pune în testul nou una asemănătoare:
          </label>
          <div className={included ? 'space-y-2 rounded-md bg-muted/50 p-3' : 'space-y-2 rounded-md bg-muted/50 p-3 opacity-50'}>
            <p className="text-xs text-muted-foreground">
              <span>{candidate.kind === 'QUESTION' ? `din testul „${candidate.origin}”` : `din culegere, ${candidate.origin}`}</span>
              {' · '}{itemTypeLabel(candidate.type)} · {candidate.points} p
            </p>
            <MathContent className="text-sm">{candidate.statement}</MathContent>
            {candidate.image && (candidate.kind === 'QUESTION'
              ? <QuestionImage itemId={candidate.id} image={candidate.image} />
              : <ZoomableImage src={recapImageUrl(candidate.id)} alt={`Figura de la ${candidate.origin}`} imgClassName="max-h-48" />)}
            {candidate.options.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 text-sm">
                {candidate.options.map((o, i) => (
                  <li key={i}><span className="text-muted-foreground">{LETTERS[i]}) </span><MathContent inline>{o}</MathContent></li>
                ))}
              </ul>
            )}
            {candidate.parts.length > 0 && (
              <ol className="space-y-1 text-sm">
                {candidate.parts.map((p, i) => (
                  <li key={i} className="flex gap-1"><span className="text-muted-foreground">{LETTERS[i]})</span>
                    <MathContent inline>{p}</MathContent></li>
                ))}
              </ol>
            )}
          </div>
          {q.candidates.length > 1 && (
            <div className="flex items-center justify-end gap-2">
              <span className="text-xs text-muted-foreground">{`Varianta ${(pick ?? 0) + 1} din ${q.candidates.length}`}</span>
              <Button type="button" size="sm" variant="outline" onClick={onNext} disabled={!included}
                      aria-label={`Altă variantă pentru întrebarea ${q.number}`}>
                Altă variantă
              </Button>
            </div>
          )}
        </>
      )}
    </fieldset>
  )
}
