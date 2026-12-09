import { useEffect, useState, type ReactNode } from 'react'
import { Award, CalendarDays, ChevronRight, NotebookPen, Route, type LucideIcon } from 'lucide-react'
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
  getMyStudyPlan,
  getReviewToday,
  hideChecklist,
  type DailyGoal,
  type Gamification,
  type MyAttemptDto,
  type WeeklyDigest,
  type ProgressPointDto,
  type ReviewToday,
  type StudentAssignment,
  type StudyPlanItem,
} from '@/lib/api'
import { itemLink, nextStep, stepLabel } from '@/lib/studyPlan'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { scoreLine } from '@/lib/grades'
import { StreakPill } from '@/components/EmptyArt'
import { GradeFigure } from '@/components/GradeFigure'
import { NewResultBadge } from '@/components/NewResultBadge'
import { latestGrade, studentFirstRunSteps, todoAssignments } from '@/lib/home'
import { FirstRunChecklist } from '@/components/home/FirstRunChecklist'
import { DailyGoalRing, NewBadges } from '@/components/Gamification'
import { digestWeekLabel, goalLine, showDigestCard } from '@/lib/gamification'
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

/**
 * One row of "Pentru tine": an icon, what it is, one grey line, and the way in. The link is stretched over the whole row
 * (after:absolute), so a tap anywhere opens it while a screen reader still hears a short name.
 */
function ForYouRow({ icon: Icon, title, line, to, action, testId, badge }: {
  icon: LucideIcon
  title: string
  line: ReactNode
  to: string
  action: string
  testId: string
  badge?: ReactNode
}) {
  return (
    <li data-testid={testId} className="relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          {badge}
          <span className="truncate font-medium">{title}</span>
        </p>
        <p className="truncate text-sm text-muted-foreground">{line}</p>
      </div>
      <Link
        to={to}
        className="flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="max-sm:sr-only">{action}</span>
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </li>
  )
}

/**
 * "Pentru tine": the news and the extras in one card, one row each, instead of a card per item that pushes the homework
 * down. New grades (when they are not already the big card), the EN plan's next step (when it is not the big card
 * either), open mistakes, last week's summary.
 */
function ForYouCard({ newResults, planStep, digest, mistakesLine }: {
  newResults: MyAttemptDto[]
  planStep: StudyPlanItem | null
  digest: WeeklyDigest | null
  mistakesLine: string | null
}) {
  const only = newResults.length === 1 ? newResults[0] : null
  // At most two rows, in this order; nothing to say = no card at all.
  const rows = [
    newResults.length > 0 && (
      <ForYouRow key="result" testId="home-new-result" icon={Award} badge={<NewResultBadge />}
        title={only ? only.quizTitle : roCount(newResults.length, 'notă nouă', 'note noi')}
        line={only ? only.score !== null && scoreLine(only.score, only.maxScore) : newResults.map((a) => a.quizTitle).join(' · ')}
        to={only ? `/quizzes/attempts/${only.attemptId}/result` : '/quizzes'}
        action={only ? 'Vezi rezultatul' : 'Vezi notele'} />
    ),
    planStep && (
      <ForYouRow key="plan" testId="home-plan-step" icon={Route} title="Planul până la EN"
        line={'Pasul următor: ' + stepLabel(planStep)} to={itemLink(planStep)} action="Continuă" />
    ),
    mistakesLine && (
      <ForYouRow key="mistakes" testId="home-mistakes" icon={NotebookPen} title="Caietul de greșeli"
        line={mistakesLine} to="/caiet-greseli" action="Reîncearcă-le" />
    ),
    digest && (
      <ForYouRow key="digest" testId="home-digest" icon={CalendarDays}
        title={`Săptămâna ta (${digestWeekLabel(digest.weekStart, digest.weekEnd)})`}
        line={digest.quiet ? 'O săptămână liniștită. Începe azi cu câteva întrebări.'
          : `${roCount(digest.questions, 'întrebare', 'întrebări')}, ${roCount(digest.testsHandedIn, 'test predat', 'teste predate')}.`}
        to="/saptamana" action="Vezi rezumatul" />
    ),
  ].filter(Boolean).slice(0, 2)
  if (rows.length === 0) return null
  return (
    <HomeSection title="Pentru tine">
      <Card className="gap-0 py-0">
        <ul className="divide-y divide-border">{rows}</ul>
      </Card>
    </HomeSection>
  )
}

