import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { HomeEmpty } from '@/components/home/HomeBits'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { StaleNote } from '@/components/StaleNote'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { errorMessage } from '@/lib/errors'
import { useYearSummary } from '@/lib/queries'
import { quietYear, timeWorked, yearLabel } from '@/lib/schoolYearSummary'

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Card>
      <CardContent className="space-y-0.5 py-3">
        <p className="text-2xl font-semibold">{value.toLocaleString('ro-RO')}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  )
}

/** „Anul tău în cifre": the school year so far, for the student (`/anul-meu`) or a parent's child, with a diploma to print. */
export function YearPage() {
  const { childId } = useParams()
  const parent = childId !== undefined
  const query = useYearSummary(parent ? Number(childId) : undefined)
  const year = query.data
  const error = query.error && !year ? errorMessage(query.error) : null
  const quiet = year ? quietYear(year) : false
  const time = timeWorked(year?.minutes ?? 0)

  return (
    <Page width="read">
      <PageHeader
        title={parent ? 'Anul copilului în cifre' : 'Anul tău în cifre'}
        description={year ? `${parent ? `${year.studentName}, anul` : 'Anul'} școlar ${yearLabel(year.startYear)}, până azi.` : undefined}
        breadcrumbs={parent
          ? [{ label: 'Acasă', to: '/' }, { label: 'Copilul', to: `/parent/children/${childId}` }]
          : [{ label: 'Progresul meu', to: '/progress' }]}
        actions={year && !quiet && (
          <Link to={parent ? `/parent/children/${childId}/diploma` : '/anul-meu/diploma'} target="_blank"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Tipărește diploma
          </Link>
        )}
      />
      {error && <ErrorState message={error} />}
      {query.error !== null && year && <StaleNote onRetry={() => void query.refetch()} />}
      {!year && !error && <LoadingCards />}
      {year && quiet && (
        <HomeEmpty>Încă nimic lucrat în anul școlar {yearLabel(year.startYear)}. Cifrele apar după primul test sau prima recapitulare.</HomeEmpty>
      )}
      {year && !quiet && (
        <>
          <div data-testid="year-stats" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat value={year.questions} label={year.questions === 1 ? 'întrebare lucrată' : 'întrebări lucrate'} />
            <Stat value={time.value} label={`${time.label} de lucru, aproximativ`} />
            <Stat value={year.tests} label={year.tests === 1 ? 'test dat' : 'teste date'} />
            <Stat value={year.mistakesLearned} label={year.mistakesLearned === 1 ? 'greșeală învățată' : 'greșeli învățate'} />
            <Stat value={year.badges} label={year.badges === 1 ? 'insignă câștigată' : 'insigne câștigate'} />
          </div>
          {(year.best || year.grown) && (
            <Card>
              <CardContent className="space-y-3 py-4" data-testid="year-chapters">
                {year.best && (
                  <div>
                    <h2 className="text-sm text-muted-foreground">Capitolul cel mai bun</h2>
                    <p className="font-medium">{year.best.title}, {year.best.percent}%</p>
                  </div>
                )}
                {year.grown && (
                  <div>
                    <h2 className="text-sm text-muted-foreground">Cea mai mare creștere</h2>
                    <p className="font-medium">{year.grown.title}, de la {year.grown.from}% la {year.grown.to}%</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </Page>
  )
}
