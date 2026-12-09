import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { EmptyArt } from '@/components/EmptyArt'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { PracticeQuestionCard } from '@/components/PracticeQuestionCard'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  answerChapterPractice,
  getChapterPractice,
  markStudyPlanStep,
  type ChapterPractice,
  type ChapterPracticeResult,
} from '@/lib/api'
import { backToTest, returnLabel, returnPathOf, withReturn } from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { MINI_TEST_STEP, PLAN_PATH, PRACTICE_ROUND_SIZE, STEP_PARAM, isMiniTest, miniTestPass, practiceRounds } from '@/lib/studyPlan'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * Practising one EN chapter, from its page: up to five grile linked to it, the ones the student got wrong last time
 * first, each checked at once with the solution - the "practice this unit" step after reading the theory. Only
 * questions whose answers the student may already see (handed-in tests, tests open for practice); nothing is graded.
 * <p>
 * With `?pas=mini-test` the same round is the plan's mini test: it is passed with at least 4 in 5 right. Two rounds of
 * practice, each with the next grile (one round when they all fit in it), tick the plan's practice step; a mini test
 * passed ticks the chapter. Opened from the plan, the end of a round says what comes next there and leads back to it.
 */
export function ChapterPracticePage() {
  const chapterId = Number(useParams<{ id: string }>().id)
  const [search] = useSearchParams()
  const miniTest = isMiniTest(search)
  // Another chapter, or the practice turning into the mini test: a new start, not the rounds of the page left behind.
  return <ChapterPractice key={`${chapterId}:${miniTest}`} chapterId={chapterId} miniTest={miniTest}
                          back={returnPathOf(search)} />
}

