import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getSimulationReport, type SimulationReport } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { formatGrade, minutesLine } from '@/lib/simulation'
import { usePageTitle } from '@/lib/usePageTitle'

/** The report after a simulation (6.3): the grade against the target, time per section, where points were lost. */
export function SimulationReportPage() {
  usePageTitle('Raportul simulării')
  const attemptId = Number(useParams().attemptId)
  const [report, setReport] = useState<SimulationReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // another id: drop the old data at once and ignore its late answer
    setReport(null)
    setError(null)
    getSimulationReport(attemptId).then((d) => !cancelled && setReport(d)).catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [attemptId])

  if (error) return <Page width="read"><ErrorState message={error} /></Page>
  if (!report) return <Page width="read"><LoadingCards /></Page>

  // Until the problems are graded the total is not final: the points so far (the grile) are the sections' sum.
  const points = report.score ?? report.sections.reduce((sum, s) => sum + s.points, 0)
  const slowest = [...report.items].sort((a, b) => b.seconds - a.seconds).slice(0, 3).filter((i) => i.seconds > 0)

  return (
    <Page width="read">
      <PageHeader title="Raportul simulării" />
      <Card>
        <CardContent className="space-y-2 py-4" data-testid="simulation-grade">
          {report.grade !== null ? (
            <p className="text-2xl font-semibold">Nota {formatGrade(report.grade)}</p>
          ) : (
            <p className="text-lg font-medium">Grilele sunt corectate; problemele așteaptă corectura.</p>
          )}
          <p className="text-sm text-muted-foreground">
            {points} din {report.maxScore} puncte{report.score === null && ' până acum'}
            {report.target !== null && ` · ținta ta: ${formatGrade(report.target)}`}
            {report.selfGraded && ' · problemele corectate de tine'}
          </p>
          {report.selfGradingOpen && (
            <Link to={`/simulare/${attemptId}/autoevaluare`} className={buttonVariants({ size: 'sm' })}>
              Corectează-ți problemele
            </Link>
          )}
        </CardContent>
      </Card>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Timpul pe subiecte</h2>
        <ul className="divide-y rounded-lg border" data-testid="simulation-sections">
          {report.sections.map((s) => (
            <li key={s.section} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
              <span className="font-medium">{s.section}</span>
              <span className={s.seconds > s.recommendedMinutes * 60 * 1.25 ? 'text-warning-foreground' : 'text-muted-foreground'}>
                {minutesLine(s.seconds, s.recommendedMinutes)}
              </span>
              <span>{s.points} / {s.maxPoints} p</span>
            </li>
          ))}
        </ul>
        {slowest.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Cel mai mult ai stat la: {slowest.map((i) => `${i.number} (${Math.round(i.seconds / 60)} min)`).join(', ')}.
          </p>
        )}
      </section>

      {report.lostChapters.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Unde ai pierdut puncte</h2>
          <ul className="divide-y rounded-lg border" data-testid="simulation-lost">
            {report.lostChapters.map((c) => (
              <li key={c.chapterId} className="flex justify-between gap-2 px-3 py-2 text-sm">
                <span>{c.code} · {c.title}</span>
                <span>−{c.lost} p</span>
              </li>
            ))}
          </ul>
          <Link to="/caiet-greseli" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Deschide caietul de greșeli</Link>
        </section>
      )}

      {report.previous.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Simulările de dinainte</h2>
          <ul className="divide-y rounded-lg border">
            {report.previous.map((p) => (
              <li key={p.attemptId} className="flex justify-between gap-2 px-3 py-2 text-sm">
                <span>{formatDate(p.startedAt)}</span>
                <span>{p.grade !== null ? formatGrade(p.grade) : '—'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Link to="/simulare" className={buttonVariants({ variant: 'outline' })}>Înapoi la simulări</Link>
    </Page>
  )
}
