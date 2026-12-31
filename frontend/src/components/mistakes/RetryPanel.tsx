import { useEffect, useState } from 'react'
import { OptionVerdict, VerdictPanel } from '@/components/VerdictPanel'
import { VideoLink } from '@/components/VideoLink'
import { Solution } from '@/components/Solution'
import { optionStateClass } from '@/lib/formClasses'
import { Confetti } from '@/components/Confetti'
import { MathContent } from '@/components/MathContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  answerMistake,
  retryMistake,
  type MistakeRetry,
  type MistakeRetryResult,
  type SelfGrade,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { letterOf } from '@/lib/mistakeNotebook'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { LoadingRows } from '@/components/LoadingCards'

const SELF_GRADES: { value: SelfGrade; label: string }[] = [
  { value: 'CORRECT', label: 'Am făcut corect' },
  { value: 'PARTIAL', label: 'Parțial' },
  { value: 'WRONG', label: 'Greșit' },
]

/**
 * „Reîncearcă”: the question again, in practice form, checked at once. A grilă or a number is checked by the server; a
 * problem is solved on paper (or on the screen), then the student compares it with the barem and grades themself -
 * only „Am făcut corect” counts towards the two right answers.
 */
export function RetryPanel({ mistakeId, onDone }: { mistakeId: number; onDone: (result: MistakeRetryResult) => void }) {
  const [question, setQuestion] = useState<MistakeRetry | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [numeric, setNumeric] = useState('')
  const [showBarem, setShowBarem] = useState(false)
  const [result, setResult] = useState<MistakeRetryResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    retryMistake(mistakeId)
      .then((q) => !cancelled && setQuestion(q))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [mistakeId])

  async function send(answer: { optionId?: number; numeric?: string; selfGrade?: SelfGrade }) {
    setBusy(true)
    setError(null)
    try {
      const checked = await answerMistake(mistakeId, answer)
      setResult(checked)
      if (checked.learned) toast({ message: 'Învățat ✓ Greșeala a trecut la „Învățate”.', tone: 'success' })
      onDone(checked)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (error && !question) return <p className="text-sm text-destructive" role="alert">{error}</p>
  if (!question) return <LoadingRows rows={3} label="Se încarcă întrebarea…" />

  return (
    <div data-testid="retry-panel" className="space-y-3 rounded-lg border bg-muted/30 p-3">
      {result?.learned && <Confetti />}
      {question.type === 'SINGLE_CHOICE' && (
        <div role="radiogroup" aria-label="Variantele" className="space-y-2">
          {question.options.map((o, i) => {
            const right = !!result && o.id === result.correctOptionId
            const wrong = !!result && o.id === selected && !result.correct
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-label={`Varianta ${letterOf(i)}`}
                aria-checked={selected === o.id}
                disabled={!!result || busy}
                onClick={() => setSelected(o.id)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-xl border bg-background p-2.5 text-left transition-[background-color,border-color,box-shadow] duration-150',
                  optionStateClass(right ? 'right' : wrong ? 'wrong' : selected === o.id ? 'picked' : 'idle', !result),
                )}
              >
                <span className="font-semibold">{letterOf(i)}.</span>
                <MathContent inline>{o.text}</MathContent>
                {(right || wrong) && <OptionVerdict right={right} />}
              </button>
            )
          })}
          {!result && (
            <Button disabled={selected === null || busy} onClick={() => selected !== null && send({ optionId: selected })}>
              Verifică
            </Button>
          )}
        </div>
      )}

      {question.type === 'NUMERIC' && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (numeric.trim()) void send({ numeric })
          }}
        >
          <label className="text-sm" htmlFor={`retry-number-${mistakeId}`}>Răspunsul tău</label>
          <Input
            id={`retry-number-${mistakeId}`}
            value={numeric}
            disabled={!!result || busy}
            onChange={(e) => setNumeric(e.target.value)}
            className="w-40"
            inputMode="decimal"
          />
          {!result && <Button type="submit" disabled={!numeric.trim() || busy}>Verifică</Button>}
        </form>
      )}

      {question.type === 'OPEN' && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Rezolv-o pe o foaie, apoi compar-o cu baremul și spune cum ți-a ieșit.
          </p>
          {!showBarem ? (
            <Button variant="outline" onClick={() => setShowBarem(true)}>Arată baremul</Button>
          ) : (
            <div className="space-y-2 rounded-md border bg-background p-2" data-testid="retry-barem">
              {question.solution && <MathContent>{question.solution}</MathContent>}
              {question.parts.map((p) => (
                <div key={p.id} className="text-sm">
                  <span className="font-semibold">{p.label}) ({p.points}p)</span>{' '}
                  {p.solution && <MathContent inline>{p.solution}</MathContent>}
                </div>
              ))}
              {!result && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Cum ți-a ieșit">
                  {SELF_GRADES.map((g) => (
                    <Button
                      key={g.value}
                      variant={g.value === 'CORRECT' ? 'default' : 'outline'}
                      disabled={busy}
                      onClick={() => send({ selfGrade: g.value })}
                    >
                      {g.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {result && (
        <VerdictPanel
          testId="retry-result"
          right={result.correct}
          title={result.correct
            ? result.learned
              ? 'Corect! Greșeala e învățată.'
              : `Corect! ${result.correctStreak} din 2 — mai rezolv-o o dată, altă zi.`
            : 'Încă nu. Uită-te la rezolvare și încearcă altă dată.'}
        >
          {result.correctNumeric && <p>Răspunsul corect: <MathContent inline>{result.correctNumeric}</MathContent></p>}
          {question.type !== 'OPEN' && result.solution && <Solution text={result.solution} />}
          <VideoLink videoId={result.videoId} />
        </VerdictPanel>
      )}
    </div>
  )
}
