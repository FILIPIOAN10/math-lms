import { MathContent } from '@/components/MathContent'
import { Bar, HardestBadge } from '@/components/stats/Bar'
import type { PartStat } from '@/lib/api'
import { GRADE_FILL, gradeBand, romanianGrade } from '@/lib/grades'
import { averageText, pointsText } from '@/lib/quizStats'

/**
 * How the class did at a problem, requirement by requirement: the average, how many students have all the points and how
 * many have none. A problem without requirements has one row, whose average is written under the question as before.
 */
export function ProblemStats({ parts, graded, hardestPartId }: {
  parts: PartStat[]
  graded: number
  /** The requirement marked „cel mai greu”; null = none of these. */
  hardestPartId: number | null
}) {
  return (
    <ul className="space-y-3" data-testid="stats-parts">
      {parts.map((part) => {
        const grade = romanianGrade(part.averagePoints, part.points) // null = worth nothing, so no bar
        return (
          <li key={part.partId ?? 'all'} className="space-y-1 text-sm" data-testid="stats-part">
            {part.label !== null && (
              <div className="flex items-start gap-2">
                <span className="shrink-0 font-semibold">{part.label})</span>
                <MathContent className="min-w-0 flex-1">{part.statement ?? ''}</MathContent>
                {part.partId === hardestPartId && <HardestBadge />}
              </div>
            )}
            {grade !== null && (
              <>
                <Bar fraction={part.averagePoints / part.points} fill={GRADE_FILL[gradeBand(grade)]} />
                <p className="text-xs text-muted-foreground">
                  {part.label !== null && `${averageText(part)} · `}{pointsText(part, graded)}
                </p>
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}
