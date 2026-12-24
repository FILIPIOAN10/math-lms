import { LoadFailed } from '@/components/LoadFailed'
import { useParentHome } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'
import { AnnouncementsStrip } from '@/components/Announcements'
import { ChildConsentCards } from '@/components/consent/ChildConsents'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { ReviewStatusLine } from '@/components/ReviewStatusLine'
import {
  getChildAssignments,
  getChildAttempts,
  getChildWeakSpots,
  getChildLatestDigest,
  getChildProgress,
  hideChecklist,
  getChildReview,
  listMyChildren,
  type ChildDto,
  type WeakSpot,
  type ProgressPointDto,
  type ReviewStatus,
  type WeeklyDigest,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { GradeFigure } from '@/components/GradeFigure'
import { latestGrade, parentFirstRunSteps, todoAssignments, weekSummary, type WeekSummary } from '@/lib/home'
import { FirstRunChecklist } from '@/components/home/FirstRunChecklist'
import { digestWeekLabel, showDigestCard } from '@/lib/gamification'
import { useAuth } from '@/context/AuthContext'
import { LoadingCards } from '@/components/LoadingCards'
import { EnPredictionCard } from '@/components/EnPredictionCard'
import { UpcomingCalendarCard } from '@/components/calendar/UpcomingCalendarCard'

interface ChildOverview {
  child: ChildDto
  latest: ProgressPointDto | null
  awaiting: number
  /** Homework still to hand in, and how much of it is past its deadline. */
  homeworkToDo: number
  homeworkOverdue: number
  /** The daily review (E4); null when it could not be loaded. */
  review: ReviewStatus | null
  /** Homework handed in over the last seven days. */
  week: WeekSummary
  /** The EN chapter to revise first; null when none is weak (or the map could not be loaded). */
  weakest: WeakSpot | null
  /** Monday's summary of last week (C); null before the first one (or when it could not be loaded). */
  digest: WeeklyDigest | null
  extrasFailed: boolean
}

/** The child's week in one plain sentence each: what was handed in, and what to revise first. */
function WeekLine({ week, weakest }: { week: WeekSummary; weakest: WeakSpot | null }) {
  return (
    <div data-testid="child-week" className="space-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm">
      <p className="text-xs font-medium text-muted-foreground">Săptămâna aceasta</p>
      <p>
        {week.handedIn === 0
          ? 'Nicio temă predată în ultimele 7 zile.'
          : `${roCount(week.handedIn, 'temă predată', 'teme predate')}${week.late > 0 ? `, ${week.late} cu întârziere` : ', toate la timp'}.`}
      </p>
      {weakest && (
        <p>
          De recapitulat întâi: <span className="font-medium">{weakest.title}</span>
          <span className="text-muted-foreground"> ({weakest.percent}% corect)</span>
        </p>
      )}
    </div>
  )
}

/**
 * The parent's start page: one card per child with what is due, the week in plain words (homework handed in, the
 * chapter to revise first), the daily review, the latest grade and what waits for the teacher.
 */
export function ParentHome() {
  const { user } = useAuth()
  // shown at once on the way back home, then refreshed (lib/queries). Children whose card could not load are kept
  // apart: one failed child must not hide the others.
  const query = useParentHome<{ overviews: ChildOverview[]; failedChildren: ChildOverview['child'][] }>(async () => {
    const children = await listMyChildren()
    const settled = await Promise.allSettled(
      children.map(async (child) => {
        const [attempts, progress, homework] = await Promise.all([
          getChildAttempts(child.id),
          getChildProgress(child.id),
          getChildAssignments(child.id),
        ])
        // The review and the chapter map are extras: the card still shows without them.
        let extrasFailed = false
        const miss = <T,>(fallback: T) => () => {
          extrasFailed = true
          return fallback
        }
        const [review, spots, digest] = await Promise.all([
          getChildReview(child.id).catch(miss(null)),
          getChildWeakSpots(child.id).catch(miss([] as WeakSpot[])),
          getChildLatestDigest(child.id).catch(miss(null)),
        ])
        const todo = todoAssignments(homework)
        return {
          child,
          latest: latestGrade(progress),
          awaiting: attempts.filter((a) => a.mode === 'TEST' && a.status === 'SUBMITTED').length,
          homeworkToDo: todo.length,
          homeworkOverdue: todo.filter((a) => a.overdue).length,
          review,
          week: weekSummary(homework, attempts, Date.now()),
          // The first of the app's one "start here" list, as the child sees it on "Progresul meu".
          weakest: spots[0] ?? null,
          digest,
          extrasFailed,
        }
      }),
    )
    return {
      overviews: settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
      failedChildren: children.filter((_, i) => settled[i].status === 'rejected'),
    }
  })
  const overviews = query.data?.overviews ?? null
  const failedChildren = query.data?.failedChildren ?? []
  const error = query.error && !query.data ? errorMessage(query.error) : null
  const stale = query.error !== null && query.data !== undefined
  const retry = () => void query.refetch()

  if (error) return <ErrorState message={error} />
  if (!overviews) return <LoadingCards />

  // A1: the parent's "Primii pași", from the data: linked to a child, the child's first grade, the first summary.
  const firstRun = parentFirstRunSteps({
    firstChildId: overviews[0]?.child.id ?? null,
    gradeSeen: overviews.some((o) => o.latest !== null),
    digestReady: overviews.some((o) => o.digest !== null),
  })
  const checklist = (
    <FirstRunChecklist
      steps={firstRun}
      hidden={user?.checklistHidden === true}
      onHide={() => hideChecklist().catch(() => undefined)}
      doneText="Contul e legat, ai văzut prima notă și primul rezumat săptămânal."
      storageKey=":parent"
    />
  )

  if (overviews.length === 0 && failedChildren.length === 0) {
    return (
      <div className="space-y-3">
        {checklist}
        <EmptyState text={EMPTY.parent.noChildren} />
      </div>
    )
  }

  const monday = showDigestCard()
  return (
    <div className="space-y-3">
      {stale && <StaleNote onRetry={retry} />}
      <ChildConsentCards />
      <AnnouncementsStrip role="PARENT" />
      <UpcomingCalendarCard />
      {checklist}
      {failedChildren.map((child) => (
        <Card key={child.id} data-testid="child-card-failed">
          <CardContent className="space-y-1 py-4">
            <p className="truncate text-lg font-medium">{child.fullName}</p>
            <LoadFailed onRetry={retry} />
          </CardContent>
        </Card>
      ))}
      {overviews.map(({ child, latest, awaiting, homeworkToDo, homeworkOverdue, review, week, weakest, digest, extrasFailed }) => (
        <Card key={child.id} data-testid="child-card">
          <CardContent className="space-y-3 py-4">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-lg font-medium">{child.fullName}</p>
              <Link to={`/parent/children/${child.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Vezi detalii
              </Link>
            </div>
            <p data-testid="child-homework" className="text-sm">
              {homeworkToDo === 0 ? (
                <span className="text-muted-foreground">Nicio temă de predat.</span>
              ) : (
                <>
                  <span className="font-medium">{roCount(homeworkToDo, 'temă', 'teme')} de predat</span>
                  {homeworkOverdue > 0 && (
                    <span className="font-medium text-destructive"> · {homeworkOverdue} cu termenul depășit</span>
                  )}
                </>
              )}
            </p>
            <ReviewStatusLine review={review} testId="child-review" />
            <WeekLine week={week} weakest={weakest} />
            {extrasFailed && (
              <p className="text-sm text-muted-foreground">
                O parte din date nu s-a încărcat.{' '}
                <button type="button" className="underline" onClick={retry}>Încearcă din nou</button>
              </p>
            )}
            {monday && digest && (
              <Link data-testid="child-digest" to={`/parent/children/${child.id}/saptamana`}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Rezumatul săptămânii {digestWeekLabel(digest.weekStart, digest.weekEnd)}
              </Link>
            )}
            <EnPredictionCard childId={child.id} planTo={`/parent/children/${child.id}/plan`} />
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Ultima notă</p>
                {latest ? (
                  <>
                    <GradeFigure score={latest.score} maxScore={latest.maxScore} size="md" />
                    <p className="truncate text-sm text-muted-foreground">
                      {latest.quizTitle} · {formatDate(latest.submittedAt)}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Nicio notă încă.</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">În corectare</p>
                <p className="text-sm">
                  {awaiting === 0 ? 'Nimic nu așteaptă.' : `${roCount(awaiting, 'test', 'teste')} în corectare`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
