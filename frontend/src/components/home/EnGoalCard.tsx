import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import type { EnGoalSummary } from '@/lib/api'
import { roCount } from '@/lib/format'
import { formatGrade } from '@/lib/grades'

/**
 * The student's home: the grade they aim for at the EN and how long is left, in one look. Without a target it asks for
 * one. The whole card leads to the plan; an exam already past shows no countdown.
 */
export function EnGoalCard({ goal }: { goal: EnGoalSummary }) {
  const daysLeft = goal.daysLeft !== null && goal.daysLeft >= 0 ? goal.daysLeft : null
  return (
    <Link to="/plan" data-testid="home-en-goal" className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <Card className="hover-lift">
        <CardContent className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">Evaluarea Națională</p>
            {goal.target === null ? (
              <p className="font-heading text-xl font-semibold">Alege-ți ținta</p>
            ) : (
              <p className="font-heading text-2xl font-semibold">
                Ținta <span className="marker tabular-nums">{formatGrade(goal.target)}</span>
              </p>
            )}
            {daysLeft !== null && (
              <p className="text-sm">{daysLeft === 0 ? 'Examenul e azi' : `Mai ai ${roCount(daysLeft, 'zi', 'zile')}`}</p>
            )}
          </div>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </CardContent>
      </Card>
    </Link>
  )
}
