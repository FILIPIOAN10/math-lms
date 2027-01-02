import { Page } from '@/components/Page'
import { useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { Link } from 'react-router-dom'
import { ListCard, ListRow } from '@/components/ListCard'
import { buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { OfflineStrip } from '@/components/OfflineStrip'
import { PageHeader } from '@/components/PageHeader'
import { HomeSection } from '@/components/home/HomeBits'
import { useAuth } from '@/context/AuthContext'
import { type EnChapterMastery } from '@/lib/api'
import { useOfflineCopy } from '@/lib/offlineCopy'
import { queryKeys } from '@/lib/queryKeys'
import { useEnChapters, useMyEnMastery, useWeakSpots } from '@/lib/queries'
import { EN_AREAS, enPageForStudents, hasEnContent, inArea, rootsOf } from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { MASTERY_LABELS, masteryLevel, masteryTones } from '@/lib/mastery'
import { cn } from '@/lib/utils'
import { weakSpotGain } from '@/lib/weakSpots'
import { LoadingCards } from '@/components/LoadingCards'
import { StaleNote } from '@/components/StaleNote'

/**
 * The EN chapter pages, as students and parents browse them: algebra, then geometry. A chapter whose page the teacher
 * has not filled yet is listed (so the student sees what is coming) but does not open. A student also sees, from
 * their own answers, which chapters to go back to: named first, and marked on their rows.
 */
export function EnChaptersPage() {
  const { user } = useAuth()
  const isStudent = user?.role === 'STUDENT'
  // shown at once on the way back, then refreshed (lib/queries); the same list as the teacher's pages
  const chaptersQ = useEnChapters()
  const chapters = chaptersQ.data
  const offlineSince = useOfflineCopy(queryKeys.chapters.en(), chaptersQ.refetch)
  const error = chaptersQ.error && !chapters ? errorMessage(chaptersQ.error) : null
  const stale = chaptersQ.error !== null && chapters !== undefined
  // The marks are a help, not the page: without them the list still works. Same cache entry as "Progresul meu".
  const marks = useMyEnMastery(isStudent).data
  const mine = useMemo<ReadonlyMap<number, EnChapterMastery>>(
    () => new Map((marks ?? []).map((r) => [r.chapterId, r])),
    [marks],
  )

  // The box at the top is the app's one "start here" list („Ce merită exersat”, same cache entry), in its order.
  const spots = useWeakSpots(isStudent).data ?? []

  const roots = chapters ? rootsOf(chapters) : []
  const toRevise = roots.filter((c) => hasEnContent(c) && masteryLevel(mine.get(c.id)?.percent ?? null) === 'low')
  const named = new Set(spots.map((s) => s.chapterId))
  const othersMarked = toRevise.filter((c) => !named.has(c.id)).length

  return (
    <Page width="work">
      <PageHeader
        title="Capitole EN"
        breadcrumbs={isStudent ? [{ label: 'Exersez', to: '/exersez' }, { label: 'Capitole EN' }] : undefined}
        description="Materia și modele rezolvate pentru fiecare tip de exercițiu de la Evaluarea Națională."
        actions={<Link to="/dictionar" className={buttonVariants({ variant: 'outline' })}>Dicționar</Link>}
      />
      <OfflineStrip since={offlineSince}>Se deschid capitolele pe care le-ai mai citit pe acest dispozitiv.</OfflineStrip>
      {error && <ErrorState message={error} />}
      {stale && <StaleNote onRetry={() => void chaptersQ.refetch()} />}
      {!chapters && !error && <LoadingCards />}
      {chapters && spots.length > 0 && (
        <section
          data-testid="en-to-revise"
          aria-labelledby="en-to-revise-title"
          className="space-y-2 rounded-xl border border-primary/25 bg-primary-soft p-4"
        >
          <h2 id="en-to-revise-title" className="text-sm font-semibold">De recapitulat acum:</h2>
          {/* The same chapters as „Ce merită exersat”, each with its next step; the rest are marked on their rows. */}
          <ul className="space-y-3">
            {spots.map((spot) => {
              const gain = weakSpotGain(spot)
              return (
                <li key={spot.chapterId} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <Link
                      to={spot.lessonSectionId === null
                        ? `/capitole/${spot.lessonChapterId}`
                        : `/capitole/${spot.lessonChapterId}?sectiune=${spot.lessonSectionId}`}
                      className="block font-medium underline-offset-2 hover:underline"
                    >
                      {spot.code} · {spot.title}
                    </Link>
                    <span className="grade-number text-xs text-primary">
                      {spot.percent}% corect până acum{gain && ` · ${gain}`}
                    </span>
                  </span>
                  {spot.ready && (
                    <Link
                      to={`/capitole/${spot.chapterId}/exersare`}
                      className={cn(buttonVariants({ size: 'xs', variant: 'outline' }), 'shrink-0 bg-background')}
                    >
                      Exersează
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
          {othersMarked > 0 && (
            <p className="text-xs text-muted-foreground">
              {`Încă ${othersMarked} ${othersMarked === 1 ? 'capitol e marcat' : 'capitole sunt marcate'} mai jos.`}
            </p>
          )}
        </section>
      )}
      {chapters?.length === 0 && (
        <EmptyState title="Niciun capitol încă" body="Capitolele pentru Evaluarea Națională apar aici când profesorul le pregătește." />
      )}
      {chapters &&
        EN_AREAS.map((area) => {
          const list = inArea(roots, area.value)
          if (list.length === 0) return null
          return (
            <HomeSection key={area.value} title={area.label}>
              <ListCard label={area.label}>
                {list.map((c) => {
                  const level = masteryLevel(mine.get(c.id)?.percent ?? null)
                  const open = hasEnContent(c)
                  const details = (
                    // Always under the title: the count no longer jumps between the right side and the next line.
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{open ? enPageForStudents(c) : 'în pregătire'}</span>
                      {level !== 'none' && (
                        <span
                          data-testid={`en-level-${c.id}`}
                          className={cn('rounded-md px-1.5 py-0.5 font-medium', masteryTones('student')[level])}
                        >
                          {MASTERY_LABELS[level]} · {mine.get(c.id)?.percent}%
                        </span>
                      )}
                    </span>
                  )
                  const title = (
                    <span className="block">
                      <span className="mr-1 font-mono text-sm text-muted-foreground">{c.code}</span> {c.title}
                    </span>
                  )
                  return (
                    <ListRow key={c.id} className="p-0">
                      {open ? (
                        // The whole row opens the chapter, not only its title.
                        <Link
                          to={`/capitole/${c.id}`}
                          className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        >
                          <span className="min-w-0 flex-1">
                            {title}
                            {details}
                          </span>
                          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      ) : (
                        <div className="w-full px-4 py-2.5 text-muted-foreground">
                          {title}
                          {details}
                        </div>
                      )}
                    </ListRow>
                  )
                })}
              </ListCard>
            </HomeSection>
          )
        })}
    </Page>
  )
}
