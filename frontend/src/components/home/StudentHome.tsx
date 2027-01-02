import { useState } from 'react'
import { Award, CalendarDays, ClipboardList, Hourglass, RotateCcw } from 'lucide-react'
import { AnnouncementsStrip } from '@/components/Announcements'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card } from '@/components/ui/card'
import { HomeColumns, HomeRow, HomeSection } from '@/components/home/HomeBits'
import {
  hideChecklist,
  type MyAttemptDto,
  type ReviewToday,
  type StudentAssignment,
  type StudyPlanItem,
} from '@/lib/api'
import { itemLink, nextStep, stepLabel } from '@/lib/studyPlan'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatMinutes, roCount } from '@/lib/format'
import { formatGrade, romanianGrade, scoreLine } from '@/lib/grades'
import { dueCountdown } from '@/lib/assignments'
import { StreakPill } from '@/components/EmptyArt'
import { NewResultBadge } from '@/components/NewResultBadge'
import { buildQuizCards, type QuizCard } from '@/lib/quizCards'
import { latestGrade, studentFirstRunSteps, todoAssignments } from '@/lib/home'
import { FirstRunChecklist } from '@/components/home/FirstRunChecklist'
import { DailyGoalRing, NewBadges } from '@/components/Gamification'
import { goalLine } from '@/lib/gamification'
import { useAuth } from '@/context/AuthContext'
import { LoadingCards } from '@/components/LoadingCards'
import {
  useGamification,
  useMyEnGoal,
  useMyStudyPlan,
  useOfferedTests,
  useReviewToday,
  useStudentHome,
} from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'
import { EnGoalCard } from '@/components/home/EnGoalCard'
import { HeroCard } from '@/components/HeroCard'
import { ClockLine, ClockPill } from '@/components/TestClock'
import { clockNote, elapsedClock, runningClock } from '@/lib/countdown'
import { useNow } from '@/lib/useNow'
import { cn } from '@/lib/utils'
import { useWeekEvents } from '@/lib/weekEvents'

/** How often the clocks on the page move: minutes are all they show. */
const CLOCK_TICK_MS = 15_000

/** Homework and started tests listed under the big card before "Încă N de făcut". */
const ROWS_SHOWN = 3

/** One thing left to do: a homework, or a test started and not handed in. */
interface TodoItem {
  key: string
  quizId: number
  title: string
  homework: StudentAssignment | null
  startedAt: string | null
  /** Seconds left on its clock, null when none runs. At 0 the test hands itself in: nothing to open. */
  clock: number | null
}

const isStarted = (item: TodoItem) => item.homework === null || item.homework.state === 'IN_PROGRESS'

/** The big card of a homework or a started test: its clock when one runs, else the deadline. */
function TodoHero({ item, now }: { item: TodoItem; now: number }) {
  const { homework, clock } = item
  return (
    <HeroCard
      testId={homework ? 'assignment-card' : 'running-test'}
      kicker={clock !== null || !homework ? 'Test început' : 'Urmează'}
      title={item.title}
      meta={<>
        {homework && <span>{homework.schoolClassName}</span>}
        {clock !== null ? <ClockPill seconds={clock} />
          : homework?.excused ? <span>Scutită</span>
            : homework ? (
              <span className="rounded-md bg-white/15 px-2 py-0.5 font-medium text-white">
                Termen: {formatDate(homework.dueAt)} ({dueCountdown(homework.dueAt, now)})
              </span>
            ) : item.startedAt && <span>Început: {formatDate(item.startedAt)}</span>}
      </>}
      note={clock !== null ? clockNote(clock) : undefined}
      action={<Link to={`/quizzes/${item.quizId}/take`} className={HERO_BUTTON}>{isStarted(item) ? 'Continuă' : 'Începe'}</Link>}
    />
  )
}

