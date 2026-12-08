import { Page } from '@/components/Page'
import { LoadFailed } from '@/components/LoadFailed'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { ProgressChart } from '@/components/ProgressChart'
import {
  getGamification,
  getLeaderboard,
  getMyEnMastery,
  getMyMastery,
  getMyProgress,
  type ChapterMastery,
  type EnChapterMastery,
  type Gamification,
  type Leaderboard,
  type ProgressPointDto,
} from '@/lib/api'
import { BadgeGrid, DailyGoalCard, LeaderboardCard } from '@/components/Gamification'
import { errorMessage } from '@/lib/errors'
import { PageHeader } from '@/components/PageHeader'
import { HomeSection } from '@/components/home/HomeBits'
import { MasteryList } from '@/components/MasteryList'
import { EnMasteryList } from '@/components/EnMasteryList'
import { LoadingCards } from '@/components/LoadingCards'
import { EnPredictionCard } from '@/components/EnPredictionCard'
import { WeakSpotsSection } from '@/components/WeakSpotsSection'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

/** The student's own progress: their level per chapter (tests and practice), and how every graded test went over time. */
export function StudentProgressPage() {
  // Each part is shown at once on the way back to the page, then refreshed (lib/useCached).
  const progress = useCached<ProgressPointDto[]>('my-progress', getMyProgress)
  const points = progress.data
  const error = progress.error !== null && !points ? errorMessage(progress.error) : null
  // B: extras - without them the page still shows the grades.
  const gameC = useCached<Gamification>('my-gamification', getGamification)
  const game = gameC.data
  const board = useCached<Leaderboard | null>('my-leaderboard', getLeaderboard).data
  // the chapter views are extras: a failure says so instead of looking like no data, and can be retried
  const masteryC = useCached<ChapterMastery[]>('my-mastery', getMyMastery)
  const mastery = masteryC.data
  const enMasteryC = useCached<EnChapterMastery[]>('my-en-mastery', getMyEnMastery)
  const enMastery = enMasteryC.data
  const extrasFailed = (masteryC.error !== null && !mastery) || (enMasteryC.error !== null && !enMastery)

  return (
    <Page width="work">
      <PageHeader title="Progresul meu" description="Cât de bine stăpânești fiecare capitol și cum au mers testele notate." />

      {/* Moved here from Acasă: the EN estimate and the three weakest chapters (each loads its own data). */}
      <EnPredictionCard />
      <WeakSpotsSection />

      {game && (
        <HomeSection title="Obiectivul zilnic">
          <DailyGoalCard goal={game.dailyGoal} onChange={(dailyGoal) => gameC.update((g) => ({ ...g, dailyGoal }))} />
        </HomeSection>
      )}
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

      {extrasFailed && <LoadFailed message="Statisticile pe capitole nu s-au încărcat." onRetry={() => { void masteryC.reload(); void enMasteryC.reload() }} />}
      {mastery && (
        <HomeSection title="Pe capitole">
          <Card>
            <CardContent className="py-4">
              <MasteryList rows={mastery} audience="student" />
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {enMastery && enMastery.some((r) => r.questions > 0) && (
        <HomeSection title="Pe capitolele EN">
          <Card>
            <CardContent className="py-4">
              <EnMasteryList rows={enMastery} audience="student" />
            </CardContent>
          </Card>
        </HomeSection>
      )}
      {error && <ErrorState message={error} />}
      {progress.stale && <StaleNote onRetry={() => void progress.reload()} />}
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
    </Page>
  )
}
