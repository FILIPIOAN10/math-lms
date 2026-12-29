import type { QuizSummary } from '@/lib/api'

export function QuizStatusBadge({ status }: { status: QuizSummary['status'] }) {
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${
        status === 'PUBLISHED'
          ? 'bg-success/15 text-success-foreground'
          : 'bg-warning/15 text-warning-foreground'
      }`}
    >
      {status === 'PUBLISHED' ? 'Publicat' : 'Ciornă'}
    </span>
  )
}
