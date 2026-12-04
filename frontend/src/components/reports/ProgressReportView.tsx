import { type ProgressReport } from '@/lib/api'
import { formatGrade } from '@/lib/grades'
import { cn } from '@/lib/utils'

function day(iso: string | null) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

function pct(part: number, total: number) {
  return total === 0 ? 0 : Math.round((100 * part) / total)
}

/**
 * 7.4: the one-page report for the parents' meeting. One component for the teacher's preview, the parent's page and
 * the printed page (A4, compact): grades against the class average only, EN chapters as bars, the EN estimate and the
 * goal, homework and recap activity, three strengths and three things to work on, the teacher's comment.
 */
export function ProgressReportView({ report, className }: { report: ProgressReport; className?: string }) {
  const { homework, activity, estimate } = report
  return (
    <article className={cn('space-y-4 bg-white text-sm text-black', className)} data-testid="progress-report">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
        <div>
          <h2 className="text-lg font-semibold">{report.studentName}</h2>
          <p className="text-neutral-600">
            {report.className} · {day(report.from)} – {day(report.to)}
            {report.teacherName && <> · Profesor: {report.teacherName}</>}
          </p>
        </div>
        {report.sharedAt && <p className="text-xs text-neutral-600">Trimis pe {day(report.sharedAt.slice(0, 10))}</p>}
      </header>

      <section className="break-inside-avoid">
        <h3 className="mb-1 font-semibold">Note</h3>
        {report.grades.length === 0 ? (
          <p className="text-neutral-600">Niciun test notat în perioadă.</p>
        ) : (
          <table className="w-full border-collapse" data-testid="report-grades">
            <thead>
              <tr className="border-b text-left text-xs text-neutral-600"><th className="py-0.5">Test</th><th>Data</th><th className="text-right">Nota</th><th className="text-right">Media clasei</th></tr>
            </thead>
            <tbody>
              {report.grades.map((g, i) => (
                <tr key={i} className="border-b">
                  <td className="py-0.5">{g.title}</td>
                  <td>{day(g.date)}</td>
                  <td className="text-right font-medium">{formatGrade(g.grade)}</td>
                  <td className="text-right text-neutral-600">{g.classAverage == null ? '—' : formatGrade(g.classAverage)}</td>
                </tr>
              ))}
              <tr>
                <td className="py-0.5 font-semibold" colSpan={2}>Media</td>
                <td className="text-right font-semibold">{report.average == null ? '—' : formatGrade(report.average)}</td>
                <td className="text-right text-neutral-600">{report.classAverage == null ? '—' : formatGrade(report.classAverage)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <section className="break-inside-avoid">
          <h3 className="mb-1 font-semibold">Progres pe capitole EN</h3>
          {report.chapters.length === 0 ? (
            <p className="text-neutral-600">Încă nicio întrebare de EN notată.</p>
          ) : (
            <ul className="space-y-0.5" data-testid="report-chapters">
              {report.chapters.map((c) => (
                <li key={c.code} className="flex items-center gap-2 text-xs">
                  <span className="w-28 truncate" title={c.title}>{c.code} {c.title}</span>
                  <span className="h-2 flex-1 rounded bg-neutral-200">
                    <span className={cn('block h-2 rounded', c.percent >= 70 ? 'bg-emerald-600' : c.percent >= 50 ? 'bg-amber-500' : 'bg-red-500')}
                      style={{ width: `${c.percent}%` }} />
                  </span>
                  <span className="w-9 text-right">{c.percent}%</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 break-inside-avoid">
          <div>
            <h3 className="mb-1 font-semibold">Evaluarea Națională</h3>
            {estimate.grade == null ? (
              <p className="text-neutral-600">Estimarea apare după mai multe răspunsuri la EN.</p>
            ) : (
              <p data-testid="report-estimate">
                Estimare acum: <b>{formatGrade(Number(estimate.grade.toFixed(2)))}</b>
                {estimate.low != null && estimate.high != null && <> ({formatGrade(Number(estimate.low.toFixed(2)))}–{formatGrade(Number(estimate.high.toFixed(2)))})</>}
                {estimate.target != null && <> · Ținta: <b>{formatGrade(estimate.target)}</b></>}
              </p>
            )}
            {report.lastSimulation && (
              <p>Ultima simulare: {formatGrade(Number(report.lastSimulation.grade.toFixed(2)))} ({day(report.lastSimulation.date)})</p>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-semibold">Teme</h3>
            {homework.total === 0 ? <p className="text-neutral-600">Nicio temă cu termen în perioadă.</p> : (
              <p data-testid="report-homework">
                La timp {pct(homework.onTime, homework.total)}% · întârziate {pct(homework.late, homework.total)}% · nepredate {pct(homework.missing, homework.total)}%
                <span className="text-neutral-600"> (din {homework.total})</span>
              </p>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-semibold">Recapitularea zilnică</h3>
            <p>{activity.activeDays} {activity.activeDays === 1 ? 'zi activă' : 'zile active'} · cel mai lung șir: {activity.longestStreak} {activity.longestStreak === 1 ? 'zi' : 'zile'}</p>
          </div>
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <section className="break-inside-avoid">
          <h3 className="mb-1 font-semibold">Puncte tari</h3>
          {report.strengths.length === 0 ? <p className="text-neutral-600">—</p>
            : <ul className="list-disc pl-5">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul>}
        </section>
        <section className="break-inside-avoid">
          <h3 className="mb-1 font-semibold">De lucrat</h3>
          {report.toWork.length === 0 ? <p className="text-neutral-600">—</p>
            : <ul className="list-disc pl-5">{report.toWork.map((s) => <li key={s}>{s}</li>)}</ul>}
        </section>
      </div>

      <section className="break-inside-avoid">
        <h3 className="mb-1 font-semibold">Comentariul profesorului</h3>
        <p className="whitespace-pre-line" data-testid="report-comment">{report.teacherComment || '—'}</p>
      </section>
    </article>
  )
}