/** The same thing as a quiet row under the big card. */
function TodoRow({ item, now }: { item: TodoItem; now: number }) {
  const { homework, clock } = item
  return (
    <HomeRow
      testId={homework ? 'assignment-card' : 'started-test'}
      icon={homework ? ClipboardList : Hourglass}
      title={item.title}
      line={clock !== null ? <ClockLine seconds={clock} />
        : homework?.excused ? 'Scutită'
          : homework ? (
            <>
              <span className={homework.overdue ? 'text-destructive' : undefined}>
                Termen {dueCountdown(homework.dueAt, now)}
              </span>
              {' · '}{homework.schoolClassName}
            </>
          ) : item.startedAt && <>Test început: {formatDate(item.startedAt)}</>}
      to={clock === 0 ? undefined : `/quizzes/${item.quizId}/take`}
      action={isStarted(item) ? 'Continuă' : 'Începe'}
    />
  )
}

/** What the big card shows when no test or homework is waiting. */
type NextStep = 'review' | 'grade' | 'tests' | 'clear'

const HERO_BUTTON = cn(buttonVariants({ size: 'lg' }), 'h-11 bg-warm px-6 text-base font-semibold text-neutral-900 hover:bg-warm/90')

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

/** How many free tests the line under "3 teste fără termen" names. */
const TEST_NAMES = 3

/** What one free test says under its name: no deadline, and its time when it has one. */
const freeTestLine = (test: QuizCard) =>
  ['Fără termen', ...(test.timeLimitMinutes === null ? [] : [formatMinutes(test.timeLimitMinutes)])].join(' · ')

/** The name, line and way in of the tests nobody gave as homework: one opens directly, several lead to their list. */
function freeTestsEntry(tests: QuizCard[]) {
  const only = tests.length === 1 ? tests[0] : null
  return only
    ? { title: only.title, line: freeTestLine(only), to: `/quizzes/${only.quizId}/take`, action: 'Începe' }
    : {
      title: `${roCount(tests.length, 'test', 'teste')} fără termen`,
      line: tests.slice(0, TEST_NAMES).map((t) => t.title).join(' · '),
      to: '/quizzes', action: 'Vezi testele',
    }
}

