import { Page } from '@/components/Page'
import { GoalProgressBar } from '@/components/Gamification'
import { useState } from 'react'
import { Flame } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DailyProblem } from '@/components/DailyProblem'
import { EmptyArt } from '@/components/EmptyArt'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { RevisionNote } from '@/components/RevisionNote'
import { PageHeader } from '@/components/PageHeader'
import { PracticeQuestionCard } from '@/components/PracticeQuestionCard'
import { ConfidenceTap } from '@/components/ConfidenceTap'
import {
  answerReview,
  answerReviewExtra,
  getReviewExtra,
  type Confidence,
  type ReviewQuestion,
  type ReviewResult,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { calibrationLine } from '@/lib/confidence'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { StaleNote } from '@/components/StaleNote'
import { PageRetryContext } from '@/lib/pageRetry'
import { useDailyProblem, useGamification, useReviewSession } from '@/lib/queries'

/** "12 oct." from the server's "2026-10-12" (a calendar day, not an instant: no time-zone shift). */
function shortDay(isoDay: string): string {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })
}

function whereNext(result: ReviewResult): string {
  return `Revine pe ${shortDay(result.nextDueOn)}`
}

/**
 * The daily review (E4, Leitner boxes): one question at a time from today's queue - the multiple-choice questions the
 * student answered before, those answered wrong coming back sooner. Check → the verdict, the explanation and which box
 * the question moves to → next. At most 10 a day; when they are done, "Gata pe azi" - and "Încă 5" for whoever wants to
 * keep going: more of their own questions, the weakest first, checked but not stored (no box moves, the plan stays, and
 * the daily goal does not count them - the page says so, and counts them apart for this visit). When there is one, the
 * day ends with „Problema zilei”, a problem solved on paper.
 *
 * A load that fails with nothing on screen yet takes the page (with "Reîncearcă", here, without reloading the app); a
 * later refresh that fails keeps what is shown, with a note and "Încearcă din nou".
 */
