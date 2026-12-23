import { Fold } from '@/components/home/HomeBits'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import type { ClassSummary, SchoolClass } from '@/lib/api'
import { formatDay, roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { cn } from '@/lib/utils'

/** The line under a class's name: how many students and tests, the mean grade, whose class it is, and `note`. */
export function ClassNumbers({ summary, teacherName, note }: {
  summary: ClassSummary | null
  teacherName: string | null
  note?: string
}) {
  if (!summary && !teacherName && !note) return null
  return (
    <p data-testid="class-summary" className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
      {summary && (
        <>
          <span>{roCount(summary.students, 'elev', 'elevi')}</span>
          <span>{roCount(summary.quizzes, 'test', 'teste')}</span>
          {summary.average === null ? (
            <span>fără note încă</span>
          ) : (
            <span>
              media{' '}
              <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(summary.average)])}>
                {formatGrade(summary.average)}
              </span>
            </span>
          )}
        </>
      )}
      {teacherName && <span>Profesor: {teacherName}</span>}
      {note && <span>{note}</span>}
    </p>
  )
}

/** „Arhivă”, folded under the teacher's classes: the ones of past years, each opening its gradebook. */
export function ClassArchive({ classes, summaries, teacherOf, onOpen, menuOf }: {
  classes: SchoolClass[]
  summaries: Record<number, ClassSummary>
  teacherOf: (c: SchoolClass) => string | null
  onOpen: (c: SchoolClass) => void
  menuOf: (c: SchoolClass) => RowMenuItem[]
}) {
  return (
    <Fold title="Arhivă" hint={roCount(classes.length, 'clasă', 'clase')} testId="class-archive">
      <ul className="divide-y divide-border">
        {classes.map((c) => ({ c, menu: menuOf(c) })).map(({ c, menu }) => (
          <li key={c.id} data-testid="archived-class"
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="truncate font-medium">{c.name}</p>
              <ClassNumbers summary={summaries[c.id] ?? null} teacherName={teacherOf(c)}
                            note={`arhivată pe ${formatDay(c.archivedAt ?? null)}`} />
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => onOpen(c)}>Deschide</Button>
              {menu.length > 0 && <RowMenu label={`Mai multe acțiuni pentru ${c.name}`} items={menu} />}
            </div>
          </li>
        ))}
      </ul>
    </Fold>
  )
}
