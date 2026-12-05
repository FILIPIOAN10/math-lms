import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getSimulationHistory, startSimulation, type SimulationHistory, type SimulationSummary } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { SIMULATION_MINUTES, formatGrade, simulationLink } from '@/lib/simulation'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * Simulare EN (6.3): the rules, „Încep simularea” and the past ones. The paper is drawn by the server from the
 * teacher's bank (SUBIECTUL I–III, what the student has not seen first, weak chapters favoured).
 */
export function SimulationIntroPage() {
  usePageTitle('Simulare EN')
  const navigate = useNavigate()
  const [history, setHistory] = useState<SimulationHistory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    getSimulationHistory().then(setHistory).catch((e) => setError(errorMessage(e)))
  }, [])

  async function begin() {
    setStarting(true)
    setStartError(null)
    try {
      const started = await startSimulation()
      navigate(`/quizzes/${started.quizId}/take?simulare=1`)
    } catch (e) {
      setStartError(errorMessage(e))
      setStarting(false)
    }
  }

  if (error) return <Page width="read"><ErrorState message={error} /></Page>
  if (!history) return <Page width="read"><LoadingCards /></Page>

  const running = history.simulations.find((s) => s.status === 'IN_PROGRESS')
  const canStart = Boolean(running) || history.leftThisWeek > 0

  return (
    <Page width="read">
      <PageHeader title="Simulare EN" description="Un subiect întreg, ca la examen, cu ceasul pornit." />
      <Card>
        <CardContent className="space-y-3 py-4">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>{SIMULATION_MINUTES} de minute, fără pauză: SUBIECTUL I (6 întrebări), al II-lea (6), al III-lea (6 probleme).</li>
            <li>Nota se calculează ca la examen: 10 puncte din oficiu, maximum 10.</li>
            <li>Ți-am pus mai multe întrebări din capitolele la care stai prost și mai ales întrebări pe care nu le-ai văzut.</li>
            <li>
              {history.grading === 'SELF'
                ? 'La final îți corectezi singur problemele după barem; grilele se corectează automat.'
                : 'La final, profesorul îți corectează problemele; grilele se corectează automat.'}
            </li>
            <li>Poți face {history.perWeek} pe săptămână. Îți mai rămân {history.leftThisWeek}.</li>
          </ul>
          {startError && <p role="alert" className="text-sm text-destructive">{startError}</p>}
          <Button onClick={begin} disabled={!canStart || starting} data-testid="simulation-start">
            {running ? 'Continuă simularea' : starting ? 'Pregătesc subiectul…' : 'Încep simularea'}
          </Button>
          {!canStart && <p className="text-sm text-muted-foreground">Ai terminat simulările de săptămâna asta. Revino luni.</p>}
        </CardContent>
      </Card>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Simulările tale</h2>
        {history.simulations.length === 0
          ? <p className="text-sm text-muted-foreground">Încă nicio simulare.</p>
          : <SimulationList simulations={history.simulations} linked grading={history.grading} />}
      </section>
    </Page>
  )
}

/** The past simulations; `linked` (the student's own) opens the report or the self-grading. */
export function SimulationList({ simulations, linked = false, grading }: {
  simulations: SimulationSummary[]
  linked?: boolean
  grading?: 'SELF' | 'TEACHER'
}) {
  return (
    <ul className="divide-y rounded-lg border" data-testid="simulation-list">
      {simulations.map((s) => {
        const link = linked ? simulationLink(s, grading) : null
        return (
          <li key={s.attemptId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <span>{formatDate(s.startedAt)}</span>
            <span className="text-muted-foreground">
              {s.grade !== null ? `Nota ${formatGrade(s.grade)}` : s.status === 'IN_PROGRESS' ? 'În lucru' : 'De corectat'}
              {s.selfGraded ? ' · autoevaluată' : ''}
            </span>
            {link && <Link to={link.to} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{link.label}</Link>}
          </li>
        )
      })}
    </ul>
  )
}
