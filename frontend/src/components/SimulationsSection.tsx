import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadFailed } from '@/components/LoadFailed'
import { buttonVariants } from '@/components/ui/button'
import type { SimulationSummary } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { formatGrade, simulationLink } from '@/lib/simulation'

type SimulationAction = (s: SimulationSummary) => { to: string; label: string } | null

/**
 * The past EN simulations: date, EN grade (or where it stands), points and time. The student's own (`linked`) open
 * the report or the self-grading; `action` gives another reader (the teacher) a way to the paper.
 */
export function SimulationList({ simulations, linked = false, grading, action }: {
  simulations: SimulationSummary[]
  linked?: boolean
  grading?: 'SELF' | 'TEACHER'
  action?: SimulationAction
}) {
  return (
    <ul className="divide-y rounded-lg border bg-card" data-testid="simulation-list">
      {simulations.map((s) => {
        const link = linked ? simulationLink(s, grading) : action ? action(s) : null
        return (
          <li key={s.attemptId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <span>{formatDate(s.startedAt)}</span>
            <span className="text-muted-foreground">
              {s.grade !== null ? `Nota ${formatGrade(s.grade)}` : s.status === 'IN_PROGRESS' ? 'În lucru' : 'De corectat'}
              {s.score !== null && ` · ${s.score} / ${s.maxScore} p`}
              {s.minutes > 0 && ` · ${s.minutes} min`}
              {s.selfGraded ? ' · autoevaluată' : ''}
            </span>
            {link && <Link to={link.to} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{link.label}</Link>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * „Simulări EN" on the parent's child page and the teacher's student page. Nothing at all while the student has none
 * (the pages are long enough); a list that cannot load says so.
 */
export function SimulationsSection({ load, action }: { load: () => Promise<SimulationSummary[]>; action?: SimulationAction }) {
  const [rows, setRows] = useState<SimulationSummary[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    load()
      .then((r) => !cancelled && setRows(r))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
    // `load` is a new arrow on every render of the page; the student is what matters, and the page remounts per student
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  if (failed) {
    return <LoadFailed message="Simulările EN nu s-au încărcat." onRetry={() => { setFailed(false); setAttempt((n) => n + 1) }} />
  }
  if (!rows || rows.length === 0) return null
  return (
    <section className="space-y-2" data-testid="simulations-section">
      <h2 className="font-medium">Simulări EN</h2>
      <SimulationList simulations={rows} action={action} />
    </section>
  )
}
