import { useEffect, useRef, useState } from 'react'
import { Hints } from '@/components/Hints'
import { VideoLink } from '@/components/VideoLink'
import { MathContent } from '@/components/MathContent'
import { QuestionImage, ZoomableImage } from '@/components/QuestionImage'
import { RevisionNote } from '@/components/RevisionNote'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { VerdictPanel } from '@/components/VerdictPanel'
import { dailyProblemImageUrl, finishDailyProblem, type DailyProblem as Problem, type SelfGrade } from '@/lib/api'
import { tickSteps } from '@/lib/baremSteps'
import { errorMessage } from '@/lib/errors'
import { readingTextClass } from '@/lib/formClasses'
import { roCount } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * „Problema zilei”: the review asks only grile, so it ends with one problem solved on paper. The student opens the barem
 * and ticks the steps they have; all of them = done, otherwise the problem comes back in a week. The ticks stay on this
 * page: only how it went is sent, and it enters no grade.
 */
export function DailyProblem({ problem, onDone }: { problem: Problem; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set())
  const [result, setResult] = useState<SelfGrade | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const baremTitle = useRef<HTMLHeadingElement>(null)
  // "Arată baremul" is gone once pressed: whoever uses the keyboard goes on from the barem
  useEffect(() => {
    if (open) baremTitle.current?.focus()
  }, [open])

  // what the requirements share comes first, then each requirement's own steps
  const groups = [
    { label: null, steps: tickSteps(problem.solution, problem.points) },
    ...problem.parts.map((part) => ({ label: part.label, steps: tickSteps(part.solution, part.points) })),
  ].filter((group) => group.steps.length > 0)
  const steps = groups.flatMap((group) => group.steps)
  const stepsBefore = (g: number) => groups.slice(0, g).reduce((sum, group) => sum + group.steps.length, 0)
  const all = ticked.size === steps.length
  const outcome: SelfGrade = all ? 'CORRECT' : ticked.size > 0 ? 'PARTIAL' : 'WRONG'
  const pointsOf = (chosen: typeof steps) => chosen.reduce((sum, step) => sum + (step.points ?? 0), 0)
  const score = steps.every((step) => step.points !== null)
    ? `${pointsOf(steps.filter((_, i) => ticked.has(i)))} p din ${pointsOf(steps)}`
    : `${ticked.size} din ${roCount(steps.length, 'pas', 'pași')}`

  function tick(index: number, on: boolean) {
    setTicked((before) => {
      const after = new Set(before)
      if (on) after.add(index)
      else after.delete(index)
      return after
    })
  }

  async function finish() {
    setBusy(true)
    setError(null)
    try {
      await finishDailyProblem(problem.id, outcome)
      setResult(outcome)
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-testid="daily-problem">
      <CardContent className={cn('space-y-4 py-5', readingTextClass)}>
        <div>
          <h2 className="text-lg font-semibold">Problema zilei</h2>
          {/* like a grilă's test: the chapter names the method, so it waits for the barem */}
          {open && problem.chapter && (
            <p className="text-xs text-muted-foreground">{problem.chapter.code} {problem.chapter.title}</p>
          )}
          {problem.again && !result && (
            <p className="text-sm text-muted-foreground">Ai mai întâlnit-o și nu ți-a ieșit toată. Încearc-o din nou!</p>
          )}
        </div>

        <MathContent speakable large className="whitespace-pre-line">{problem.statement}</MathContent>
        {problem.points !== null && <p className="text-sm text-muted-foreground">{problem.points} p</p>}
        {problem.itemId !== null ? (
          <QuestionImage itemId={problem.itemId} image={problem.image} />
        ) : problem.image && (
          <ZoomableImage src={dailyProblemImageUrl(problem.id, problem.image)} alt="Desenul problemei" testId="question-image" />
        )}
        {problem.parts.map((part) => (
          <div key={part.label} className="flex gap-2">
            <span className="shrink-0 font-semibold">
              {part.label}){part.points !== null && <span className="font-normal text-muted-foreground"> ({part.points} p)</span>}
            </span>
            <MathContent large className="min-w-0 flex-1">{part.statement}</MathContent>
          </div>
        ))}

        {!open ? (
          <>
            <Hints hints={problem.hints} testId="daily-problem-hints" />
            <p className="text-sm text-muted-foreground">Rezolv-o pe o foaie, apoi compar-o cu baremul.</p>
            <Button onClick={() => setOpen(true)}>Arată baremul</Button>
          </>
        ) : (
          <section aria-labelledby="daily-barem" className="space-y-3 rounded-xl border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="daily-barem" ref={baremTitle} tabIndex={-1} className="font-semibold outline-none">Baremul</h3>
              {!result && steps.length > 1 && !all && (
                <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => setTicked(new Set(steps.map((_, i) => i)))}>
                  Bifează tot
                </Button>
              )}
            </div>
            {!result && (
              <p className="text-sm text-muted-foreground">
                Bifează pașii pe care îi ai pe foaie. Bifele sunt doar pentru tine, nu intră în nicio notă.
              </p>
            )}
            {groups.map((group, g) => (
              <div key={group.label ?? ''} role="group" aria-label={group.label ? `Cerința ${group.label})` : 'Rezolvarea'}>
                {group.label && <p aria-hidden="true" className="font-semibold">{group.label})</p>}
                {group.steps.map((step, s) => {
                  const i = stepsBefore(g) + s
                  return (
                    <label key={i} className={cn('flex min-h-11 items-start gap-3 rounded-lg px-1 py-2',
                      !result && !busy && 'cursor-pointer hover:bg-muted/60')}>
                      <input type="checkbox" className="mt-1.5 size-4 shrink-0 max-sm:size-5" checked={ticked.has(i)}
                        disabled={busy || result !== null} onChange={(e) => tick(i, e.target.checked)} />
                      <span className="min-w-0 flex-1">
                        <MathContent inline large>{step.text}</MathContent>
                        {step.points !== null && <span className="text-muted-foreground"> ({step.points} p)</span>}
                      </span>
                    </label>
                  )
                })}
              </div>
            ))}
            <VideoLink videoId={problem.videoId} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {!result && (
              <Button onClick={() => void finish()} disabled={busy} variant={ticked.size === 0 ? 'outline' : 'default'}>
                {all ? 'Gata, mi-a ieșit toată' : ticked.size > 0 ? `Gata, am ${score}` : 'Nu mi-a ieșit'}
              </Button>
            )}
          </section>
        )}

        {result && (
          <VerdictPanel testId="daily-problem-result" right={result === 'CORRECT'}
            title={result === 'CORRECT' ? 'Bravo, ai toți pașii!'
              : `${result === 'PARTIAL' ? `Ai ${score}.` : 'Nu-i nimic.'} Problema revine peste o săptămână.`}>
            {result !== 'CORRECT' && problem.chapter?.ready && <RevisionNote chapter={problem.chapter} newTab />}
          </VerdictPanel>
        )}
      </CardContent>
    </Card>
  )
}
