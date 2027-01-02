import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Timer } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { AttemptModeBadge } from '@/components/AttemptModeBadge'
import { AttemptStatusBadge } from '@/components/AttemptStatusBadge'
import { NewResultBadge } from '@/components/NewResultBadge'
import {
  type MyAttemptDto,
} from '@/lib/api'
import { assignmentBadge, BADGE_TONES, dueCountdown, isHandedIn, type BadgeTone } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDay, formatMinutes } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand, romanianGrade, scoreLine } from '@/lib/grades'
import { buildQuizCards, type QuizCard } from '@/lib/quizCards'
import { cn } from '@/lib/utils'
import { elapsedClock, formatTimeLeft, runningClock } from '@/lib/countdown'
import { useNow } from '@/lib/useNow'
import { useStudentQuizList } from '@/lib/queries'
import { PageHeader } from '@/components/PageHeader'
import { StudentTestTabs } from '@/components/StudentTabs'
import { ListCard, ListRow } from '@/components/ListCard'
import { ClockLine } from '@/components/TestClock'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { FILTER_FROM, matchesQuery, wordsOnly } from '@/lib/search'

/** What "Salvează și ieși" in a test hands this page: the test, its attempt, and whether a clock keeps running. */
interface SavedState {
  savedQuizTitle?: string
  savedAttemptId?: number
  savedTimed?: boolean
}

/** How often the clocks on the cards move: minutes are all they show. */
const CLOCK_TICK_MS = 15_000

function StatePill({ tone, children }: { tone: BadgeTone; children: string }) {
  return <span data-testid="quiz-state" className={`rounded-md px-2 py-0.5 text-xs font-medium ${BADGE_TONES[tone]}`}>{children}</span>
}

/**
 * The pill of a card; homework has its own words for a deadline passed or a late hand-in. A retake of homework already
 * handed in is simply a test in progress: "Predată" and the deadline belong to the first hand-in.
 */
function statePill(card: QuizCard) {
  const open = card.state === 'todo' || card.state === 'in-progress'
  if (open && card.assignment && !isHandedIn(card.assignment)) {
    const badge = assignmentBadge(card.assignment)
    return <StatePill tone={badge.tone}>{badge.text}</StatePill>
  }
  switch (card.state) {
    case 'in-progress': return <StatePill tone="info">În lucru</StatePill>
    case 'todo': return <StatePill tone="info">De făcut</StatePill>
    case 'waiting': return <StatePill tone="info">În corectare</StatePill>
    case 'graded': return <StatePill tone="success">Notat</StatePill>
    case 'practised': return <StatePill tone="info">Exersat</StatePill>
  }
}

/** Where the student opens one attempt from the list of them: its result, or back into it while it is open. */
function attemptLink(a: MyAttemptDto) {
  return a.status === 'IN_PROGRESS'
    ? `/quizzes/${a.quizId}/take${a.mode === 'PRACTICE' ? '?mode=practice' : ''}`
    : `/quizzes/attempts/${a.attemptId}/result`
}