function ChapterPractice({ chapterId, miniTest, back }: { chapterId: number; miniTest: boolean; back: string | null }) {
  const navigate = useNavigate()
  // Came from a test through the lesson, or from the plan: the way back stays on this page too.
  const fromPlan = back !== null && back.startsWith(PLAN_PATH)
  const [practice, setPractice] = useState<ChapterPractice | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [result, setResult] = useState<ChapterPracticeResult | null>(null)
  const [right, setRight] = useState(0)
  const [finished, setFinished] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Rounds finished on this visit: the plan's practice step is two of them, or one (practiceRounds).
  const [rounds, setRounds] = useState(0)
  usePageTitle(practice ? `${miniTest ? 'Mini-test' : 'Exersează'} ${practice.code}` : 'Exersează capitolul')

  // Each new round asks the server for the next grile of the chapter, not the same five again.
  const [round, setRound] = useState(0)

  useEffect(() => {
    let cancelled = false
    getChapterPractice(chapterId, round)
      .then((p) => !cancelled && setPractice(p))
      .catch((e) => !cancelled && setLoadError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [chapterId, round])

  function again() {
    setPractice(null)
    setLoadError(null)
    setIndex(0)
    setSelected(null)
    setResult(null)
    setRight(0)
    setFinished(false)
    setRound((r) => r + 1)
  }

  const question = practice && !finished ? practice.questions[index] ?? null : null
  const isLast = practice !== null && index === practice.questions.length - 1
  const chapterHref = withReturn(`/capitole/${chapterId}`, back)
  const practiceHref = withReturn(`/capitole/${chapterId}/exersare`, back)
  const miniTestHref = withReturn(`/capitole/${chapterId}/exersare?${STEP_PARAM}=${MINI_TEST_STEP}`, back)
  const total = practice?.questions.length ?? 0
  const pass = miniTestPass(total)
  const passed = miniTest && finished && right >= pass
  const roundsNeeded = practiceRounds(practice?.available ?? 0)
  // The mini test after the practice: one round, so at most five of the chapter's grile.
  const miniTestSize = Math.min(practice?.available ?? 0, PRACTICE_ROUND_SIZE)

  async function check() {
    if (!question || selected === null) return
    setBusy(true)
    setError(null)
    try {
      const checked = await answerChapterPractice(chapterId, question.itemId, selected)
      setResult(checked)
      if (checked.correct) setRight((r) => r + 1)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  /** The round is over: the plan hears of a practice step done (its rounds all done) or a mini test passed. */
  function finishRound() {
    setFinished(true)
    const done = rounds + 1
    setRounds(done)
    if (miniTest ? right >= pass : done >= roundsNeeded) {
      // Nothing to show if it fails: the round itself is done all the same, the plan just does not tick it.
      markStudyPlanStep(chapterId, miniTest ? 'MINI_TEST' : 'PRACTICE').catch(() => undefined)
    }
  }

  function next() {
    if (isLast) {
      finishRound()
      return
    }
    setIndex((i) => i + 1)
    setSelected(null)
    setResult(null)
    setError(null)
  }

  const title = practice
    ? `${miniTest ? 'Mini-test' : 'Exersează'}: ${practice.code} · ${practice.title}`
    : miniTest ? 'Mini-test' : 'Exersează capitolul'

  return (
    <Page width="read">
      <PageHeader
        title={title}
        description={miniTest
          ? 'O rundă din grilele capitolului, ca să vezi dacă l-ai stăpânit: treci cu cel puțin 4 din 5 corecte din prima. Nu se dă notă.'
          : 'Grile din testele tale despre capitolul acesta, întâi cele greșite. Nu se dă notă.'}
        breadcrumbs={[
          { label: 'Capitole EN', to: '/capitole' },
          { label: practice?.code ?? 'Capitol', to: chapterHref },
          { label: miniTest ? 'Mini-test' : 'Exersează' },
        ]}
      />
      <nav aria-label="Înapoi" className="flex flex-wrap gap-2">
        <Link to={chapterHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          ← Înapoi la lecție
        </Link>
        {back && (
          <Button variant="outline" size="sm" onClick={() => backToTest(back, navigate)} data-testid="back-to-test">
            ← {returnLabel(back)}
          </Button>
        )}
      </nav>
      {loadError && <ErrorState message={loadError} />}
      {!practice && !loadError && <LoadingCards />}
      {miniTest && question && (
        <p data-testid="mini-test-goal" className="text-sm text-muted-foreground">
          Ca să treci: cel puțin {pass} din {total} corecte din prima. Până acum: {right}.
        </p>
      )}

      {practice && practice.questions.length === 0 && (
        <Card data-testid="practice-empty">
          <CardContent className="flex flex-col items-center space-y-3 py-6 text-center">
            <EmptyArt symbol="?" />
            <p className="text-muted-foreground">
              Încă nu sunt grile din capitolul acesta pe care să le poți exersa. Apar aici după ce predai un test cu
              întrebări din el, sau când profesorul deschide un test pentru exersare.
            </p>
            <Link to={chapterHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Înapoi la capitol
            </Link>
          </CardContent>
        </Card>
      )}

      {practice && finished && miniTest && (
        <Card data-testid="mini-test-done">
          <CardContent className="flex flex-col items-center space-y-3 py-6 text-center">
            <p className="text-lg font-medium">
              {passed ? `Mini-test trecut: ${right} din ${total} corecte.` : `${right} din ${total} corecte: pentru mini-test îți trebuie cel puțin ${pass}.`}
            </p>
            <p className="text-sm text-muted-foreground">
              {passed
                ? fromPlan ? 'Capitolul e bifat în plan. Bravo!' : 'Bravo! Capitolul pare stăpânit.'
                : 'Mai exersează o rundă, apoi încearcă din nou: la exersare, întâi vin cele greșite.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {passed ? (
                back ? (
                  <Button onClick={() => backToTest(back, navigate)}>{returnLabel(back)}</Button>
                ) : (
                  <Link to={chapterHref} className={buttonVariants()}>Înapoi la capitol</Link>
                )
              ) : (
                <>
                  <Link to={practiceHref} className={buttonVariants()}>Exersează</Link>
                  <Button variant="outline" onClick={again}>Încearcă din nou</Button>
                  {back && (
                    <Button variant="outline" onClick={() => backToTest(back, navigate)}>
                      {returnLabel(back)}
                    </Button>
                  )}
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {practice && finished && !miniTest && (
        <Card data-testid="practice-done">
          <CardContent className="flex flex-col items-center space-y-3 py-6 text-center">
            <p className="text-lg font-medium">
              Ai răspuns corect la {right} din {practice.questions.length}.
            </p>
            <p className="text-sm text-muted-foreground">
              {right === practice.questions.length
                ? 'Foarte bine! Capitolul pare stăpânit.'
                : 'Recitește teoria și modelele rezolvate, apoi încearcă din nou: întâi vin cele greșite.'}
            </p>
            {fromPlan && (
              <p data-testid="practice-plan-step" className="text-sm font-medium">
                {rounds >= roundsNeeded
                  ? `Exersarea din plan e gata. Urmează mini-testul: o rundă, cel puțin ${miniTestPass(miniTestSize)} din ${miniTestSize} corecte.`
                  : 'Încă o rundă și exersarea din plan e gata.'}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              {fromPlan && rounds >= roundsNeeded ? (
                <>
                  <Link to={miniTestHref} className={buttonVariants()}>Începe mini-testul</Link>
                  <Button variant="outline" onClick={again}>Încă o dată</Button>
                </>
              ) : (
                <Button onClick={again}>{fromPlan ? 'Încă o rundă' : 'Încă o dată'}</Button>
              )}
              <Link to={chapterHref} className={buttonVariants({ variant: 'outline' })}>
                Înapoi la capitol
              </Link>
              {back && (
                <Button variant="outline" onClick={() => backToTest(back, navigate)}>
                  {returnLabel(back)}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {question && practice && (
        <PracticeQuestionCard
          key={question.itemId}
          name="practice"
          position={index}
          total={practice.questions.length}
          question={question}
          selected={selected}
          onSelect={setSelected}
          result={result}
          busy={busy}
          error={error}
          nextLabel={isLast ? 'Vezi cum ai mers' : 'Următoarea'}
          onCheck={check}
          onNext={next}
        />
      )}
    </Page>
  )
}
