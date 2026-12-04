import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { Card, CardContent } from '@/components/ui/card'
import { getPrincipalClass, type PrincipalClassDetail } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatPercent } from '@/lib/school'
import { usePageTitle } from '@/lib/usePageTitle'

/** 7.5 `/director/clase/:classId`: one class for the principal - its numbers and every test's average, no names. */
export function PrincipalClassPage({ load = getPrincipalClass }: { load?: typeof getPrincipalClass }) {
  const classId = Number(useParams().classId)
  const [detail, setDetail] = useState<PrincipalClassDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  usePageTitle(detail?.name ?? 'Clasa')

  useEffect(() => {
    load(classId).then(setDetail).catch((e) => setError(errorMessage(e)))
  }, [classId, load])

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-4">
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
              ['Media', formatPercent(detail.average)],
              ['Elevi', String(detail.students)],
              ['Activi în 7 zile', String(detail.activeLast7Days)],
              ['Simulări EN', String(detail.simulations)],
            ].map(([label, value]) => (
              <Card key={label}>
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
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 font-medium">Test</th>
                      <th className="py-1 text-right font-medium">Lucrări notate</th>
                      <th className="py-1 text-right font-medium">Media</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.tests.map((t) => (
                      <tr key={t.quizId} className="border-t">
                        <td className="py-1.5">{t.title}</td>
                        <td className="py-1.5 text-right tabular-nums">{t.papers}</td>
                        <td className="py-1.5 text-right tabular-nums">{formatPercent(t.average)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
