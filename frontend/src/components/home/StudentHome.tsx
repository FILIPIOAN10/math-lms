import { useEffect, useState } from 'react'
import { AnnouncementsStrip } from '@/components/Announcements'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { AssignmentsSection } from '@/components/AssignmentsSection'
import { HomeColumns, HomeEmpty, HomeSection } from '@/components/home/HomeBits'
import {
  getGamification,
  getMyAssignments,
  getMyAttempts,
  getMyEnGoal,
  getMyLatestDigest,
  getMyProgress,
  getReviewToday,
  hideChecklist,
  type Gamification,
  type MyAttemptDto,
  type WeeklyDigest,
  type ProgressPointDto,
  type ReviewToday,
  type StudentAssignment,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { scoreLine } from '@/lib/grades'
import { EmptyArt, StreakPill } from '@/components/EmptyArt'
import { GradeFigure } from '@/components/GradeFigure'
import { NewResultBadge } from '@/components/NewResultBadge'
import { latestGrade, studentFirstRunSteps, todoAssignments } from '@/lib/home'
import { FirstRunChecklist } from '@/components/home/FirstRunChecklist'
import { DailyGoalCard, NewBadges } from '@/components/Gamification'
import { digestWeekLabel, showDigestCard } from '@/lib/gamification'
import { useAuth } from '@/context/AuthContext'
import { LoadingCards } from '@/components/LoadingCards'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'
import { HeroCard } from '@/components/HeroCard'
import { getMistakeNotebook } from '@/lib/api'
import { homeMistakesLine } from '@/lib/mistakeNotebook'
import { ClockLine, ClockPill } from '@/components/TestClock'
import { clockNote, elapsedClock, runningClock } from '@/lib/countdown'
import { useNow } from '@/lib/useNow'
import { cn } from '@/lib/utils'
import { WeakSpotsSection } from '@/components/WeakSpotsSection'
import { EnPredictionCard } from '@/components/EnPredictionCard'
import { UpcomingCalendarCard } from '@/components/calendar/UpcomingCalendarCard'

interface StudentData {
  assignments: StudentAssignment[]
  attempts: MyAttemptDto[]
  progress: ProgressPointDto[]
  /** When the lists arrived: the clocks of open timed tests count down from there (see runningClock). */
  receivedAt: number
}

/** How often the clocks on the page move: minutes are all they show. */
const CLOCK_TICK_MS = 15_000

/** New grades, in one row however many there are: they are news, and must not push the homework off the screen. */
function NewGrades({ results }: { results: MyAttemptDto[] }) {
  const only = results.length === 1 ? results[0] : null
  return (
    <Card data-testid="home-new-result">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 basis-48 space-y-1">
          <p className="flex items-center gap-2">
            <NewResultBadge />
            <span className="truncate font-medium">{only ? only.quizTitle : roCount(results.length, 'notă nouă', 'note noi')}</span>
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {only
              ? only.score !== null && scoreLine(only.score, only.maxScore)
              : results.map((a) => a.quizTitle).join(' · ')}
          </p>
        </div>
        <Link to={only ? `/quizzes/attempts/${only.attemptId}/result` : '/quizzes'} className={buttonVariants({ size: 'sm' })}>
          {only ? 'Vezi rezultatul' : 'Vezi notele'}
        </Link>
      </CardContent>
    </Card>
  )
}

/** 6.1: open mistakes, one tap from the notebook; only when there are some. */
function MistakesCard({ line }: { line: string }) {
  return (
    <Card data-testid="home-mistakes">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-medium">Caietul de greșeli</p>
          <p className="text-sm text-muted-foreground">{line}</p>
        </div>
        <Link to="/caiet-greseli" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Reîncearcă-le</Link>
      </CardContent>
    </Card>
  )
}

/** 6.3: a whole EN paper with the clock running, one tap away. */
function SimulationCard() {
  return (
    <Card data-testid="home-simulation">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-medium">Simulare EN</p>
          <p className="text-sm text-muted-foreground">Un subiect întreg în 120 de minute, cu nota ca la examen.</p>
        </div>
        <Link to="/simulare" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Vezi simularea</Link>
      </CardContent>
    </Card>
  )
}

/** Monday and Tuesday: last week's summary is news, one tap away. */
function DigestCard({ digest }: { digest: WeeklyDigest }) {
  return (
    <Card data-testid="home-digest">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-medium">Săptămâna ta ({digestWeekLabel(digest.weekStart, digest.weekEnd)})</p>
          <p className="text-sm text-muted-foreground">
            {digest.quiet ? 'O săptămână liniștită. Începe azi cu câteva întrebări.'
              : `${roCount(digest.questions, 'întrebare', 'întrebări')}, ${roCount(digest.testsHandedIn, 'test predat', 'teste predate')}.`}
          </p>
        </div>
        <Link to="/saptamana" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Vezi rezumatul</Link>
      </CardContent>
    </Card>
  )
}

/** What the big card shows when no test or homework is waiting. */
type NextStep = 'review' | 'grade' | 'clear'

const HERO_BUTTON = cn(buttonVariants({ size: 'lg' }), 'bg-white px-5 text-primary hover:bg-white/90')

function ReviewHero({ review }: { review: ReviewToday }) {
  return (
    <HeroCard
      testId="home-review"
      kicker="Recapitularea de azi"
      title={`${roCount(review.remainingToday, 'întrebare', 'întrebări')} de recapitulat azi`}
      meta={review.streak > 0
        ? <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>
        : <span>Câteva minute, ca să nu uiți ce ai învățat.</span>}
      action={<Link to="/review" className={HERO_BUTTON}>Începe recapitularea</Link>}
    />
  )
}

/** New grades as the big card: one opens its result, several lead to the list. */
function NewGradesHero({ results }: { results: MyAttemptDto[] }) {
  const only = results.length === 1 ? results[0] : null
  return (
    <HeroCard
      testId="home-new-result"
      kicker={only ? 'Notă nouă' : 'Note noi'}
      title={only ? only.quizTitle : roCount(results.length, 'notă nouă', 'note noi')}
      meta={<span className="min-w-0 truncate">
        {only ? only.score !== null && scoreLine(only.score, only.maxScore) : results.map((a) => a.quizTitle).join(' · ')}
      </span>}
      action={
        <Link to={only ? `/quizzes/attempts/${only.attemptId}/result` : '/quizzes'} className={HERO_BUTTON}>
          {only ? 'Vezi rezultatul' : 'Vezi notele'}
        </Link>
      }
    />
  )
}

/** Nothing waits: say so plainly, keep the streak in sight, and leave one way to keep going. */
function AllClearHero({ review }: { review: ReviewToday | null }) {
  const reviewDone = review !== null && review.totalCards > 0 && review.remainingToday === 0
  return (
    <HeroCard
      testId="home-all-clear"
      kicker="Totul e la zi"
      title="Nicio temă de făcut acum. 🎉"
      meta={<>
        {reviewDone && <span>Și recapitularea de azi e gata.</span>}
        {review && review.streak > 0 && <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>}
      </>}
      action={<Link to="/quizzes" className={HERO_BUTTON}>Vezi toate testele</Link>}
    />
  )
}

/**
 * The student's start page answers "what do I do now?": a timed test they left while its clock runs comes first (it
 * hands itself in when the time is up), then homework still to hand in (soonest first), tests started and not handed
 * in. With none of those the big card is today's review, else a new grade, else "Totul e la zi". Then any new grades,
 * how the last graded test went and how many wait for the teacher.
 */
export function StudentHome() {
  // Shown at once on the way back to the home page, then refreshed (lib/useCached). `receivedAt` travels with the
  // data, so an open timed test's clock still counts from the server's time of that answer.
  const cached = useCached('home:student', async (): Promise<StudentData> => {
    const [assignments, attempts, progress] = await Promise.all([getMyAssignments(), getMyAttempts(), getMyProgress()])
    return { assignments, attempts, progress, receivedAt: elapsedClock() }
  })
  const data = cached.data
  const error = cached.error ? errorMessage(cached.error) : null
  const [review, setReview] = useState<ReviewToday | null>(null)
  // Until the review has answered, the big card waits: "Totul e la zi" must not flash before "6 întrebări azi".
  const [reviewSettled, setReviewSettled] = useState(false)
  useNow(CLOCK_TICK_MS) // re-render once a tick: the clocks read elapsedClock()
  const { user } = useAuth()
  // B and C: the badges and daily goal, the EN target (for "Primii pași"), last week's summary. All extras: the page
  // works without them.
  const [game, setGame] = useState<Gamification | null>(null)
  const [enGoalSet, setEnGoalSet] = useState<boolean | null>(null)
  const [digest, setDigest] = useState<WeeklyDigest | null>(null)
  const [mistakesLine, setMistakesLine] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getGamification().then((g) => !cancelled && setGame(g)).catch(() => undefined)
    getMyEnGoal().then((g) => !cancelled && setEnGoalSet(g.target !== null)).catch(() => undefined)
    getMistakeNotebook('open').then((n) => !cancelled && setMistakesLine(homeMistakesLine(n))).catch(() => undefined)
    if (showDigestCard()) getMyLatestDigest().then((d) => !cancelled && setDigest(d)).catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getReviewToday()
      .then((r) => !cancelled && setReview(r))
      .catch(() => undefined) // the home still works without the review card
      .finally(() => !cancelled && setReviewSettled(true))
    return () => {
      cancelled = true
    }
  }, [])

  if (!data) return error ? <ErrorState message={error} /> : <LoadingCards />

  const todo = todoAssignments(data.assignments)
  const homeworkQuizIds = new Set(todo.map((a) => a.quizId))
  // Seconds left on every open timed test: its clock kept running while the student was away.
  const clocks = new Map(
    data.attempts.flatMap((a) => {
      const left = runningClock(a, data.receivedAt, elapsedClock())
      return left === null ? [] : [[a.attemptId, left] as const]
    }),
  )
  // Homework in progress already has its own "Continuă"; practice sessions are not something left unfinished.
  const started = data.attempts.filter(
    (a) => a.mode === 'TEST' && a.status === 'IN_PROGRESS' && !homeworkQuizIds.has(a.quizId),
  )
  // A test that is not homework, with its clock running: it leads the page, the soonest to run out as the big card.
  const runningElsewhere = started
    .filter((a) => (clocks.get(a.attemptId) ?? 0) > 0)
    .sort((x, y) => clocks.get(x.attemptId)! - clocks.get(y.attemptId)!)
  const startedRest = started.filter((a) => !runningElsewhere.includes(a))
  const awaiting = data.attempts.filter((a) => a.mode === 'TEST' && a.status === 'SUBMITTED').length
  const last = latestGrade(data.progress)

  const newResults = data.attempts.filter((a) => a.newResult)
  const nothingToDo = todo.length === 0 && started.length === 0
  // With no test or homework waiting, the big card is the next best thing to do: today's review, then a new grade,
  // and when even those are done, the good news itself.
  const hero: NextStep | null = !nothingToDo || !reviewSettled ? null
    : review && review.remainingToday > 0 ? 'review'
      : newResults.length > 0 ? 'grade' : 'clear'
  // A1: "Primii pași", ticked off by the student's own data; shown once everything it needs has answered.
  const firstRun = game && enGoalSet !== null && reviewSettled ? studentFirstRunSteps({
    handedIn: data.attempts.some((a) => a.mode === 'TEST' && (a.status === 'SUBMITTED' || a.status === 'GRADED')),
    reviewed: review !== null && (review.doneToday > 0 || review.streak > 0 || review.mastered > 0),
    dailyGoalSet: game.dailyGoal !== null,
    enGoalSet,
  }) : null

  return (
    <HomeColumns
      main={
        <>
      {cached.stale && <StaleNote onRetry={() => void cached.reload()} />}
      <AnnouncementsStrip role="STUDENT" />
      {game && <NewBadges badges={game.badges} />}
      {firstRun && (
        <FirstRunChecklist
          steps={firstRun}
          hidden={user?.checklistHidden === true}
          onHide={() => hideChecklist().catch(() => undefined)}
          doneText="Ai făcut primul test, prima recapitulare și ți-ai ales obiectivele."
          storageKey=":student"
        />
      )}
      {digest && <DigestCard digest={digest} />}
      {mistakesLine && <MistakesCard line={mistakesLine} />}
      <SimulationCard />
      {runningElsewhere.map((a, i) => {
        const left = clocks.get(a.attemptId)!
        const go = (
          <Link
            to={`/quizzes/${a.quizId}/take`}
            className={cn(buttonVariants({ size: i === 0 ? 'lg' : 'sm' }), i === 0 && 'bg-white px-5 text-primary hover:bg-white/90')}
          >
            Continuă
          </Link>
        )
        return i === 0 ? (
          <HeroCard
            key={a.attemptId}
            testId="running-test"
            kicker="Test început"
            title={a.quizTitle}
            meta={<ClockPill seconds={left} />}
            note={clockNote(left)}
            action={go}
          />
        ) : (
          <Card key={a.attemptId}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-medium">{a.quizTitle}</p>
                <p className="text-sm"><ClockLine seconds={left} /></p>
              </div>
              {go}
            </CardContent>
          </Card>
        )
      })}
      {hero === 'review' && review && <ReviewHero review={review} />}
      {hero === 'grade' && <NewGradesHero results={newResults} />}
      {hero === 'clear' && <AllClearHero review={review} />}
      {todo.length > 0 ? (
        <AssignmentsSection assignments={todo} title="De făcut" hero={runningElsewhere.length === 0} clocks={clocks} />
      ) : !nothingToDo && (
        <HomeSection title="De făcut">
          <HomeEmpty
            symbol="Σ"
            action={
              <Link to="/quizzes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Vezi toate testele
              </Link>
            }
          >
            Nicio temă de făcut acum. 🎉
          </HomeEmpty>
        </HomeSection>
      )}
      {startedRest.length > 0 && (
        <HomeSection title="Teste începute">
          {startedRest.map((a) => {
            const left = clocks.get(a.attemptId) // here only untimed, or a clock already at zero
            return (
              <Card key={a.attemptId}>
                <CardContent className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.quizTitle}</p>
                    <p className="text-sm text-muted-foreground">
                      {left !== undefined ? <ClockLine seconds={left} /> : <>Început: {formatDate(a.startedAt)}</>}
                    </p>
                  </div>
                  {left !== 0 && (
                    <Link to={`/quizzes/${a.quizId}/take`} className={buttonVariants({ size: 'sm' })}>
                      Continuă
                    </Link>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </HomeSection>
      )}
      {newResults.length > 0 && hero !== 'grade' && <NewGrades results={newResults} />}
        </>
      }
      side={
        <>
      {game && <DailyGoalCard goal={game.dailyGoal} onChange={(dailyGoal) => setGame({ ...game, dailyGoal })} />}
      <UpcomingCalendarCard />
      <EnPredictionCard />
      {review && review.totalCards > 0 && hero !== 'review' && (
        <HomeSection title="Recapitulare">
          <Card data-testid="home-review">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
              {review.remainingToday > 0 ? (
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{roCount(review.remainingToday, 'întrebare', 'întrebări')} de recapitulat azi</span>
                  {review.streak > 0 && <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>}
                </p>
              ) : (
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-success-foreground">Gata pe azi ✓</span>
                  {review.streak > 0 && <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>}
                </p>
              )}
              {review.remainingToday > 0 && (
                <Link to="/review" className={buttonVariants({ size: 'sm' })}>Începe recapitularea</Link>
              )}
            </CardContent>
          </Card>
        </HomeSection>
      )}
      <WeakSpotsSection />
      <HomeSection
        title="Rezultate"
        action={
          <Link to="/progress" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Vezi progresul
          </Link>
        }
      >
        {/* Nothing waiting is a quiet line under the grade, not a card with a big 0 next to it. */}
        <div className={awaiting > 0 ? 'grid gap-3 sm:grid-cols-[2fr_1fr]' : 'space-y-2'}>
          <Card data-testid="latest-grade">
            <CardContent className="space-y-1 py-4">
              <p className="text-xs font-medium text-muted-foreground">Ultima notă</p>
              {last ? (
                <>
                  <GradeFigure score={last.score} maxScore={last.maxScore} />
                  <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span className="min-w-0 truncate">
                      {last.quizTitle} · {formatDate(last.submittedAt)}
                    </span>
                    <Link
                      to={`/quizzes/attempts/${last.attemptId}/result`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      Vezi rezultatul
                    </Link>
                  </p>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  {/* The plain x², not a number: anything numeric in this spot reads as a grade. */}
                  <EmptyArt />
                  <p className="text-sm text-muted-foreground">Nicio notă încă. Apare după primul test corectat.</p>
                </div>
              )}
            </CardContent>
          </Card>
          {awaiting > 0 ? (
            <Card>
              <CardContent className="space-y-1 py-4">
                <p className="text-xs font-medium text-muted-foreground">În corectare</p>
                <p data-testid="awaiting-grading" className="text-3xl font-semibold">{awaiting}</p>
                <p className="text-sm text-muted-foreground">Le corectează profesorul.</p>
              </CardContent>
            </Card>
          ) : (
            <p className="text-sm text-muted-foreground">Nimic nu așteaptă corectura.</p>
          )}
        </div>
      </HomeSection>
        </>
      }
    />
  )
}
