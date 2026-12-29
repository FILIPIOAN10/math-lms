import { usePrincipalClasses } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PrincipalAverage } from '@/components/PrincipalAverage'
import { Card, CardContent } from '@/components/ui/card'
import { listPrincipalClasses } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { AVERAGE_NOTE } from '@/lib/school'

/**
 * 7.5: the principal's board - one card per class of the school, in numbers only (no student names): students, the
 * teachers, the average of graded tests, how many were active this week, papers this month, EN simulations.
 */
export function PrincipalHome({ load = listPrincipalClasses }: { load?: typeof listPrincipalClasses }) {
  // shown at once on the way back home, then refreshed (lib/queries)
  const query = usePrincipalClasses(load)
  const classes = query.data
  const error = query.error && !classes ? errorMessage(query.error) : null
  const stale = query.error !== null && classes !== undefined

  if (error) return <ErrorState message={error} />
  if (!classes) return <LoadingCards cards={3} />
  if (classes.length === 0) {
    return <EmptyState title="Nicio clasă încă" body="Școala nu are clase sau contul tău nu e pus încă într-o școală." />
  }

  return (
    <section className="space-y-3" data-testid="principal-home">
      {stale && <StaleNote onRetry={() => void query.refetch()} />}
      <h2 className="text-lg font-semibold">Clasele școlii</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((c) => (
          <Link key={c.id} to={`/director/clase/${c.id}`} className="rounded-xl focus-visible:outline-2">
            <Card className="h-full transition hover:border-primary">
              <CardContent className="space-y-2 p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{c.name}</h3>
                  <span className="text-2xl font-bold tabular-nums"><PrincipalAverage average={c.average} hidden={c.averageHidden} /></span>
                </div>
                <p className="text-sm text-muted-foreground">{c.teachers.join(', ') || 'Fără profesor'}</p>
                <dl className="grid grid-cols-2 gap-1 text-sm">
                  <dt className="text-muted-foreground">Elevi</dt><dd className="text-right tabular-nums">{c.students}</dd>
                  <dt className="text-muted-foreground">Activi în 7 zile</dt><dd className="text-right tabular-nums">{c.activeLast7Days}</dd>
                  <dt className="text-muted-foreground">Lucrări în 30 de zile</dt><dd className="text-right tabular-nums">{c.papersLast30Days}</dd>
                  <dt className="text-muted-foreground">Simulări EN</dt><dd className="text-right tabular-nums">{c.simulations}</dd>
                </dl>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Media = procentul de puncte obținut la testele notate în ultimele 120 de zile (fără exersare și simulări). {AVERAGE_NOTE}</p>
    </section>
  )
}
