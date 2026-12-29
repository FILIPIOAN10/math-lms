import { AssignmentStatusTable } from '@/components/assignments/AssignmentStatusTable'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { AssignmentStudentStatus, AssignmentSummary } from '@/lib/api'
import { dueCountdown } from '@/lib/assignments'
import { formatDate, roCount } from '@/lib/format'

/** One homework on the teacher's list: its deadline, how many handed it in and, once asked, who. */
export function AssignmentCard({ assignment: a, now, selected, onToggle, status, onToggleStatus, menu, actionsFor }: {
  assignment: AssignmentSummary
  /** The moment the "in 3 days" labels count from. */
  now: number
  selected: boolean
  onToggle: () => void
  /** Its students, while "Cine a predat" is open. */
  status: AssignmentStudentStatus[] | null
  onToggleStatus: () => void
  menu: RowMenuItem[]
  actionsFor: (student: AssignmentStudentStatus) => RowMenuItem[]
}) {
  return (
    <Card id={`assignment-${a.id}`} className="scroll-mt-20">
      <CardContent data-testid="assignment-row" className="space-y-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-start gap-3">
          <input
            type="checkbox"
            aria-label={`Selectează ${a.quizTitle} · ${a.schoolClassName}`}
            className="mt-1 size-4 shrink-0 accent-primary"
            checked={selected}
            onChange={onToggle}
          />
          <div className="min-w-0">
            <p className="truncate font-medium">
              {a.quizTitle} <span className="font-normal text-muted-foreground">· {a.schoolClassName}</span>
              {a.availableFrom && (
                <span data-testid="assignment-scheduled" className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground">
                  Programată · apare {formatDate(a.availableFrom)}
                </span>
              )}
              {a.forStudents > 0 && (
                <span className="ml-2 rounded-full bg-info/15 px-2 py-0.5 text-xs font-medium text-info-foreground">
                  Recuperare · doar {roCount(a.forStudents, 'elev', 'elevi')}
                </span>
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              Termen: {formatDate(a.dueAt)} ({dueCountdown(a.dueAt, now)})
              {a.overdue && <span className="ml-2 font-medium text-destructive">termen depășit</span>}
            </p>
            <p className="text-sm" data-testid="assignment-counts">
              Predate {a.done}/{a.enrolled}
              {a.late > 0 && <> · cu întârziere {a.late}</>}
              {a.inProgress > 0 && <> · în lucru {a.inProgress}</>}
              {a.notStarted > 0 && <> · neîncepute {a.notStarted}</>}
              {a.excused > 0 && <> · scutiți {a.excused}</>}
            </p>
          </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onToggleStatus}>
              {status ? 'Ascunde' : 'Cine a predat'}
            </Button>
            <RowMenu
              label={`Mai multe acțiuni pentru ${a.quizTitle}`}
              items={menu}
            />
          </div>
        </div>

        {status && <AssignmentStatusTable status={status} actionsFor={actionsFor} />}
      </CardContent>
    </Card>
  )
}