/**
 * "Azi": the day's goal as a ring, with the review streak and the badges earned beside it - the rewarding part of the
 * day in one glance. The whole card opens Progresul meu, where the goal is changed and the badges are shown.
 */
function TodayCard({ goal, streak, badges }: { goal: DailyGoal; streak: number; badges: number }) {
  return (
    <Link to="/progress" data-testid="daily-goal-line"
          className="group block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <Card className={cn('hover-lift', goal.reached && 'ring-success/40')}>
        <CardContent className="flex items-center gap-4 py-4">
          <DailyGoalRing goal={goal} size={56} decorative />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Azi</p>
            <p className="text-sm font-medium">
              {goal.reached ? 'Obiectivul de azi e atins!' : `Obiectivul zilnic: ${goalLine(goal)}`}
            </p>
            {(streak > 0 || badges > 0) && (
              <p className="flex flex-wrap items-center gap-1.5">
                {streak > 0 && <StreakPill>seria {roCount(streak, 'zi', 'zile')}</StreakPill>}
                {badges > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    <Award aria-hidden="true" className="size-3.5" />
                    {roCount(badges, 'insignă', 'insigne')}
                  </span>
                )}
              </p>
            )}
          </div>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </CardContent>
      </Card>
    </Link>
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

/**
 * Nothing waits: say so plainly, keep the streak in sight, and leave one way to keep going - the EN plan's next step
 * when there is a plan, else the tests. Without the review (`review` null: it could not be loaded) only the homework is
 * known to be done, so the card says no more than that.
 */
function AllClearHero({ review, planStep }: { review: ReviewToday | null; planStep: StudyPlanItem | null }) {
  const reviewDone = review !== null && review.totalCards > 0 && review.remainingToday === 0
  return (
    <HeroCard
      testId="home-all-clear"
      kicker={review ? 'Totul e la zi' : 'Teme'}
      title={review ? 'Nicio temă de făcut acum. 🎉' : 'Nicio temă de făcut acum.'}
      meta={<>
        {reviewDone && <span>Și recapitularea de azi e gata.</span>}
        {review && review.streak > 0 && <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>}
      </>}
      note={planStep ? 'Pasul următor din planul EN: ' + stepLabel(planStep) : undefined}
      action={planStep
        ? <Link to={itemLink(planStep)} className={HERO_BUTTON}>Continuă planul</Link>
        : <Link to="/quizzes" className={HERO_BUTTON}>Vezi toate testele</Link>}
    />
  )
}

/** The review did not load: its place says so, with a way to ask again (the rest of the page stands as loaded). */
function ReviewUnavailable({ busy, onRetry }: { busy: boolean; onRetry: () => void }) {
  return (
    <p role="status" data-testid="home-review-failed"
       className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      Recapitularea de azi nu s-a putut încărca, așa că nu știm dacă mai ai întrebări de recapitulat.{' '}
      <button type="button" disabled={busy} onClick={onRetry}
              className="font-medium text-foreground underline underline-offset-2 hover:text-primary disabled:opacity-50">
        Încearcă din nou
      </button>
    </p>
  )
}

/**
 * The student's start page answers "what do I do now?": right under the announcements, a timed test they left while its
 * clock runs (it hands itself in when the time is up), then homework still to hand in (soonest first), tests started
 * and not handed in. With none of those the big card is today's review, else a new grade, else "Totul e la zi". Then
 * "Pentru tine" (new grades, the week, mistakes, the simulation), badges and "Primii pași"; the side column has the
 * daily goal, the review, weak spots and the last grade.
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
  // The review could not be loaded: the page never reads that as "nothing to review" (ReviewUnavailable).
  const [reviewFailed, setReviewFailed] = useState(false)
  const [reviewRetrying, setReviewRetrying] = useState(false)
  useNow(CLOCK_TICK_MS) // re-render once a tick: the clocks read elapsedClock()
  const { user } = useAuth()
  // B and C: the badges and daily goal, the EN target (for "Primii pași"), last week's summary. All extras: the page
  // works without them.
  const [game, setGame] = useState<Gamification | null>(null)
  const [enGoalSet, setEnGoalSet] = useState<boolean | null>(null)
  // The EN plan's next step (null: no plan, nothing left for now, or it could not be read).
  const [planStep, setPlanStep] = useState<StudyPlanItem | null>(null)
  const [digest, setDigest] = useState<WeeklyDigest | null>(null)
  const [mistakesLine, setMistakesLine] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getGamification().then((g) => !cancelled && setGame(g)).catch(() => undefined)
    getMyEnGoal()
      .then((g) => {
        if (cancelled) return
        setEnGoalSet(g.target !== null)
        // A plan needs a target and an exam date still ahead; only then is it worth working out.
        if (g.target !== null && g.daysLeft !== null && g.daysLeft >= 0) {
          getMyStudyPlan().then((p) => !cancelled && setPlanStep(nextStep(p))).catch(() => undefined)
        }
      })
      .catch(() => undefined)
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
      .catch(() => !cancelled && setReviewFailed(true)) // the home still works without it, and says it is missing
      .finally(() => !cancelled && setReviewSettled(true))
    return () => {
      cancelled = true
    }
  }, [])

  async function retryReview() {
    setReviewRetrying(true)
    try {
      setReview(await getReviewToday())
      setReviewFailed(false)
    } catch {
      // still not there: the note stays, ready for another try
    } finally {
      setReviewRetrying(false)
    }
  }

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
  // The plan's next step comes after the urgent work: the big card when nothing else waits, else a row of "Pentru
  // tine". While the big card is still being chosen it waits, so it does not show in one place and jump to the other.
  const planInHero = hero === 'clear'
  const waitingForHero = nothingToDo && !reviewSettled
  // A1: "Primii pași", ticked off by the student's own data; shown once everything it needs has answered (a review
  // that did not load cannot say whether the first one is done).
  const firstRun = game && enGoalSet !== null && reviewSettled && !reviewFailed ? studentFirstRunSteps({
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
      {hero === 'clear' && <AllClearHero review={review} planStep={planStep} />}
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
      {reviewFailed && <ReviewUnavailable busy={reviewRetrying} onRetry={() => void retryReview()} />}
      <ForYouCard newResults={hero === 'grade' ? [] : newResults} digest={digest} mistakesLine={mistakesLine}
                  planStep={planInHero || waitingForHero ? null : planStep} />
      {game && <NewBadges badges={game.badges} />}
      {firstRun && (
        <FirstRunChecklist
          steps={firstRun}
          hidden={user?.checklistHidden === true}
          onHide={() => hideChecklist().catch(() => undefined)}
          doneText="Ai făcut primul test, prima recapitulare și ți-ai ales obiectivele."
          storageKey=":student"
          compact
        />
      )}
        </>
      }
      side={
        <>
      <UpcomingCalendarCard />
      {game?.dailyGoal && <TodayCard goal={game.dailyGoal} streak={review?.streak ?? 0} badges={game.badges.length} />}
      {review && review.remainingToday > 0 && hero !== 'review' && (
        <HomeSection title="Recapitulare">
          <Card data-testid="home-review">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{roCount(review.remainingToday, 'întrebare', 'întrebări')} de recapitulat azi</span>
                {review.streak > 0 && !game?.dailyGoal && <StreakPill>seria {roCount(review.streak, 'zi', 'zile')}</StreakPill>}
              </p>
              <Link to="/review" className={buttonVariants({ size: 'sm' })}>Începe recapitularea</Link>
            </CardContent>
          </Card>
        </HomeSection>
      )}
      {(last || awaiting > 0) && (
        <HomeSection
          title="Rezultate"
          action={
            <Link to="/progress" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              Vezi progresul
            </Link>
          }
        >
          <div className="space-y-3">
            {last && (
              <Card data-testid="latest-grade">
                <CardContent className="space-y-1 py-4">
                  <p className="text-xs font-medium text-muted-foreground">Ultima notă</p>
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
                </CardContent>
              </Card>
            )}
            {awaiting > 0 && (
              <p data-testid="awaiting-grading" className="text-sm text-muted-foreground">
                {roCount(awaiting, 'lucrare e', 'lucrări sunt')} la profesor, în corectare.
              </p>
            )}
          </div>
        </HomeSection>
      )}
        </>
      }
    />
  )
}
