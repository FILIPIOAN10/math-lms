import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { getStudentWeakSpots, type ProgressPointDto, type WeakSpot } from '@/lib/api'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { gradeTrend } from '@/lib/studentSummary'
import { weakSpotGain, weakSpotReason } from '@/lib/weakSpots'
import { roCount } from '@/lib/format'
import { cn } from '@/lib/utils'

const DIRECTION = {
  up: { text: '↑ în creștere', tone: 'text-success-foreground' },
  down: { text: '↓ în scădere', tone: 'text-destructive' },
  flat: { text: '→ constant', tone: 'text-muted-foreground' },
} as const

/**
 * „Ce are de îmbunătățit” at the top of the teacher's page of one student: the average and where the grades are going,
 * then the (at most three) EN chapters where the student stands worst, said about the student, with the lesson to open.
 * The same numbers as the student's „La ce stau prost?”; no model is asked. Without the list the grade line still shows.
 */
export function StudentFocusCard({ studentId, progress }: { studentId: number; progress: ProgressPointDto[] }) {
  const [spots, setSpots] = useState<WeakSpot[] | null>(null)
  const trend = gradeTrend(progress)

  useEffect(() => {
    let cancelled = false
    getStudentWeakSpots(studentId)
      .then((list) => !cancelled && setSpots(list))
      .catch(() => !cancelled && setSpots([]))
    return () => {
      cancelled = true
    }
  }, [studentId])

  return (
    <HomeSection title="Ce are de îmbunătățit">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          {trend === null ? (
            <p className="text-muted-foreground">Încă nu are niciun test notat.</p>
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="student-trend">
              <span>
                Media:{' '}
                <span className={cn('font-semibold', GRADE_TEXT[gradeBand(trend.average)])}>nota {formatGrade(trend.average)}</span>
                <span className="text-muted-foreground"> din {roCount(trend.tests, 'test', 'teste')}</span>
              </span>
              {trend.tests > 1 && <span className="text-muted-foreground">Ultimele: {trend.last.map(formatGrade).join(' · ')}</span>}
              {trend.direction && <span className={DIRECTION[trend.direction].tone}>{DIRECTION[trend.direction].text}</span>}
            </p>
          )}
          {spots !== null && spots.length === 0 && trend !== null && (
            <p className="text-success-foreground">Niciun capitol sub 70%.</p>
          )}
          {spots?.map((spot) => (
            <div key={spot.chapterId} data-testid="student-weak-spot" className="space-y-1 border-t pt-3">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{spot.code} {spot.title}</span>
                <span className="tabular-nums text-destructive">{spot.percent}%</span>
              </p>
              {weakSpotGain(spot) && <p className="text-xs font-medium text-success-foreground">{weakSpotGain(spot)}</p>}
              <p className="text-muted-foreground">{weakSpotReason(spot, new Date(), 'teacher')}</p>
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
            </div>
          ))}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
