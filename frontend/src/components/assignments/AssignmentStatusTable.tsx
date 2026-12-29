import { Link } from 'react-router-dom'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import type { AssignmentState, AssignmentStudentStatus } from '@/lib/api'
import { formatDate } from '@/lib/format'

const STATE_LABEL: Record<AssignmentState, string> = {
  NOT_STARTED: 'Neînceput',
  IN_PROGRESS: 'În lucru',
  SUBMITTED: 'Predat — în corectare',
  GRADED: 'Predat și notat',
}

/** Who handed a homework in, student by student, with each one's exceptions in a menu. */
export function AssignmentStatusTable({ status, actionsFor }: {
  status: AssignmentStudentStatus[]
  actionsFor: (student: AssignmentStudentStatus) => RowMenuItem[]
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="assignment-status">
        <thead className="text-left text-muted-foreground">
          <tr><th className="py-1">Elev</th><th>Stare</th><th>Predat</th><th>Notă</th><th><span className="sr-only">Excepții</span></th></tr>
        </thead>
        <tbody>
          {status.map((s) => (
            <tr key={s.studentId} className="border-t">
              <td className="py-1">
                <Link to={`/admin/students/${s.studentId}`} className="hover:underline">{s.fullName}</Link>
                {s.ownDueAt && !s.excused && (
                  <span data-testid="own-due" className="block text-xs text-muted-foreground">
                    termen propriu: {formatDate(s.ownDueAt)}
                  </span>
                )}
              </td>
              <td>{s.excused ? <span className="font-medium text-info-foreground">Scutit</span> : STATE_LABEL[s.state]}</td>
              <td>
                {s.submittedAt ? formatDate(s.submittedAt) : '—'}
                {s.late && <span className="ml-1 text-warning-foreground">(cu întârziere)</span>}
              </td>
              <td>{s.score ?? '—'}</td>
              <td className="text-right">
                <RowMenu label={`Excepții pentru ${s.fullName}`} items={actionsFor(s)} />
              </td>
            </tr>
          ))}
          {status.length === 0 && (
            <tr><td colSpan={5} className="py-2 text-muted-foreground">Niciun elev înscris în această clasă.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
