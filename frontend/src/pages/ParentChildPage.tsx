import { Page } from '@/components/Page'
import { ChildMistakesSummary } from '@/components/mistakes/MistakeSummaries'
import { ChildTypicalMistakes } from '@/components/misconceptions/TypicalMistakes'
import { LoadFailed } from '@/components/LoadFailed'
import { BadgeGrid } from '@/components/Gamification'
import { Link, useParams } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { AttemptStatusBadge } from '@/components/AttemptStatusBadge'
import { ProgressChart } from '@/components/ProgressChart'
import { AttemptModeBadge } from '@/components/AttemptModeBadge'
import { AssignmentsSection } from '@/components/AssignmentsSection'
import { SimulationsSection } from '@/components/SimulationsSection'
import { HomeSection } from '@/components/home/HomeBits'
import { MasteryList } from '@/components/MasteryList'
import { EnMasteryList } from '@/components/EnMasteryList'
import {
  getChildAssignments,
  getChildAttempts,
  getChildBadges,
  type Badge,
  getChildEnMastery,
  getChildWeakSpots,
  getChildMastery,
  type EnChapterMastery,
  type WeakSpot,
  getChildProgress,
  getChildSimulations,
  listMyChildren,
  type ChapterMastery,
  type MyAttemptDto,
  type ProgressPointDto,
  type StudentAssignment,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { scoreLine } from '@/lib/grades'
import { formatDate, roCount } from '@/lib/format'
import { todoAssignments } from '@/lib/home'
import { chaptersToRevise } from '@/lib/mastery'
import { PageHeader } from '@/components/PageHeader'
import { SentReportsSection } from '@/components/reports/SentReportsSection'
import { LoadingCards } from '@/components/LoadingCards'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

interface ChildCore {
  attempts: MyAttemptDto[]
  progress: ProgressPointDto[]
  assignments: StudentAssignment[]
  childName: string | null
}

/** What a parent came for, in plain words: the homework still to hand in, and the chapters to go back to, by name. */
function WorkOnNow({ homework, chapters }: { homework: StudentAssignment[]; chapters: string[] }) {
  const todo = todoAssignments(homework)
  const overdue = todo.filter((a) => a.overdue).length
  const nothing = todo.length === 0 && chapters.length === 0

  return (
    <Card>
      <CardContent data-testid="child-summary" className="space-y-1 py-4">
        <h2 className="font-medium">De lucrat acum</h2>
        {nothing ? (
          <p className="text-sm text-muted-foreground">Nimic urgent: temele sunt predate și niciun capitol nu cere recapitulare.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {todo.length > 0 && (
              <li>
                <span className="font-medium">{roCount(todo.length, 'temă', 'teme')} de predat</span>
                {overdue > 0 && <span className="font-medium text-destructive"> · {overdue} cu termenul depășit</span>}
              </li>
            )}
            {chapters.length > 0 && <li>De recapitulat: {chapters.join(', ')}</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** One test or practice of the child: state, date and points, and its result once handed in. */
function ChildAttemptCard({ attempt: a, childId }: { attempt: MyAttemptDto; childId: string }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 py-3" data-testid="child-attempt">
        <div className="min-w-0 space-y-1">
          <p className="truncate font-medium">{a.quizTitle}</p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {a.mode === 'PRACTICE' ? <AttemptModeBadge mode={a.mode} /> : <AttemptStatusBadge status={a.status} />}
            <span>{formatDate(a.submittedAt ?? a.startedAt)}</span>
            {a.score !== null && <span className="text-foreground">{scoreLine(a.score, a.maxScore)}</span>}
          </p>
        </div>
        {a.status !== 'IN_PROGRESS' && (
          <Link
            to={`/parent/children/${childId}/attempts/${a.attemptId}`}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            Vezi rezultatul
          </Link>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * One child, read-only, in the order a parent reads it: what to work on now, how it is going over time, the homework,
 * then the chapters folded away and the tests - once, under their heading, practice folded. A child that is not yours
 * answers 403, shown as the error.
 */
export function ParentChildPage() {
  const { childId } = useParams<{ childId: string }>()
  const id = Number(childId)

  const core = useCached<ChildCore>(`child:${childId}`, async () => {
    const [[attempts, progress, assignments], children] = await Promise.all([
      Promise.all([getChildAttempts(id), getChildProgress(id), getChildAssignments(id)]),
      listMyChildren().catch(() => null),
    ])
    const childName = children?.find((c) => c.id === id)?.fullName ?? null
    return { attempts, progress, assignments, childName }
  })

  // Apart, so one that fails does not hide the other two (the badges only ever fail quietly).
  const masteryC = useCached<ChapterMastery[]>(`child-mastery:${childId}`, () => getChildMastery(id))
  const enMasteryC = useCached<EnChapterMastery[]>(`child-en-mastery:${childId}`, () => getChildEnMastery(id))
  const badgesC = useCached<Badge[]>(`child-badges:${childId}`, () => getChildBadges(id))
  // The EN chapters of "De lucrat acum": the app's one "start here" list, as the child sees it. Unreadable = none.
  const spotsC = useCached<WeakSpot[]>(`child-weak-spots:${childId}`, () => getChildWeakSpots(id).catch(() => []))

  const error = core.error && !core.data ? errorMessage(core.error) : null
  const attempts = core.data?.attempts ?? null
  const progress = core.data?.progress ?? null
  const assignments = core.data?.assignments ?? null
  const childName = core.data?.childName ?? null

  const mastery = masteryC.data
  const enMastery = enMasteryC.data
  const badges = badgesC.data
  const extrasFailed = Boolean((masteryC.error && !mastery) || (enMasteryC.error && !enMastery))
  const stale = core.stale || masteryC.stale || enMasteryC.stale
  const retryStale = () => {
    void core.reload()
    void masteryC.reload()
    void enMasteryC.reload()
  }
  const showEn = Boolean(enMastery && enMastery.some((r) => r.questions > 0))

  const tests = attempts?.filter((a) => a.mode !== 'PRACTICE') ?? []
  const practice = attempts?.filter((a) => a.mode === 'PRACTICE') ?? []

  return (
    <Page width="read">
      <PageHeader
        title={childName ?? 'Copilul meu'}
        description="Temele, progresul și testele date."
        actions={
          <Link to={`/parent/children/${childId}/saptamana`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Rezumatul săptămânii
          </Link>
        }
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: childName ?? 'Copilul meu' }]}
      />

      {error && <ErrorState message={error} />}
      {!error && stale && <StaleNote onRetry={retryStale} />}

      {!error && (
        <>
          {!attempts && <LoadingCards />}
          {/* Only with everything in: "nothing urgent" must not flash up before the chapters arrive. */}
          {assignments && mastery && spotsC.data && (
            <WorkOnNow homework={assignments} chapters={chaptersToRevise(mastery, spotsC.data)} />
          )}
          <SentReportsSection childId={id} />
          {progress && (
            <Card>
              <CardContent className="space-y-2 py-4">
                <h2 className="font-medium">Progres în timp</h2>
                {/* The tests with their grades are listed below: the chart's own table would say it all twice. */}
                <ProgressChart points={progress} table={false} />
              </CardContent>
            </Card>
          )}
          {assignments && (
            <AssignmentsSection
              assignments={assignments}
              attempts={attempts ?? []}
              childId={id}
              title="Teme"
              emptyText="Nicio temă dată clasei copilului."
            />
          )}
          <SimulationsSection key={id} load={() => getChildSimulations(id)} />
          <ChildMistakesSummary childId={id} />
          <ChildTypicalMistakes childId={id} />
          {badges && badges.length > 0 && (
            <HomeSection title="Insigne">
              <BadgeGrid badges={badges} earnedOnly />
            </HomeSection>
          )}
          {extrasFailed && (
            <LoadFailed
              message="Statisticile pe capitole nu s-au încărcat."
              onRetry={() => {
                void masteryC.reload()
                void enMasteryC.reload()
              }}
            />
          )}
          {(mastery || showEn) && (
            <details data-testid="child-chapters" className="space-y-4">
              <summary className="cursor-pointer font-medium">Pe capitole, în detaliu</summary>
              <div className="mt-3 space-y-4">
                {mastery && (
                  <HomeSection title="Pe capitole">
                    <Card>
                      <CardContent className="py-4">
                        <MasteryList rows={mastery} />
                      </CardContent>
                    </Card>
                  </HomeSection>
                )}
                {enMastery && showEn && (
                  <HomeSection title="Pe capitolele EN">
                    <Card>
                      <CardContent className="py-4">
                        <EnMasteryList rows={enMastery} showCodes={false} />
                      </CardContent>
                    </Card>
                  </HomeSection>
                )}
              </div>
            </details>
          )}
          {attempts && (
            <HomeSection title="Testele date">
              {tests.length === 0 && (
                <p className="text-sm text-muted-foreground">Copilul nu a dat încă niciun test.</p>
              )}
              {tests.map((a) => (
                <ChildAttemptCard key={a.attemptId} attempt={a} childId={childId!} />
              ))}
              {/* Practice is effort, not a grade: there, but folded, so the tests stay one short list. */}
              {practice.length > 0 && (
                <details data-testid="child-practice" className="space-y-2">
                  <summary className="cursor-pointer text-sm font-medium">Exersări ({practice.length})</summary>
                  <div className="mt-2 space-y-2">
                    {practice.map((a) => (
                      <ChildAttemptCard key={a.attemptId} attempt={a} childId={childId!} />
                    ))}
                  </div>
                </details>
              )}
            </HomeSection>
          )}
        </>
      )}
    </Page>
  )
}
