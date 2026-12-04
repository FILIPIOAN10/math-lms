import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { listSentReports, type SentReport } from '@/lib/api'

function day(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

/** 7.4: on the parent's page of a child, the reports the teacher sent for the parents' meetings (none: nothing shown). */
export function SentReportsSection({ childId }: { childId: number }) {
  const [reports, setReports] = useState<SentReport[]>([])

  useEffect(() => {
    let cancelled = false
    listSentReports(childId).then((list) => !cancelled && setReports(list)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [childId])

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