export function ReviewPage() {
  // today's queue: a session, read when the page opens and again only when it asks (the end of the queue, an answer
  // the server refused); never under the student between two questions
  const session = useReviewSession()
  const today = session.data ?? null
  // shown once the try is over: "Reîncearcă" brings back the loading cards meanwhile
  const loadError = session.error && !session.isFetching ? errorMessage(session.error) : null
  // "Încă 5": the extra batch being answered (null = today's queue), the ids already shown, none left to show.
  const [extra, setExtra] = useState<ReviewQuestion[] | null>(null)
  const [seen, setSeen] = useState<number[]>([])
  const [exhausted, setExhausted] = useState(false)
  // How many extra questions were checked in this visit: not stored anywhere, but worth a word on "Gata pe azi".
  const [extraAnswered, setExtraAnswered] = useState(0)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  // "Cât de bine o știi?" for the question on screen: belongs to it alone, so it is cleared with the pick.
  const [confidence, setConfidence] = useState<Confidence | null>(null)
  const [result, setResult] = useState<ReviewResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // B4: the daily goal's bar, re-read after each stored answer; absent while none is picked (or it cannot load).
  const gamification = useGamification()
  const goal = gamification.data?.dailyGoal ?? null
  const refreshGoal = () => void gamification.refetch()
  // The last step: one problem on paper, once today's grile are done.
  const daily = useDailyProblem(today !== null && today.questions.length === 0)
  const [problemDone, setProblemDone] = useState(false)
  const problem = daily.data?.problem ?? null
  const problemWaits = problem !== null && !problemDone

  /** The server's view again; the queue on screen starts over only once it has arrived (a failure keeps it). */
  async function load() {
    const fresh = await session.refetch()
    if (!fresh.isSuccess) return
    setExtra(null)
    setIndex(0)
    setSelected(null)
    setConfidence(null)
    setResult(null)
  }
  const retry = () => void load()

  const questions = extra ?? today?.questions ?? []
  const question = questions[index] ?? null
  const isLast = index === questions.length - 1

  async function check() {
    if (!question || selected === null) return
    setBusy(true)
    setError(null)
    try {
      // "Încă 5" stores nothing, so it is not asked how sure either.
      setResult(extra
        ? await answerReviewExtra(question.itemId, selected)
        : await answerReview(question.itemId, selected, confidence))
      if (extra) setExtraAnswered((n) => n + 1)
      else refreshGoal() // "Încă 5" stores nothing, so it does not count either
    } catch (e) {
      setError(errorMessage(e))
      void load() // the queue changed under us (another tab, a new day): start again from the server's view
    } finally {
      setBusy(false)
    }
  }

  async function loadExtra() {
    setBusy(true)
    setError(null)
    try {
      const batch = await getReviewExtra(seen)
      if (batch.length === 0) {
        setExhausted(true)
        return
      }
      setSeen((s) => [...s, ...batch.map((q) => q.itemId)])
      setExtra(batch)
      setIndex(0)
      setSelected(null)
      setConfidence(null)
      setResult(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function next() {
    if (isLast) {
      if (extra) {
        setExtra([]) // back to "Gata pe azi", with "Încă 5" for the next batch
        setIndex(0)
        setResult(null)
        return
      }
      void load() // the fresh counts: done today, the streak
      return
    }
    setIndex((i) => i + 1)
    setSelected(null)
    setConfidence(null)
    setResult(null)
    setError(null)
  }

  const answeredHere = today && !extra ? index + (result ? 1 : 0) : 0
  const total = today ? today.doneToday + today.remainingToday : 0
  const finished = today !== null && questions.length === 0
  const calibration = calibrationLine(today?.calibration)

  return (
    <Page width="read">
      <PageHeader
        title="Recapitulare"
        breadcrumbs={[{ label: 'Exersez', to: '/exersez' }, { label: 'Recapitulare' }]}
        description="Câte puțin în fiecare zi: întrebările greșite revin a doua zi, cele știute tot mai rar (după 3, 7, 14, 30 de zile)."
      />
      {loadError && !today && (
        <PageRetryContext.Provider value={retry}>
          <ErrorState message={loadError} />
        </PageRetryContext.Provider>
      )}
      {loadError && today && <StaleNote onRetry={retry} />}
      {!today && !loadError && <LoadingCards />}

      {goal && <GoalProgressBar goal={goal} />}
      {extra !== null && extra.length > 0 && (
        <p data-testid="review-extra-note" className="text-sm text-muted-foreground">
          Exersare în plus: nu intră în obiectivul zilnic și nu mută întrebările în recapitulare.
        </p>
      )}
      {today && (
        <p data-testid="review-stats" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>
            Azi: <span className="font-medium text-foreground">{today.doneToday + answeredHere} / {total}</span>
          </span>
          <span>
            Seria: <span className="font-medium text-foreground">{roCount(today.streak, 'zi', 'zile')}</span>
            {today.streak > 0 && <Flame aria-hidden="true" className="ml-1 inline size-3.5 text-warm" fill="currentColor" />}
          </span>
          <span>
            Stăpânite: <span className="font-medium text-foreground">{today.mastered} din {today.totalCards}</span>
          </span>
        </p>
      )}
      {calibration && (
        <p data-testid="review-calibration" className="text-sm text-muted-foreground">{calibration}</p>
      )}

      {finished && daily.isLoading && <LoadingCards />}
      {problem && (
        <div hidden={!finished}> {/* its ticks stay while "Încă 5" is on screen */}
          <DailyProblem key={problem.id} problem={problem} onDone={() => { setProblemDone(true); refreshGoal() }} />
        </div>
      )}
      {finished && daily.isError && !daily.isFetching && (
        <p role="status" data-testid="daily-problem-failed" className="text-sm text-muted-foreground">
          Problema zilei nu s-a încărcat.{' '}
          <button type="button" className="underline hover:text-foreground" onClick={() => void daily.refetch()}>
            Încearcă din nou
          </button>
        </p>
      )}

      {finished && today && !daily.isLoading && (
        <Card>
          <CardContent className="flex flex-col items-center space-y-3 py-6 text-center">
            <EmptyArt symbol={today.totalCards === 0 ? '↻' : '✓'} />
            {problemWaits ? (
              <p className="text-muted-foreground">
                {today.doneToday > 0 ? 'Grilele de azi sunt gata! 🎉' : 'Azi nu ai nicio grilă de recapitulat.'} Mai ai
                problema de mai sus.
              </p>
            ) : today.doneToday > 0 || problemDone || daily.data?.doneToday ? (
              <p className="text-lg font-medium">Gata pe azi! 🎉 Revino mâine pentru următoarele.</p>
            ) : today.totalCards === 0 ? (
              <p className="text-muted-foreground">
                Încă nu ai nimic de recapitulat. Întrebările apar aici după ce exersezi sau predai un test.
              </p>
            ) : (
              <p className="text-muted-foreground">Nimic de recapitulat azi. Ești la zi!</p>
            )}
            {extraAnswered > 0 && (
              <p data-testid="review-extra-done" className="text-sm font-medium">
                Ai mai exersat {roCount(extraAnswered, 'întrebare', 'întrebări')} în plus. Bravo!
              </p>
            )}
            {today.totalCards > 0 && !exhausted && (
              <div data-testid="review-extra" className="space-y-1">
                <Button onClick={() => void loadExtra()} disabled={busy}>
                  {seen.length === 0 ? 'Încă 5 întrebări' : 'Încă 5'}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Din întrebările tale, cele mai slabe întâi. Nu intră în obiectivul zilnic și nu schimbă când revin
                  întrebările în recapitulare.
                </p>
              </div>
            )}
            {exhausted && (
              <p data-testid="review-extra-none" className="text-sm text-muted-foreground">
                Ai trecut prin toate întrebările tale. Revino mâine!
              </p>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Link to="/quizzes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Testele mele</Link>
          </CardContent>
        </Card>
      )}

      {today && question && (
        <PracticeQuestionCard
          key={question.itemId}
          name="review"
          position={index}
          total={questions.length}
          question={question}
          selected={selected}
          onSelect={setSelected}
          result={result}
          busy={busy}
          error={error}
          hideSource
          beforeCheck={extra ? undefined : (
            <ConfidenceTap value={confidence} onChange={setConfidence} disabled={busy} />
          )}
          extraFeedback={result && (
            <>
              {result.enChapter?.ready && <RevisionNote chapter={result.enChapter} newTab />}
              {!extra && result.correct && confidence === 'GUESS' && (
                <p data-testid="review-guessed" className="text-xs text-muted-foreground">
                  Ai zis că ai ghicit, așa că întrebarea rămâne în aceeași cutie și mai vine o dată.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {extra ? 'Exersare în plus: întrebarea revine în recapitulare tot când era programată.' : whereNext(result)}
              </p>
            </>
          )}
          nextLabel={isLast ? 'Termină' : 'Următoarea'}
          onCheck={check}
          onNext={next}
        />
      )}
    </Page>
  )
}