/** Every attempt at a quiz, folded away: the card itself says how it stands, this is for looking back. */
function AttemptHistory({ attempts }: { attempts: MyAttemptDto[] }) {
  return (
    <details data-testid="quiz-history" className="w-full text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
        Toate încercările ({attempts.length})
      </summary>
      <ul className="mt-2 divide-y">
        {attempts.map((a) => (
          <li key={a.attemptId} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {a.mode === 'PRACTICE' ? <AttemptModeBadge mode={a.mode} /> : <AttemptStatusBadge status={a.status} />}
              <span>{formatDate(a.submittedAt ?? a.startedAt)}</span>
              {a.score !== null && <span className="text-foreground">{scoreLine(a.score, a.maxScore)}</span>}
            </span>
            <Link to={attemptLink(a)} className="font-medium underline-offset-2 hover:underline">
              {a.status === 'IN_PROGRESS' ? 'Reia' : 'Deschide'}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

/**
 * One quiz, whatever it is to the student (homework, a free test, something already graded), and what to do next: its
 * title, one line and the grade. What it was about only matters while it is still to do; the points are on the result.
 */
function QuizCardView({ card, now, showClass, clock }: {
  card: QuizCard
  now: number
  showClass: boolean
  /** Seconds left on the test the student started and left; null = no clock running. */
  clock: number | null
}) {
  const { assignment, shown, counted } = card
  const open = card.state === 'todo' || card.state === 'in-progress'
  const grade = card.state === 'graded' && counted?.score != null ? romanianGrade(counted.score, counted.maxScore) : null
  const takeUrl = `/quizzes/${card.quizId}/take`
  const onlyAttempt = card.attempts.length === 1 && card.attempts[0] === shown

  return (
    // On a phone the grade and the buttons go under the title instead of squeezing it (ListRow wraps).
    <ListRow data-testid="quiz-card">
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <p className="truncate font-medium">{card.title}</p>
        {open && card.description && <p className="truncate text-sm text-muted-foreground">{card.description}</p>}
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {statePill(card)}
          {card.newResult && <NewResultBadge />}
          {!open && assignment?.late && <StatePill tone="warning">Predată cu întârziere</StatePill>}
          {showClass && assignment && <span>{assignment.schoolClassName}</span>}
          {/* A running clock hands the paper in before any homework deadline: it replaces both the deadline and the full time. */}
          {open && assignment && !isHandedIn(assignment) && clock === null && (
            <span>Termen: {formatDate(assignment.dueAt)} ({dueCountdown(assignment.dueAt, now)})</span>
          )}
          {!open && shown?.submittedAt && <span>{formatDay(shown.submittedAt)}</span>}
          {card.maxAttempts !== null && card.maxAttempts > 1 && card.attemptsUsed > 0 && (
            <span data-testid="quiz-attempts">{card.attemptsUsed} din {card.maxAttempts} încercări</span>
          )}
          {clock !== null ? (
            <ClockLine seconds={clock} testId="quiz-time-left" />
          ) : open && card.timeLimitMinutes !== null && (
            <span data-testid="quiz-time-limit" className="inline-flex items-center gap-1 text-xs font-medium">
              <Timer aria-hidden="true" className="size-3.5" />
              {formatMinutes(card.timeLimitMinutes)}
            </span>
          )}
        </p>
      </div>
      <div data-testid="quiz-actions" className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">
        {grade !== null && (
          <span data-testid="quiz-grade" className="mr-1 text-sm text-muted-foreground">
            nota <span className={cn('text-lg font-semibold tabular-nums', GRADE_TEXT[gradeBand(grade)])}>{formatGrade(grade)}</span>
            {card.gradedCount > 1 && <span className="ml-1 text-xs">cea mai mare din {card.gradedCount}</span>}
          </span>
        )}
        {card.practiceAllowed && (
          <Link
            to={`${takeUrl}?mode=practice`}
            data-testid="quiz-practice"
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            {card.practiceOpen ? 'Continuă exersarea' : 'Exersează'}
          </Link>
        )}
        {open ? (
          // Time up: the server hands the paper in with what was saved, there is nothing left to continue.
          clock !== 0 && (
            <Link to={takeUrl} data-testid="quiz-open" className={buttonVariants({ size: 'sm' })}>
              {card.state === 'in-progress' ? 'Continuă' : 'Începe'}
            </Link>
          )
        ) : (
          <>
            {card.available && card.state !== 'waiting' && card.blockedBy === null && (
              <Link to={takeUrl} data-testid="quiz-open" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                Dă din nou
              </Link>
            )}
            {shown && (
              // Filled only for a grade the student has not seen yet: one strong button per row that needs them.
              <Link
                to={`/quizzes/attempts/${shown.attemptId}/result`}
                data-testid="quiz-result"
                className={buttonVariants({ size: 'sm', variant: card.newResult ? 'default' : 'outline' })}
              >
                Vezi rezultatul
              </Link>
            )}
          </>
        )}
      </div>
      {card.attempts.length > 0 && !onlyAttempt && <AttemptHistory attempts={card.attempts} />}
    </ListRow>
  )
}

/**
 * The student's tests, one card per quiz however many ways it reached them: homework, a test open to take, their
 * attempts. "De făcut" comes first, then what they already handed in; older attempts fold away inside each card.
 */
export function StudentQuizListPage() {
  // From the query cache (lib/queries): at once on the way back, then refreshed.
  const list = useStudentQuizList()
  const quizzes = list.data?.quizzes ?? []
  const attempts = list.data?.attempts ?? []
  const assignments = list.data?.assignments ?? []
  const loading = list.isPending
  const error = list.error && !list.data ? errorMessage(list.error) : null
  const [loadedAt] = useState(() => Date.now()) // deadlines count down from when the list was shown
  const receivedAt = list.data?.receivedAt ?? 0 // when the attempts arrived: open timed tests count down from there
  useNow(CLOCK_TICK_MS) // re-render once a tick: the clocks read elapsedClock()
  // Set by "Salvează și ieși" in a test: the work it saved, so the student knows it is safe and where to pick it up.
  // Read once, then dropped from the history entry, so coming Back here later does not repeat it.
  const location = useLocation()
  const navigate = useNavigate()
  const [saved] = useState(() => (location.state as SavedState | null) ?? null)
  const [todoQuery, setTodoQuery] = useState('')
  const [doneQuery, setDoneQuery] = useState('')
  const [doneState, setDoneState] = useState('')
  const savedQuizTitle = saved?.savedQuizTitle ?? null
  useEffect(() => {
    if (savedQuizTitle) navigate(location.pathname, { replace: true, state: null })
  }, [savedQuizTitle, navigate, location.pathname])


  const { todo, done } = buildQuizCards(quizzes, assignments, attempts)
  // "Teste date" grows all year: from five on it can be searched and narrowed by state, like the teacher's lists.
  const filtering = doneQuery.trim() !== '' || doneState !== ''
  const shownDone = done.filter((card) =>
    matchesQuery(doneQuery, card.title) && (doneState === '' || card.state === doneState))
  const searchesTodo = todo.length >= FILTER_FROM
  const shownTodo = searchesTodo ? todo.filter((card) => matchesQuery(todoQuery, card.title, wordsOnly(card.description))) : todo
  const clearDoneFilters = () => {
    setDoneQuery('')
    setDoneState('')
  }
  // Naming the class says nothing to a student who has only one.
  const showClass = new Set(assignments.map((a) => a.schoolClassName)).size > 1
  const clockOf = (a: MyAttemptDto | undefined) => (a ? runningClock(a, receivedAt, elapsedClock()) : null)
  const openTestClock = (card: QuizCard) =>
    card.state === 'in-progress' ? clockOf(card.attempts.find((a) => a.mode === 'TEST' && a.status === 'IN_PROGRESS')) : null
  // Leaving a timed test does not stop its clock: the notice must not say "oricând".
  const savedClock = saved?.savedAttemptId != null ? clockOf(attempts.find((a) => a.attemptId === saved.savedAttemptId)) : null
  const savedTimed = saved?.savedTimed === true || savedClock !== null

  return (
    <Page width="work">
      <PageHeader title="Testele mele" description="Ce ai de făcut și ce ai dat până acum." />
      <StudentTestTabs current="/quizzes" />

      {savedQuizTitle && (
        <p
          role="status"
          data-testid="saved-notice"
          className={cn(
            'rounded-lg border p-3 text-sm',
            savedTimed
              ? 'border-warning/50 bg-warning-soft text-foreground'
              : 'border-success/40 bg-success-soft text-success-foreground',
          )}
        >
          Am salvat ce ai lucrat la „{savedQuizTitle}”.{' '}
          {savedTimed ? (
            <>
              Cronometrul merge în continuare{savedClock ? `: mai ai ${formatTimeLeft(savedClock)}` : ''}. Revino cu
              „Continuă” înainte să expire timpul; atunci lucrarea se predă singură cu ce ai salvat.
            </>
          ) : (
            'Continui oricând cu „Continuă”.'
          )}
        </p>
      )}
      {error && <ErrorState message={error} />}
      {loading && <ListCard label="Testele mele" loading />}

      {!loading && (
        <>
          <section className="space-y-2" data-testid="quizzes-todo">
            <h2 className="font-medium">De făcut</h2>
            {searchesTodo && (
              <FilterBar
                label="Caută în „De făcut”"
                search={todoQuery}
                onSearch={setTodoQuery}
                active={todoQuery.trim() !== ''}
                onClear={() => setTodoQuery('')}
                shown={shownTodo.length}
                total={todo.length}
              />
            )}
            {todo.length === 0 ? (
              <EmptyState
                text={EMPTY.student.noTests}
                title={done.length === 0 ? undefined : 'Nimic de făcut acum.'}
              />
            ) : shownTodo.length === 0 ? <NoMatches onClear={() => setTodoQuery('')} /> : (
              <ListCard label="De făcut">
                {shownTodo.map((card) => (
                  <QuizCardView key={card.quizId} card={card} now={loadedAt} showClass={showClass} clock={openTestClock(card)} />
                ))}
              </ListCard>
            )}
          </section>

          <section className="space-y-2" data-testid="quizzes-done">
            <h2 className="font-medium">Teste date</h2>
            {done.length >= FILTER_FROM && (
              <FilterBar
                label="Caută test"
                search={doneQuery}
                onSearch={setDoneQuery}
                active={filtering}
                onClear={clearDoneFilters}
                shown={shownDone.length}
                total={done.length}
              >
                <FilterSelect
                  label="Stare"
                  value={doneState}
                  onChange={setDoneState}
                  options={[
                    { value: '', label: 'Toate' },
                    { value: 'graded', label: 'Cu notă' },
                    { value: 'waiting', label: 'Așteaptă nota' },
                    { value: 'practised', label: 'Doar exersate' },
                  ]}
                />
              </FilterBar>
            )}
            {done.length > 0 && shownDone.length === 0 && <NoMatches onClear={clearDoneFilters} />}
            {done.length === 0 ? (
              <EmptyState text={EMPTY.student.noAttempts} symbol="π" />
            ) : shownDone.length > 0 && (
              <ListCard label="Teste date">
                {shownDone.map((card) => (
                  <QuizCardView key={card.quizId} card={card} now={loadedAt} showClass={showClass} clock={openTestClock(card)} />
                ))}
              </ListCard>
            )}
          </section>
        </>
      )}
    </Page>
  )
}
