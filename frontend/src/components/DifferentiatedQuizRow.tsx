import { Link } from 'react-router-dom'
import { ListRow } from '@/components/ListCard'
import { buttonVariants } from '@/components/ui/button'
import type { DifferentiatedHomework } from '@/lib/api'
import { formatDate, roCount } from '@/lib/format'

/**
 * 7.2 on the Teste list: a differentiated homework's tests (one per student, all under the homework's title) as one
 * row. Its box ticks every one of them, so "Șterge selectate" still removes them; each student's own test opens from
 * the results by level, where their name is.
 */
export function DifferentiatedQuizRow({ homework, tests, checked, onToggle }: {
  homework: DifferentiatedHomework
  /** How many of its tests the list shows. */
  tests: number
  checked: boolean
  onToggle: () => void
}) {
  const results = `/admin/teme-diferentiate/${homework.id}`
  return (
    <ListRow data-testid="quiz-group-row">
      <input
        type="checkbox"
        aria-label={`Selectează testele temei ${homework.title}`}
        className="mt-1 size-4 shrink-0 self-start accent-primary"
        checked={checked}
        onChange={onToggle}
      />
      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={results} className="truncate font-medium hover:underline">
            {homework.title}
          </Link>
          <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
            Diferențiată · {roCount(tests, 'elev', 'elevi')}
          </span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          Clasa: {homework.className} · un test pentru fiecare elev · termen {formatDate(homework.dueAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link to={results} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          Rezultate pe niveluri
        </Link>
      </div>
    </ListRow>
  )
}
