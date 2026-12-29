import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { Page } from '@/components/Page'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PrincipalAverage } from '@/components/PrincipalAverage'
import { Card, CardContent } from '@/components/ui/card'
import { getPrincipalClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePrincipalClass } from '@/lib/queries'
import { AVERAGE_NOTE } from '@/lib/school'
import { usePageTitle } from '@/lib/usePageTitle'

/** 7.5 `/director/clase/:classId`: one class for the principal - its numbers and every test's average, no names. */
export function PrincipalClassPage({ load = getPrincipalClass }: { load?: typeof getPrincipalClass }) {
  const classId = Number(useParams().classId)
  const query = usePrincipalClass(classId, load)
  const detail = query.data ?? null
  const error = query.isError && !detail ? errorMessage(query.error) : null
  usePageTitle(detail?.name ?? 'Clasa')

  return (
    <Page width="work">
      <Link to="/" className="text-sm text-muted-foreground underline">← Clasele școlii</Link>
      {error && <ErrorState message={error} />}
      {!detail && !error && <LoadingCards cards={2} />}
      {detail && (
        <>
          <div>
            <h1 className="text-2xl font-semibold">{detail.name}</h1>
            <p className="text-sm text-muted-foreground">{detail.teachers.join(', ') || 'Fără profesor'}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-4" data-testid="principal-class-numbers">
            {[
              ['Media', <PrincipalAverage key="average" average={detail.average} hidden={detail.averageHidden} />],
              ['Elevi', String(detail.students)],
              ['Activi în 7 zile', String(detail.activeLast7Days)],
              ['Simulări EN', String(detail.simulations)],
            ].map(([label, value]) => (
              <Card key={label as string}>
                <CardContent className="p-4">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-bold tabular-nums">{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Testele clasei</h2>
            {detail.tests.length === 0 ? (
              <p className="text-sm text-muted-foreground">Clasa nu are încă teste.</p>
            ) : (
              <DataTable label="Testele clasei">
                  <thead>
                    <tr>
                      <Th>Test</Th>
                      <Th numeric>Lucrări notate</Th>
                      <Th numeric>Media</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.tests.map((t) => (
                      <Tr key={t.quizId}>
                        <Td>{t.title}</Td>
                        <Td numeric>{t.papers}</Td>
                        <Td numeric><PrincipalAverage average={t.average} hidden={t.averageHidden} /></Td>
                      </Tr>
                    ))}
                  </tbody>
                </DataTable>
            )}
            <p className="text-xs text-muted-foreground">{AVERAGE_NOTE}</p>
          </section>
        </>
      )}
    </Page>
  )
}
