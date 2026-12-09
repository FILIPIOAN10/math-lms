import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { getWeakSpots, type WeakSpot } from '@/lib/api'
import { weakSpotGain, weakSpotReason } from '@/lib/weakSpots'
import { useCached } from '@/lib/useCached'

/**
 * „La ce stau prost?” on the student's progress page: the app's one "start here" list - the (at most three) weak EN
 * chapters, the one that raises the EN estimate most first, from their own answers only - each with why, in numbers,
 * and what to do: read the lesson, practise the chapter. No AI involved. The other "where to begin" boxes (EN map,
 * chapters page, parent and teacher views) show this same list rather than ranking on their own.
 * Nothing at all when the list cannot be read.
 */
export function WeakSpotsSection() {
  // Shown at once on the way back, then refreshed (lib/useCached); a box that cannot load is simply left out.
  const spots = useCached<WeakSpot[]>('my-weak-spots', getWeakSpots).data

  if (spots === null) return null
  return (
    <HomeSection title="La ce stau prost?">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          {spots.length === 0 ? (
            <p className="text-success-foreground">Nu ai niciun capitol sub 70%. Ține-o tot așa!</p>
          ) : (
            spots.map((spot) => (
              <div key={spot.chapterId} data-testid="weak-spot" className="space-y-1.5 border-b pb-3 last:border-b-0 last:pb-0">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{spot.code} {spot.title}</span>
                  <span className="font-semibold tabular-nums text-primary">{spot.percent}%</span>
                </p>
                {weakSpotGain(spot) && (
                  <p className="text-xs font-medium text-success-foreground">{weakSpotGain(spot)}</p>
                )}
                <p className="text-muted-foreground">{weakSpotReason(spot)}</p>
                <div className="flex flex-wrap gap-2">
                  {spot.ready && (
                    <Link
                      to={spot.lessonSectionId === null
                        ? `/capitole/${spot.lessonChapterId}`
                        : `/capitole/${spot.lessonChapterId}?sectiune=${spot.lessonSectionId}`}
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      Deschide lecția
                    </Link>
                  )}
                  <Link to={`/capitole/${spot.chapterId}/exersare`} className={buttonVariants({ size: 'sm' })}>
                    Exersează capitolul
                  </Link>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
