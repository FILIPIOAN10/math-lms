import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { listSentReports, type SentReport } from '@/lib/api'
import { useCached } from '@/lib/useCached'

function day(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

/** 7.4: on the parent's page of a child, the reports the teacher sent for the parents' meetings (none: nothing shown). */
export function SentReportsSection({ childId }: { childId: number }) {
  // Shown at once on the way back, then refreshed (lib/useCached); a list that cannot load is simply left out.
  const reports = useCached<SentReport[]>(`sent-reports:${childId}`, () => listSentReports(childId)).data ?? []

  if (reports.length === 0) return null
  return (
    <Card>
      <CardContent className="space-y-2 py-4" data-testid="sent-reports">
        <h2 className="font-medium">Rapoarte pentru ședință</h2>
        <ul className="space-y-1 text-sm">
          {reports.map((r) => (
            <li key={r.id}>
              <Link to={`/parent/children/${childId}/rapoarte/${r.id}`} className="font-medium hover:underline">
                {r.className} · {day(r.from)} – {day(r.to)}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
