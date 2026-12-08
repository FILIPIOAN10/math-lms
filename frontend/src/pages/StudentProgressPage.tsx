import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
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
import { BadgeGrid, DailyGoalCard } from '@/components/Gamification'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/lib/errors'
import { PageHeader } from '@/components/PageHeader'
import { HomeSection } from '@/components/home/HomeBits'
import { MasteryList } from '@/components/MasteryList'
import { EnMasteryList } from '@/components/EnMasteryList'
import { LoadingCards } from '@/components/LoadingCards'
import { EnPredictionCard } from '@/components/EnPredictionCard'
import { WeakSpotsSection } from '@/components/WeakSpotsSection'

/** The student's own progress: their level per chapter (tests and practice), and how every graded test went over time. */
export function StudentProgressPage() {
  const [points, setPoints] = useState<ProgressPointDto[] | null>(null)
  const [mastery, setMastery] = useState<ChapterMastery[] | null>(null)
  const [enMastery, setEnMastery] = useState<EnChapterMastery[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [game, setGame] = useState<Gamification | null>(null)
  const [board, setBoard] = useState<Leaderboard | null>(null)

  // the chapter views are extras: a failure says so instead of looking like no data, and can be retried
  const [extrasFailed, setExtrasFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    // B: extras - without them the page still shows the grades.
    getGamification().then((g) => !cancelled && setGame(g)).catch(() => undefined)
    getLeaderboard().then((b) => !cancelled && setBoard(b)).catch(() => undefined)
    getMyProgress()
      .then((p) => !cancelled && setPoints(p))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    getMyMastery()
      .then((m) => !cancelled && setMastery(m))
      .catch(() => !cancelled && setExtrasFailed(true))
    getMyEnMastery()
      .then((m) => !cancelled && setEnMastery(m))
      .catch(() => !cancelled && setExtrasFailed(true))
    return () => {
      cancelled = true
    }
  }, [attempt])

  return (
    <Page width="work">
      <PageHeader title="Progresul meu" description="Cât de bine stăpânești fiecare capitol și cum au mers testele notate." />

      {/* Moved here from Acasă: the EN estimate and the three weakest chapters (each loads its own data). */}
      <EnPredictionCard />
      <WeakSpotsSection />

      {game && (
        <HomeSection title="Obiectivul zilnic">
          <DailyGoalCard goal={game.dailyGoal} onChange={(dailyGoal) => setGame({ ...game, dailyGoal })} />
        </HomeSection>
      )}
      {game && (
        <HomeSection title="Insignele mele">
          <BadgeGrid badges={game.badges} />
        </HomeSection>
      )}
      {board && (
        <HomeSection title={`Clasamentul săptămânii · ${board.className}`}>
          <Card data-testid="leaderboard">
            <CardContent className="py-2">
              <p className="pb-2 text-xs text-muted-foreground">Întrebări răspunse de luni. Ceilalți colegi nu au nume aici.</p>
              <ol className="divide-y">
                {board.rows.map((r) => (
                  <li key={`${r.rank}-${r.name}`} className={cn('flex items-center justify-between gap-3 py-2 text-sm', r.me && 'font-semibold text-primary')}>
                    <span><span className="inline-block w-7 text-muted-foreground">{r.rank}.</span>{r.name}</span>
                    <span>{r.questions}</span>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {extrasFailed && <LoadFailed message="Statisticile pe capitole nu s-au încărcat." onRetry={() => { setExtrasFailed(false); setAttempt((n) => n + 1) }} />}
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
