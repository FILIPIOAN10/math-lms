import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { HomeEmpty, HomeSection } from '@/components/home/HomeBits'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { getChildLatestDigest, getMyLatestDigest, type WeeklyDigest } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { digestWeekLabel } from '@/lib/gamification'
import { scoreLine } from '@/lib/grades'

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Card>
      <CardContent className="space-y-0.5 py-3">
        <p className="text-2xl font-semibold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  )
}

/**
 * C: "Săptămâna ta" - Monday's summary of the week before, for the student (`/saptamana`) or a parent's child
 * (`/parent/children/:childId/saptamana`). Before the first Monday: when it comes.
 */
export function WeeklyDigestPage() {
  const { childId } = useParams()
  const [digest, setDigest] = useState<WeeklyDigest | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // another child: drop the old summary at once
    setDigest(undefined)
    setError(null)
    ;(childId ? getChildLatestDigest(Number(childId)) : getMyLatestDigest())
      .then((d) => !cancelled && setDigest(d))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [childId])

  const parent = childId !== undefined
  const title = parent ? (digest ? `Săptămâna lui ${digest.studentName}` : 'Săptămâna copilului') : 'Săptămâna ta'
  return (
    <div className="p-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader
          title={title}
          description={digest ? digestWeekLabel(digest.weekStart, digest.weekEnd) : 'Rezumatul vine lunea dimineața.'}
          breadcrumbs={parent ? [{ label: 'Acasă', to: '/' }, { label: 'Copilul', to: `/parent/children/${childId}` }] : undefined}
        />
        {error && <ErrorState message={error} />}
        {digest === undefined && !error && <LoadingCards />}
        {digest === null && (
          <HomeEmpty>Primul rezumat vine luni dimineață, cu tot ce s-a lucrat în săptămâna dinainte.</HomeEmpty>
        )}
        {digest && digest.quiet && (
          <Card data-testid="digest-quiet">
            <CardContent className="space-y-2 py-4">
              <p className="font-medium">{parent ? 'O săptămână liniștită.' : 'Săptămâna trecută a fost liniștită.'}</p>
              <p className="text-sm text-muted-foreground">
                {parent ? 'Niciun test și nicio recapitulare. Câteva minute pe zi ajută mult.'
                  : 'Nicio problemă — începe azi cu câteva întrebări de recapitulat.'}
              </p>
              {!parent && <Link to="/review" className={buttonVariants({ size: 'sm' })}>Începe recapitularea</Link>}
            </CardContent>
          </Card>
        )}
        {digest && !digest.quiet && (
          <>
            <div data-testid="digest-stats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat value={digest.questions} label={digest.questions === 1 ? 'întrebare' : 'întrebări'} />
              <Stat value={digest.testsHandedIn} label={digest.testsHandedIn === 1 ? 'test predat' : 'teste predate'} />
              <Stat value={digest.activeDays} label={digest.activeDays === 1 ? 'zi cu lucru' : 'zile cu lucru'} />
              <Stat value={digest.minutes} label="minute (estimat)" />
            </div>
            {digest.grades.length > 0 && (
              <HomeSection title="Note">
                <Card>
                  <CardContent className="divide-y py-1">
                    {digest.grades.map((g, i) => (
                      <p key={i} className="flex justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate">{g.quizTitle}</span>
                        <span className="shrink-0 font-medium">{scoreLine(g.score, g.maxScore)}</span>
                      </p>
                    ))}
                  </CardContent>
                </Card>
              </HomeSection>
            )}
            {digest.badges.length > 0 && (
              <HomeSection title="Insigne noi">
                <Card><CardContent className="py-3 text-sm">{digest.badges.join(' · ')}</CardContent></Card>
              </HomeSection>
            )}
            <Card>
              <CardContent className="space-y-1 py-3 text-sm">
                {digest.homeworkMissed > 0
                  ? <p>{roCount(digest.homeworkMissed, 'temă nepredată', 'teme nepredate')} la termen.</p>
                  : <p>Toate temele cu termen în săptămâna asta au fost predate.</p>}
                {digest.streak > 0 && <p>Seria la recapitulare: {roCount(digest.streak, 'zi', 'zile')}.</p>}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
