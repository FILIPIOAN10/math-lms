import { LoadFailed } from '@/components/LoadFailed'
import { Link } from 'react-router-dom'
import { errorKind } from '@/lib/errors'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { useExplanationRequests } from '@/lib/queries'
import { roCount } from '@/lib/format'

/**
 * The teacher's tests where students asked „De ce am greșit?” and are waiting: each opens its Statistici, where the
 * options asked about say how many asked. Nothing at all when nobody is waiting or the list cannot be read.
 */
export function ExplanationRequestsSection() {
  const query = useExplanationRequests()
  // switched off or not allowed stays silent; a failed load says so
  const kind = query.isError ? errorKind(query.error) : null
  const failed = !query.isFetching && (kind === 'server' || kind === 'offline')
  const rows = query.isError ? [] : (query.data ?? [])

  if (failed) return <LoadFailed message="Întrebările „De ce am greșit?” nu s-au încărcat." onRetry={() => void query.refetch()} />
  if (rows.length === 0) return null
  return (
    <HomeSection title="Elevii întreabă „De ce am greșit?”">
      <Card>
        <CardContent className="p-0">
          <ul className="divide-y text-sm">
            {rows.map((row) => (
              <li key={row.quizId}>
                {/* Statistici opens on „Pe elevi”; the options and the box for the explanation are on „Pe întrebări” */}
                <Link to={`/admin/quizzes/${row.quizId}/stats?vezi=intrebari`} className="flex flex-wrap items-baseline justify-between gap-x-4 px-3 py-2 hover:bg-muted">
                  <span className="font-medium">{row.quizTitle}</span>
                  <span className="text-xs text-muted-foreground">
                    {roCount(row.students, 'elev', 'elevi')}, {roCount(row.options, 'variantă', 'variante')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
