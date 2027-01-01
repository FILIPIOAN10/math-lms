import { Link } from 'react-router-dom'
import { Page } from '@/components/Page'
import { buttonVariants } from '@/components/ui/button'
import { LoadFailed } from '@/components/LoadFailed'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { ProgressChart } from '@/components/ProgressChart'
import { type Gamification } from '@/lib/api'
import { BadgeGrid, DailyGoalCard, LeaderboardCard } from '@/components/Gamification'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { PageHeader } from '@/components/PageHeader'
import { StudentProgressTabs } from '@/components/StudentTabs'
import { Fold, HomeSection } from '@/components/home/HomeBits'
import { MasteryList } from '@/components/MasteryList'
import { EnChapterMap } from '@/components/EnChapterMap'
import { EnMasteryList } from '@/components/EnMasteryList'
import { LoadingCards } from '@/components/LoadingCards'
import { EnPredictionCard } from '@/components/EnPredictionCard'
import { WeakSpotsSection } from '@/components/WeakSpotsSection'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { useGamification, useLeaderboard, useMyEnMastery, useMyMastery, useMyProgress } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/** The student's own progress: their level per chapter (tests and practice), and how every graded test went over time. */
export function StudentProgressPage() {
  const client = useAppQueryClient()
  // Each part is shown at once on the way back to the page, then refreshed (lib/queries). The badges and the daily
  // goal are the same entry as the home's.
  const progress = useMyProgress()
  const points = progress.data
  const error = progress.error !== null && !points ? errorMessage(progress.error) : null
  const stale = progress.error !== null && points !== undefined
  // B: extras - without them the page still shows the grades.
  const game = useGamification().data
  const board = useLeaderboard().data
  // the chapter views are extras: a failure says so instead of looking like no data, and can be retried
  const masteryQ = useMyMastery()
  const mastery = masteryQ.data
  const enMasteryQ = useMyEnMastery()
  const enMastery = enMasteryQ.data
  const extrasFailed = (masteryQ.error !== null && !mastery) || (enMasteryQ.error !== null && !enMastery)

  const enSeen = enMastery?.some((r) => r.questions > 0) ?? false

  return (
    <Page width="work">
      <PageHeader title="Progresul meu" description="Cât de bine stăpânești fiecare capitol și cum au mers testele notate."
        actions={
          <>
            <Link to="/saptamana" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Săptămâna trecută</Link>
            <Link to="/anul-meu" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Anul tău în cifre</Link>
          </>
        } />
      <StudentProgressTabs current="/progress" />

      {/* What to do next, then how it went; the whole map and the prizes wait behind a click. */}
      <EnPredictionCard />
      <WeakSpotsSection />
      {enSeen && enMastery && (
        <HomeSection title="Harta materiei">
          <Card>
            <CardContent>
              <EnChapterMap rows={enMastery} />
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {error && <ErrorState message={error} />}
      {stale && <StaleNote onRetry={() => void progress.refetch()} />}
      {!points && !error && <LoadingCards />}
      {points && (
        <HomeSection title="Testele notate">
          <Card>
            <CardContent className="py-4">
              <ProgressChart points={points} />
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {game && (
        <HomeSection title="Obiectivul zilnic">
          <DailyGoalCard goal={game.dailyGoal} onChange={(dailyGoal) => client.setQueryData<Gamification>(queryKeys.student.gamification(),
            (g) => (g ? { ...g, dailyGoal } : g))} />
        </HomeSection>
      )}

      {extrasFailed && <LoadFailed message="Statisticile pe capitole nu s-au încărcat." onRetry={() => { void masteryQ.refetch(); void enMasteryQ.refetch() }} />}
      {(mastery || enSeen) && (
        <Fold testId="progress-chapters" title="Capitolele în detaliu" hint="puncte și întrebări la fiecare">
          {enSeen && enMastery && (
            <HomeSection title="Pe capitolele EN">
              <EnMasteryList rows={enMastery} audience="student" />
            </HomeSection>
          )}
          {mastery && (
            <HomeSection title="Pe capitole">
              <MasteryList rows={mastery} audience="student" />
            </HomeSection>
          )}
        </Fold>
      )}
      {(game || board) && (
        <Fold testId="progress-badges" title={board ? 'Insigne și clasament' : 'Insigne'}
              hint={game ? roCount(game.badges.length, 'insignă câștigată', 'insigne câștigate') : undefined}>
          {game && (
            <HomeSection title="Insignele mele">
              <BadgeGrid badges={game.badges} />
            </HomeSection>
          )}
          {board && (
            <HomeSection title={`Clasamentul săptămânii · ${board.className}`}>
              <LeaderboardCard board={board} />
            </HomeSection>
          )}
        </Fold>
      )}
    </Page>
  )
}
