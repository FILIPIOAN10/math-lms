import { type QuizListSummary } from '@/lib/api'
import { formatDate, roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { cn } from '@/lib/utils'

/** How a test is doing at a glance: its size, the papers handed in, their mean grade and the homework deadline. */
export function QuizRowNumbers({ summary }: { summary: QuizListSummary }) {
  return (
    <p data-testid="quiz-numbers" className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
      <span>{roCount(summary.questions, 'întrebare', 'întrebări')}</span>
      <span>{roCount(summary.papers, 'lucrare', 'lucrări')}</span>
      {summary.average !== null && (
        <span>
          media{' '}
          <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(summary.average)])}>
            {formatGrade(summary.average)}
          </span>
        </span>
      )}
      {summary.dueAt && <span>Termen: {formatDate(summary.dueAt)}</span>}
    </p>
  )
}
