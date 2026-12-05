import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { type ClassGoalRow } from '@/lib/api'
import { formatGrade, formatRange } from '@/lib/enPrediction'

/**
 * „Nota estimată la EN și ținta" for a class: each student's estimate, the target they picked and, in red, „în urmă"
 * when they are more than 0,3 under the straight line to it. A name opens the student's page, where their plan is.
 */
export function ClassGoalsTable({ rows }: { rows: ClassGoalRow[] }) {
  return (
    <Card>
      <CardContent className="p-0">
        <DataTable label="Nota estimată la EN și ținta">
          <thead>
            <tr>
              <Th>Elev</Th>
              <Th numeric>Prognoză</Th>
              <Th numeric>Țintă</Th>
              <Th><span className="sr-only">Ritm</span></Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.studentId}>
                <Th scope="row">
                  <Link to={`/admin/students/${r.studentId}`} className="hover:underline">{r.fullName}</Link>
                </Th>
                <Td numeric
                    title={r.low !== null && r.high !== null ? formatRange(r.low, r.high) : undefined}>
                  {r.grade === null ? <span className="text-muted-foreground">prea puține răspunsuri</span> : '~' + formatGrade(r.grade)}
                </Td>
                <Td numeric>
                  {r.target === null ? <span className="text-muted-foreground">fără țintă</span> : formatGrade(r.target)}
                </Td>
                <Td>
                  {r.behind && (
                    <Badge variant="destructive"
                           title={r.expectedToday === null ? undefined : `Azi ar trebui să fie pe la ~${formatGrade(r.expectedToday)}`}>
                      în urmă
                    </Badge>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
      </CardContent>
    </Card>
  )
}
