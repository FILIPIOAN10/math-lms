import { Page } from '@/components/Page'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { LEVEL_NAMES } from '@/lib/differentiation'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useDifferentiatedLevels } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/**
 * 7.2: a differentiated homework's result per level - each student's best graded share on their own test, the level's
 * average, and who should go up a level next time. The teacher's page only: students never see their level.
 */
export function DifferentiatedLevelsPage() {
  const id = Number(useParams().id)
  // Another id has another key: the old data never shows while this one loads (lib/queries).
  const query = useDifferentiatedLevels(id)
  const { data, error } = query
  const stale = error !== null && data !== undefined

  if (!data) {
    return <Page width="read">{error !== null ? <ErrorState message={errorMessage(error)} /> : <LoadingCards />}</Page>
  }
  return (
    <Page width="read">
      <PageHeader
        title={data.title}
        description={`${data.className} · ${data.questionCount} întrebări de elev · termen ${formatDate(data.dueAt)} · ${data.chapters.join(', ')}`}
        actions={<Link to="/admin/assignments" className="text-sm text-primary underline-offset-4 hover:underline">Înapoi la teme</Link>}
      />
      {stale && <StaleNote onRetry={() => void query.refetch()} />}
      {data.levels.map((level) => (
        <Card key={level.level}>
          <CardContent className="space-y-2 py-3" data-testid={`level-${level.level}`}>
            <h2 className="font-semibold">
              {LEVEL_NAMES[level.level]}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {level.average == null ? 'încă nicio lucrare notată' : `media ${level.average}%`}
              </span>
            </h2>
            <ul className="divide-y text-sm">
              {level.students.map((s) => (
                <li key={s.studentId} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>
                    {/* Their own test: on the Teste list the students' tests are one row, all with the homework's title */}
                    <Link to={`/admin/quizzes/${s.quizId}`} className="hover:underline" title="Testul elevului">
                      {s.name}
                    </Link>
                    {s.overridden && <span className="ml-1 text-xs text-muted-foreground">(mutat de tine)</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    {s.percent != null ? <b>{s.percent}%</b> : <span className="text-muted-foreground">{s.handedIn ? 'de corectat' : 'nepredată'}</span>}
                    {s.suggestUp && (
                      <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success-foreground">
                        Data viitoare: nivelul {level.level + 1}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </Page>
  )
}