/** Free tests as the big card: no homework, review or new grade comes before them. */
function FreeTestsHero({ tests }: { tests: QuizCard[] }) {
  const { title, line, to, action } = freeTestsEntry(tests)
  return (
    <HeroCard
      testId="home-free-tests"
      kicker="De făcut"
      title={title}
      meta={<span className="min-w-0 truncate">{line}</span>}
      action={<Link to={to} className={HERO_BUTTON}>{action}</Link>}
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
 * known to be done, so the card says no more than that; the same without the tests (`testsKnown` false).
 */
function AllClearHero({ review, planStep, testsKnown }: {
  review: ReviewToday | null
  planStep: StudyPlanItem | null
  testsKnown: boolean
}) {
  const allKnown = review !== null && testsKnown
  const reviewDone = review !== null && review.totalCards > 0 && review.remainingToday === 0
  return (
    <HeroCard
      testId="home-all-clear"
      kicker={allKnown ? 'Totul e la zi' : 'Teme'}
      title={allKnown ? 'Nicio temă de făcut acum. 🎉' : 'Nicio temă de făcut acum.'}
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
 * The student's start page answers "what do I do now?" with one big card: a test whose clock runs, else the homework
 * due soonest, else a test left unfinished; with none of those today's review, a new grade, a test without a deadline,
 * and last "Totul e la zi" with the EN plan's next step. What else is left to do is a list of quiet rows under it. "Pe scurt" holds the three
 * things worth a glance: the grade, the daily goal, the calendar. Everything else has its place in the menu.
 */
export function StudentHome() {
  // From the query cache (lib/queries): at once on the way back to the home page, then refreshed. `receivedAt`
  // travels with the data, so an open timed test's clock still counts from the server's time of that answer.
  const home = useStudentHome()
  const data = home.data ?? null
  const error = home.error ? errorMessage(home.error) : null
  const stale = home.error !== null && data !== null
  const reviewQuery = useReviewToday()
  const review = reviewQuery.data ?? null
  // Until the review has answered, the big card waits: "Totul e la zi" must not flash before "6 întrebări azi".
  const reviewSettled = !reviewQuery.isPending
  // The review could not be loaded: the page never reads that as "nothing to review" (ReviewUnavailable).
  const reviewFailed = reviewQuery.error !== null && review === null
  const reviewRetrying = reviewFailed && reviewQuery.isFetching
  // The tests open to the student without being homework: "Totul e la zi" must not hide one that Teste lists.
  const offered = useOfferedTests()
  useNow(CLOCK_TICK_MS) // re-render once a tick: the clocks read elapsedClock()
  const [loadedAt] = useState(() => Date.now()) // "now" of the deadlines: fixed when the page is shown
  const [showAll, setShowAll] = useState(false)
  const { user } = useAuth()
  // Extras: the page works without them.
  const game = useGamification().data ?? null
  const week = useWeekEvents()
  const enGoal = useMyEnGoal().data
  const enGoalSet = enGoal ? enGoal.target !== null : null
  // A plan needs a target and an exam date still ahead; only then is it worth working out.
  const plan = useMyStudyPlan(!!enGoal && enGoal.target !== null && enGoal.daysLeft !== null && enGoal.daysLeft >= 0).data
  // The EN plan's next step (null: no plan, nothing left for now, or it could not be read).
  const planStep = plan ? nextStep(plan) : null

  if (!data) return error ? <ErrorState message={error} /> : <LoadingCards />

  // Seconds left on every open timed test: its clock kept running while the student was away.
  const clocks = new Map(
    data.attempts.flatMap((a) => {
      const left = runningClock(a, data.receivedAt, elapsedClock())
      return left === null ? [] : [[a.attemptId, left] as const]
    }),
  )
  const homework = todoAssignments(data.assignments)
  const homeworkQuizIds = new Set(homework.map((a) => a.quizId))
  const left: TodoItem[] = [
    ...homework.map((a) => ({
      key: `homework-${a.assignmentId}`, quizId: a.quizId, title: a.quizTitle, homework: a, startedAt: null,
      clock: a.state === 'IN_PROGRESS' && a.attemptId !== null ? clocks.get(a.attemptId) ?? null : null,
    })),
    // Homework in progress is already above; practice sessions are not something left unfinished.
    ...data.attempts
      .filter((a) => a.mode === 'TEST' && a.status === 'IN_PROGRESS' && !homeworkQuizIds.has(a.quizId))
      .map((a) => ({
        key: `attempt-${a.attemptId}`, quizId: a.quizId, title: a.quizTitle, homework: null, startedAt: a.startedAt,
        clock: clocks.get(a.attemptId) ?? null,
      })),
  ]
  // A clock that still runs beats any deadline, the soonest to run out first; the rest keep their order.
  const running = left.filter((i) => (i.clock ?? 0) > 0).sort((x, y) => x.clock! - y.clock!)
  const items = [...running, ...left.filter((i) => !running.includes(i))]
  const heroItem = items.find((i) => i.clock !== 0) ?? null
  const rows = items.filter((i) => i !== heroItem)
  const shownRows = showAll ? rows : rows.slice(0, ROWS_SHOWN)

  const listed = new Set(left.map((i) => i.quizId))
  const freeTests = buildQuizCards(offered.data ?? [], data.assignments, data.attempts).todo
    .filter((card) => card.state === 'todo' && card.available && !listed.has(card.quizId))

  const newResults = data.attempts.filter((a) => a.newResult)
  const awaiting = data.attempts.filter((a) => a.mode === 'TEST' && a.status === 'SUBMITTED').length
  const last = latestGrade(data.progress)
  const lastGrade = last && romanianGrade(last.score, last.maxScore)
  const onlyNew = newResults.length === 1 ? newResults[0] : null
  // With no test or homework waiting, the big card is the next best thing to do: today's review, then a new grade,
  // then a test without a deadline, and when even those are done, the good news itself (once the tests have answered).
  const hero: NextStep | null = heroItem || !reviewSettled ? null
    : review && review.remainingToday > 0 ? 'review'
      : newResults.length > 0 ? 'grade'
        : freeTests.length > 0 ? 'tests'
          : offered.isPending ? null : 'clear'
  const testsRow = freeTests.length > 0 && (heroItem || hero === 'review' || hero === 'grade') ? freeTestsEntry(freeTests) : null
  const reviewRow = heroItem && review && review.remainingToday > 0 ? review : null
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
          {stale && <StaleNote onRetry={() => void home.refetch()} />}
          <AnnouncementsStrip role="STUDENT" compact />
          {hero === 'review' && review && <ReviewHero review={review} />}
          {hero === 'grade' && <NewGradesHero results={newResults} />}
          {hero === 'tests' && <FreeTestsHero tests={freeTests} />}
          {hero === 'clear' && <AllClearHero review={review} planStep={planStep} testsKnown={offered.data !== undefined} />}
          {(items.length > 0 || testsRow) && (
            <div data-testid="assignments">
              <HomeSection title="De făcut">
                {heroItem && <TodoHero item={heroItem} now={loadedAt} />}
                {(rows.length > 0 || reviewRow || testsRow) && (
                  <Card className="gap-0 py-0">
                    <ul className="divide-y divide-border">
                      {shownRows.map((item) => <TodoRow key={item.key} item={item} now={loadedAt} />)}
                      {reviewRow && (
                        <HomeRow testId="home-review" icon={RotateCcw} title="Recapitularea de azi"
                          line={roCount(reviewRow.remainingToday, 'întrebare', 'întrebări')} to="/review" action="Începe" />
                      )}
                      {testsRow && <HomeRow testId="home-free-tests" icon={ClipboardList} {...testsRow} />}
                    </ul>
                    {shownRows.length < rows.length && (
                      <button type="button" data-testid="todo-more" onClick={() => setShowAll(true)}
                              className="w-full border-t px-4 py-3 text-sm font-medium text-primary outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                        Încă {rows.length - shownRows.length} de făcut
                      </button>
                    )}
                  </Card>
                )}
              </HomeSection>
            </div>
          )}
          {reviewFailed && <ReviewUnavailable busy={reviewRetrying} onRetry={() => void reviewQuery.refetch()} />}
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
      side={<>
        {enGoal && <EnGoalCard goal={enGoal} />}
        <HomeSection title="Pe scurt">
          <Card className="gap-0 py-0">
            <ul className="divide-y divide-border">
              {/* The grade: the new ones until they are opened (unless they are the big card), then the latest. */}
              {newResults.length > 0 ? hero !== 'grade' && (
                <HomeRow narrow testId="home-new-result" icon={Award} badge={<NewResultBadge />}
                  title={onlyNew ? onlyNew.quizTitle : roCount(newResults.length, 'notă nouă', 'note noi')}
                  line={onlyNew ? onlyNew.score !== null && scoreLine(onlyNew.score, onlyNew.maxScore)
                    : newResults.map((a) => a.quizTitle).join(' · ')}
                  to={onlyNew ? `/quizzes/attempts/${onlyNew.attemptId}/result` : '/quizzes'}
                  action={onlyNew ? 'Vezi rezultatul' : 'Vezi notele'} />
              ) : last && (
                <HomeRow narrow testId="latest-grade" icon={Award}
                  title={lastGrade === null ? 'Ultimul rezultat' : `Ultima notă: ${formatGrade(lastGrade)}`}
                  line={`${last.quizTitle} · ${formatDate(last.submittedAt)}`}
                  to={`/quizzes/attempts/${last.attemptId}/result`} action="Vezi rezultatul" />
              )}
              {game?.dailyGoal && (
                <HomeRow narrow testId="daily-goal-line" icon={Award}
                  picture={<DailyGoalRing goal={game.dailyGoal} size={36} decorative />}
                  title={game.dailyGoal.reached ? 'Obiectivul de azi e atins!' : 'Obiectivul zilnic'}
                  line={goalLine(game.dailyGoal) + (review && review.streak > 0 ? ` · seria ${roCount(review.streak, 'zi', 'zile')}` : '')}
                  to="/progress" action="Vezi progresul" />
              )}
              <HomeRow narrow testId="home-calendar" icon={CalendarDays} title="Calendar"
                line={!week ? 'Teme, teste și planul EN'
                  : week.length === 0 ? 'Nimic în următoarele 7 zile'
                    : `${roCount(week.length, 'eveniment', 'evenimente')} în următoarele 7 zile`}
                to="/calendar" action="Deschide calendarul" />
            </ul>
          </Card>
          {awaiting > 0 && (
            <p data-testid="awaiting-grading" className="text-sm text-muted-foreground">
              {roCount(awaiting, 'lucrare e', 'lucrări sunt')} la profesor, în corectare.
            </p>
          )}
        </HomeSection>
      </>}
    />
  )
}
